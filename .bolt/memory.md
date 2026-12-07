# Project memory

## Product intent & audience

- Client portal for a marketing agency ("Northbeam Studio — Marketing & Creative Services" used as agency branding).
- Two user types: agency staff (full access) and client company users (scoped to their own company).
- Clients: view their projects + statuses, download invoices (view or PDF), upload brief documents. Staff: create companies/projects/invoices, mark invoices paid, post progress updates, manage files.
- Email/password auth; staff sign-up requires access code `AGENCY-2024`; clients join via per-company invite codes (demo: `ACME-CLIENT-1`).

## Brand personality & voice

- Clean, professional agency tone; trustworthy and polished, not playful.

## Visual design & UX direction

- Palette: stone neutrals with emerald accents; split-panel login screen.
- Card-based dashboards; status pills for project and invoice states; timelines for progress updates.
- Top navigation shell with sign-out; separate staff vs. client views after login.
- PDF invoices: letter-sized, clean layout — agency header, invoice number/dates, "Billed to" block, amount-due box ("PAID IN FULL" in green when paid), line-item table with project name, payment footer. Filename = invoice number (e.g. `INV-2026-001.pdf`).

## Decisions, constraints & rationale

- Stack: Vite + React + JSX + Tailwind + lucide-react icons; `@/` path alias to `src/`.
- Backend: Supabase — email/password auth, RLS-enforced per-company data isolation, private storage bucket with folder-per-company layout.
- Server-side validation of staff/invite codes at sign-up so users can't self-promote to staff or join the wrong company; clients can only fetch their own company's rows even via direct queries.
- Demo data seeded for one client company (Acme) with projects and invoices.
- Invoice PDFs: generated client-side with jspdf from invoice data already in the portal — instant for staff and clients, no server round-trip or storage. "PDF" button added to both staff and client invoice lists. jspdf's large bundle produces a harmless chunk-size warning at build.
- Build and typecheck verified passing.

## Open questions & assumptions

- Single agency (one staff access code); no fine-grained staff roles/permissions yet.
- Invite codes are static per company; rotation/expiry not handled.
- No notifications/emails yet; clients must check the portal for updates.
- PDF generation is client-side only; no server-side invoice generation, PDF archival, or customization (branding/logo, tax rates, multi-item line items) yet.