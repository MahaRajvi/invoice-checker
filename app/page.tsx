import { Workbench } from '@/components/Workbench';

export default function Page() {
  return (
    <main>
      <header className="page-header">
        <h1>Invoice Checker</h1>
        <p>
          AI reads the invoice. Fixed rules then check the sums, the dates and whether it has been approved before,
          and tell you what is safe and what needs a look.
        </p>
      </header>
      <p className="notice notice-warn">
        <strong>Demo only.</strong> Do not upload real invoices. Files are sent to Google&apos;s Gemini service on its
        free tier, where content may be used to improve Google&apos;s products.
      </p>
      <Workbench />
      <footer className="muted">
        A hiring-exercise prototype. Not connected to any payment system.
      </footer>
    </main>
  );
}
