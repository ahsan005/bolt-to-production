import { jsPDF } from 'jspdf';
import type { Company, Invoice, Project } from './supabase';

export function generateInvoicePdf(opts: {
  invoice: Invoice;
  company: Company;
  projectName?: string | null;
  agencyName?: string;
}) {
  const { invoice, company, projectName } = opts;
  const agencyName = opts.agencyName ?? 'Northbeam Studio';

  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const M = 56; // page margin
  const dark: [number, number, number] = [28, 25, 23]; // stone-900
  const gray: [number, number, number] = [120, 113, 108]; // stone-500
  const line: [number, number, number] = [231, 229, 228]; // stone-200
  const green: [number, number, number] = [5, 150, 105]; // emerald-600

  const money = (n: number) =>
    n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  const date = (d: string | null) =>
    d
      ? new Date(d + (d.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })
      : '—';

  // ---------- Header ----------
  doc.setFillColor(...dark);
  doc.rect(0, 0, W, 8, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...dark);
  doc.text(agencyName, M, 78);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...gray);
  doc.text('Marketing & Creative Services', M, 95);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  doc.setTextColor(...dark);
  doc.text('INVOICE', W - M, 84, { align: 'right' });

  // ---------- Meta row ----------
  let y = 140;
  doc.setDrawColor(...line);
  doc.setLineWidth(1);
  doc.line(M, y - 22, W - M, y - 22);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...gray);
  doc.text('INVOICE NO.', M, y);
  doc.text('ISSUED', M + 150, y);
  doc.text('DUE', M + 300, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(...dark);
  doc.text(invoice.number, M, y + 18);
  doc.text(date(invoice.issued_date), M + 150, y + 18);
  doc.text(date(invoice.due_date), M + 300, y + 18);

  // ---------- Bill to ----------
  y += 70;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...gray);
  doc.text('BILLED TO', M, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.setTextColor(...dark);
  doc.text(company.name, M, y + 18);
  doc.setFontSize(10);
  doc.setTextColor(...gray);
  doc.text('Client company', M, y + 34);

  // ---------- Amount due box ----------
  const boxW = 210;
  const boxH = 78;
  const boxX = W - M - boxW;
  const boxY = y - 12;
  const paid = invoice.status === 'paid';

  doc.setFillColor(250, 250, 249);
  doc.setDrawColor(...line);
  doc.roundedRect(boxX, boxY, boxW, boxH, 8, 8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...gray);
  doc.text(paid ? 'AMOUNT PAID' : 'AMOUNT DUE', boxX + 16, boxY + 26);

  doc.setFontSize(20);
  doc.setTextColor(...dark);
  doc.text(money(Number(invoice.amount)), boxX + 16, boxY + 52);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  if (paid) {
    doc.setTextColor(...green);
    doc.text('PAID IN FULL', boxX + boxW - 16, boxY + 26, { align: 'right' });
  } else {
    doc.setTextColor(...gray);
    doc.text(invoice.status === 'draft' ? 'DRAFT — NOT SENT' : 'PAYMENT PENDING', boxX + boxW - 16, boxY + 26, { align: 'right' });
  }

  // ---------- Line items table ----------
  y += 90;
  doc.setFillColor(...dark);
  doc.setTextColor(255, 255, 255);
  doc.rect(M, y, W - 2 * M, 30, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('DESCRIPTION', M + 14, y + 19);
  doc.text('PROJECT', M + 300, y + 19);
  const amtRight = W - M - 14;
  doc.text('AMOUNT', amtRight, y + 19, { align: 'right' });

  y += 30;
  doc.setFillColor(255, 255, 255);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...dark);
  const desc = doc.splitTextToSize(
    'Professional marketing services as agreed.',
    260
  ) as string[];
  const rowH = Math.max(46, desc.length * 14 + 28);
  doc.text(desc, M + 14, y + 22);
  doc.setFontSize(10);
  doc.setTextColor(...gray);
  doc.text(projectName ?? '—', M + 300, y + 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...dark);
  doc.text(money(Number(invoice.amount)), amtRight, y + 22, { align: 'right' });

  // subtle row divider
  doc.setDrawColor(...line);
  doc.setLineWidth(0.75);
  doc.line(M, y + rowH - 10, W - M, y + rowH - 10);
  y += rowH;

  // ---------- Totals ----------
  y += 6;
  const tx = W - M - 220;
  const row = (label: string, value: string, bold = false, color = dark) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(...color);
    doc.text(label, tx, y);
    doc.text(value, W - M, y, { align: 'right' });
    y += 20;
  };
  row('Subtotal', money(Number(invoice.amount)));
  row('Tax', money(0));
  doc.setDrawColor(...line);
  doc.line(tx, y - 8, W - M, y - 8);
  row('Total', money(Number(invoice.amount)), true);

  // ---------- Footer ----------
  const H = doc.internal.pageSize.getHeight();
  doc.setDrawColor(...line);
  doc.line(M, H - 90, W - M, H - 90);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...gray);
  doc.text(`Thank you for working with ${agencyName}.`, M, H - 66);
  doc.text(
    paid
      ? 'This invoice has been paid in full.'
      : 'Please remit payment by the due date listed above.',
    M,
    H - 50
  );

  doc.save(`${invoice.number}.pdf`);
}
