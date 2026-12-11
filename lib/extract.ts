import { GoogleGenAI } from '@google/genai';
import { coerceInvoice } from './coerce';
import { EXTRACTION_PROMPT, INVOICE_JSON_SCHEMA } from './prompt';
import type { Invoice } from './types';

// Server-only: this file reads the API key, so it must never be imported by a browser component.

export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

export type SupportedMimeType = 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp';

export class ExtractionError extends Error {
  constructor(message: string, readonly httpStatus: number) {
    super(message);
  }
}

/** Looks at the first bytes of the file. The browser's stated file type is not trusted. */
export function sniffMimeType(bytes: Uint8Array): SupportedMimeType | null {
  const startsWith = (...signature: number[]) => signature.every((byte, i) => bytes[i] === byte);
  if (startsWith(0x25, 0x50, 0x44, 0x46)) return 'application/pdf'; // %PDF
  if (startsWith(0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (startsWith(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (startsWith(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return 'image/webp';
  }
  return null;
}

export interface ExtractionResult {
  invoice: Invoice;
  model: string;
  elapsed_ms: number;
}

export async function extractInvoice(bytes: Uint8Array, mimeType: SupportedMimeType): Promise<ExtractionResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new ExtractionError('The server has no GEMINI_API_KEY set, so it cannot read documents yet.', 503);
  }
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const ai = new GoogleGenAI({ apiKey });
  const started = Date.now();

  let replyText: string | undefined;
  try {
    const response = await ai.models.generateContent({
      model,
      contents: [{
        role: 'user',
        parts: [
          { inlineData: { mimeType, data: Buffer.from(bytes).toString('base64') } },
          { text: EXTRACTION_PROMPT },
        ],
      }],
      config: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseJsonSchema: INVOICE_JSON_SCHEMA,
      },
    });
    replyText = response.text;
  } catch (error) {
    const status = typeof (error as { status?: unknown }).status === 'number' ? (error as { status: number }).status : 0;
    if (status === 429) {
      throw new ExtractionError('The free AI quota is used up for the moment. Wait a minute and try again.', 429);
    }
    console.error('Gemini request failed', error);
    throw new ExtractionError('The AI service could not read this document. Try again, or enter it by hand.', 502);
  }

  if (!replyText) {
    throw new ExtractionError('The AI service returned nothing for this document.', 502);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(replyText);
  } catch {
    throw new ExtractionError('The AI service returned something that was not valid data.', 502);
  }
  return { invoice: coerceInvoice(parsed), model, elapsed_ms: Date.now() - started };
}
