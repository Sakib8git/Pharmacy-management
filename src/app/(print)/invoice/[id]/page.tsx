import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { InvoiceToolbar } from "@/features/pos/invoice-toolbar";
import { requirePage } from "@/server/auth/current-user";
import { getSaleDetail } from "@/server/services/sale.service";
import { getSettings } from "@/server/services/settings.service";
import { formatMoney } from "@/lib/money";
import { formatTimestamp } from "@/lib/dates";
import { fileUrl } from "@/lib/files";
import { str } from "@/lib/params";
import { PAYMENT_METHOD_LABELS } from "@/components/shared/status-badges";

export const metadata: Metadata = { title: "Invoice" };

/** "2028-05-31" → "05/2028" (the usual expiry notation on pharmacy receipts). */
const expShort = (key: string) => `${key.slice(5, 7)}/${key.slice(0, 4)}`;

export default async function InvoicePage({ params, searchParams }: PageProps<"/invoice/[id]">) {
  const ctx = await requirePage("sales:view");
  const { id } = await params;
  const sp = await searchParams;
  const [detail, settings] = await Promise.all([getSaleDetail(ctx, id), getSettings(ctx.repos, ctx.branchId)]);
  if (!detail) notFound();
  const { sale: s, items } = detail;
  const format = str(sp, "format") === "thermal" ? "thermal" : str(sp, "format") === "a4" ? "a4" : settings.invoiceFormat;
  const autoPrint = str(sp, "print") === "1";
  const m = (v: number) => formatMoney(v, settings.currency);
  const logo = fileUrl(settings.logoKey);
  const showBatch = settings.showBatchOnInvoice;

  const totalsRows: [string, number, boolean?][] = [
    ["Subtotal", s.subtotal],
    ...(s.itemDiscount ? ([["Item discounts", -s.itemDiscount]] as [string, number][]) : []),
    ...(s.discount ? ([["Discount", -s.discount]] as [string, number][]) : []),
    ...(s.vatAmount ? ([[`VAT ${s.vatPercent}%`, s.vatAmount]] as [string, number][]) : []),
    ["Total", s.total, true],
    [`Paid · ${PAYMENT_METHOD_LABELS[s.paymentMethod]}`, s.paidAmount],
    ...(s.changeAmount ? ([["Change", s.changeAmount]] as [string, number][]) : []),
    ...(s.dueAmount ? ([["Due", s.dueAmount, true]] as [string, number, boolean][]) : []),
  ];

  return (
    <div className="min-h-svh bg-muted/40 py-6 print:bg-white print:py-0">
      <style>{format === "thermal" ? "@page { size: 80mm auto; margin: 3mm; }" : "@page { size: A4; margin: 14mm; }"}</style>
      <div className="no-print mx-auto mb-4 flex max-w-3xl items-center justify-between gap-2 px-4">
        <Link href={`/sales/${s.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Back to sale
        </Link>
        <InvoiceToolbar saleId={s.id} format={format} autoPrint={autoPrint} />
      </div>

      {format === "thermal" ? (
        <article className="mx-auto w-[76mm] bg-white p-3 font-mono text-[11px] leading-snug text-black shadow print:w-full print:p-0 print:shadow-none">
          <header className="text-center">
            <div className="text-sm font-bold">{settings.pharmacyName}</div>
            <div>{settings.address}</div>
            <div>{settings.phone}</div>
          </header>
          <div className="my-2 border-t border-dashed border-black" />
          <div className="flex justify-between">
            <span>{s.invoiceNumber}</span>
            <span>{formatTimestamp(s.createdAt, "dd/MM/yyyy")}</span>
          </div>
          <div>Cashier: {s.userName}</div>
          {s.customerName && <div>Customer: {s.customerName}{s.customerPhone ? ` (${s.customerPhone})` : ""}</div>}
          <div className="my-2 border-t border-dashed border-black" />
          {items.map((i) => (
            <div key={i.id} className="mb-1">
              <div>{i.medicineName}</div>
              <div className="flex justify-between">
                <span>
                  {i.quantity} × {m(i.unitPrice)}
                  {i.discount ? ` −${m(i.discount)}` : ""}
                </span>
                <span>{m(i.lineTotal)}</span>
              </div>
              {showBatch && <div className="text-[10px]">B:{i.batchNumber} E:{expShort(i.expiryDate)}</div>}
            </div>
          ))}
          <div className="my-2 border-t border-dashed border-black" />
          {totalsRows.map(([k, v, strong]) => (
            <div key={k} className={`flex justify-between ${strong ? "text-[13px] font-bold" : ""}`}>
              <span>{k}</span>
              <span>{m(v)}</span>
            </div>
          ))}
          <div className="my-2 border-t border-dashed border-black" />
          <p className="text-center">{settings.invoiceFooter}</p>
        </article>
      ) : (
        <article className="mx-auto max-w-3xl bg-white p-10 text-[13px] text-zinc-900 shadow-sm print:max-w-none print:p-0 print:shadow-none">
          <header className="flex items-start justify-between gap-6 border-b border-zinc-200 pb-6">
            <div className="flex items-start gap-3">
              {logo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt="" className="size-14 rounded-lg object-contain" />
              )}
              <div>
                <div className="text-xl font-bold text-teal-800">{settings.pharmacyName}</div>
                <div className="mt-1 text-zinc-600">{settings.address}</div>
                <div className="text-zinc-600">
                  {settings.phone}
                  {settings.email ? ` · ${settings.email}` : ""}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-2xl font-semibold tracking-tight text-zinc-400 uppercase">Invoice</div>
              <div className="mt-1 font-semibold">{s.invoiceNumber}</div>
              <div className="text-zinc-600">{formatTimestamp(s.createdAt, settings.dateFormat)}</div>
            </div>
          </header>

          <section className="grid grid-cols-2 gap-6 py-5">
            <div>
              <div className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">Billed to</div>
              <div className="mt-1 font-medium">{s.customerName ?? "Walk-in customer"}</div>
              {s.customerPhone && <div className="text-zinc-600">{s.customerPhone}</div>}
            </div>
            <div className="text-right">
              <div className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">Served by</div>
              <div className="mt-1">{s.userName}</div>
              <div className="text-zinc-600">{PAYMENT_METHOD_LABELS[s.paymentMethod]}{s.paymentReference ? ` · ${s.paymentReference}` : ""}</div>
            </div>
          </section>

          <table className="w-full">
            <thead>
              <tr className="border-y border-zinc-200 bg-zinc-50 text-left text-[11px] tracking-wide text-zinc-500 uppercase">
                <th className="px-2 py-2 font-semibold">#</th>
                <th className="px-2 py-2 font-semibold">Item</th>
                {showBatch && <th className="px-2 py-2 font-semibold">Batch / Exp</th>}
                <th className="px-2 py-2 text-right font-semibold">Qty</th>
                <th className="px-2 py-2 text-right font-semibold">Price</th>
                <th className="px-2 py-2 text-right font-semibold">Disc.</th>
                <th className="px-2 py-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i, idx) => (
                <tr key={i.id} className="border-b border-zinc-100">
                  <td className="px-2 py-2 text-zinc-500">{idx + 1}</td>
                  <td className="px-2 py-2 font-medium">{i.medicineName}</td>
                  {showBatch && (
                    <td className="px-2 py-2 text-zinc-600">
                      {i.batchNumber} · {expShort(i.expiryDate)}
                    </td>
                  )}
                  <td className="px-2 py-2 text-right tabular-nums">{i.quantity}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{m(i.unitPrice)}</td>
                  <td className="px-2 py-2 text-right text-zinc-600 tabular-nums">{i.discount ? m(i.discount) : "—"}</td>
                  <td className="px-2 py-2 text-right font-medium tabular-nums">{m(i.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <section className="mt-5 flex justify-end">
            <dl className="w-72 space-y-1">
              {totalsRows.map(([k, v, strong]) => (
                <div key={k} className={`flex justify-between ${strong ? "border-t border-zinc-200 pt-1.5 text-base font-semibold" : "text-zinc-600"}`}>
                  <dt>{k}</dt>
                  <dd className="tabular-nums">{m(v)}</dd>
                </div>
              ))}
            </dl>
          </section>

          <footer className="mt-10 border-t border-zinc-200 pt-4 text-center text-xs text-zinc-500">{settings.invoiceFooter}</footer>
        </article>
      )}
    </div>
  );
}
