import { ExtractionError, extractInvoice, sniffMimeType } from '@/lib/extract';

// Vercel's free plan rejects request bodies over 4.5 MB before they reach this code,
// so the limit here is set just under that and the browser checks it first.
const MAX_BYTES = 4 * 1024 * 1024;
const REQUESTS_PER_MINUTE = 10;

export const maxDuration = 60;

// A small brake so a public demo link cannot burn the whole free AI quota in one go.
// It is per server instance, so it slows abuse down; it is not real access control.
const recentRequests = new Map<string, number[]>();

function tooManyRequests(clientId: string): boolean {
  const now = Date.now();
  const recent = (recentRequests.get(clientId) ?? []).filter((time) => now - time < 60_000);
  recent.push(now);
  recentRequests.set(clientId, recent);
  if (recentRequests.size > 5_000) recentRequests.clear();
  return recent.length > REQUESTS_PER_MINUTE;
}

function problem(message: string, status: number): Response {
  return Response.json({ error: message }, { status });
}

export async function POST(request: Request): Promise<Response> {
  const clientId = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (tooManyRequests(clientId)) {
    return problem('Too many documents in a short time. Wait a minute and try again.', 429);
  }

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get('file');
  } catch {
    return problem('The upload could not be read.', 400);
  }
  if (!(file instanceof File)) return problem('No file was uploaded.', 400);
  if (file.size === 0) return problem('The file is empty.', 400);
  if (file.size > MAX_BYTES) return problem('The file is larger than 4 MB. Scan at a lower resolution or split it.', 413);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mimeType = sniffMimeType(bytes);
  if (!mimeType) return problem('Only PDF, PNG, JPEG and WebP files can be read.', 415);

  try {
    // The file is sent to the AI service and then dropped. Nothing is written to disk or a database here.
    return Response.json(await extractInvoice(bytes, mimeType));
  } catch (error) {
    if (error instanceof ExtractionError) return problem(error.message, error.httpStatus);
    console.error('Unexpected extraction failure', error);
    return problem('Something went wrong while reading the document.', 500);
  }
}
