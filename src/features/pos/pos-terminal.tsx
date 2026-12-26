"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Loader2,
  Minus,
  PackageX,
  Plus,
  Printer,
  ReceiptText,
  ScanBarcode,
  Search,
  ShoppingCart,
  Smartphone,
  Trash2,
  UserPlus,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { MedicineThumb } from "@/components/shared/medicine-thumb";
import { useFormat } from "@/components/layout/app-settings";
import { computeTotals, percentOf, type CartDiscount } from "@/server/services/pricing";
import { daysUntil } from "@/lib/dates";
import { FEATURES } from "@/lib/features";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";
import type { PaymentMethod } from "@/types/domain";
import { completeSaleAction, customerSearchAction, posSearchAction, type PosProduct } from "@/features/trade/actions";

interface CartLine {
  product: PosProduct;
  unit: "unit" | "pack";
  quantity: number;
}

type CustomerChoice = { id: string; name: string; phone: string | null } | { new: true; name: string; phone: string } | null;

const METHODS: { value: PaymentMethod; labelKey: string; icon: typeof Banknote }[] = [
  { value: "cash", labelKey: "payment.cash", icon: Banknote },
  { value: "card", labelKey: "payment.card", icon: CreditCard },
  { value: "mobile_banking", labelKey: "payment.mobileShort", icon: Smartphone },
];

const baseQty = (l: CartLine) => (l.unit === "pack" ? l.quantity * l.product.packSize : l.quantity);

export function PosTerminal({
  vatPercent,
  initialProducts,
  initialCustomer = null,
  initialCart = [],
}: {
  vatPercent: number;
  initialProducts: PosProduct[];
  initialCustomer?: { id: string; name: string; phone: string | null } | null;
  initialCart?: PosProduct[];
}) {
  const { money } = useFormat();
  const t = useT();
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState("");
  const [products, setProducts] = useState<PosProduct[]>(initialProducts);
  const [searching, startSearch] = useTransition();
  const [cart, setCart] = useState<CartLine[]>(() => initialCart.filter((p) => p.stock > 0).map((p) => ({ product: p, unit: "unit" as const, quantity: 1 })));
  const [customer, setCustomer] = useState<CustomerChoice>(initialCustomer);
  // Discounts are a percentage of the product prices by default.
  const [discountType, setDiscountType] = useState<"amount" | "percent">("percent");
  const [discountValue, setDiscountValue] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [received, setReceived] = useState("");
  const [reference, setReference] = useState("");
  const [submitting, startSubmit] = useTransition();
  const [done, setDone] = useState<{ id: string; invoiceNumber: string; total: number; change: number; due: number } | null>(null);

  /* ------------------------------ Search ------------------------------ */
  const runSearch = useCallback((q: string, then?: (items: PosProduct[]) => void) => {
    startSearch(async () => {
      try {
        const items = await posSearchAction(q);
        setProducts(items);
        then?.(items);
      } catch {
        toast.error(t("pos.searchFailed"));
      }
    });
  }, [t]);

  useEffect(() => {
    const t = setTimeout(() => runSearch(term), 220);
    return () => clearTimeout(t);
  }, [term, runSearch]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* ------------------------------- Cart ------------------------------- */
  const reservedFor = (productId: string, except?: number) =>
    cart.reduce((s, l, i) => (l.product.id === productId && i !== except ? s + baseQty(l) : s), 0);

  const addProduct = (p: PosProduct) => {
    if (p.stock <= 0) {
      toast.error(t("pos.outOfStock", { name: p.name }));
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.product.id === p.id && l.unit === "unit");
      const reserved = prev.reduce((s, l) => (l.product.id === p.id ? s + baseQty(l) : s), 0);
      if (reserved + 1 > p.stock) {
        toast.error(t("pos.onlyAvailable", { n: p.stock, unit: p.unitType, name: p.name }));
        return prev;
      }
      if (idx >= 0) return prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l));
      return [...prev, { product: p, unit: "unit", quantity: 1 }];
    });
  };

  const setLine = (idx: number, patch: Partial<CartLine>) => {
    setCart((prev) => {
      const next = prev.map((l, i) => (i === idx ? { ...l, ...patch } : l));
      const line = next[idx];
      const max = line.product.stock - reservedFor(line.product.id, idx);
      if (baseQty(line) > max) {
        toast.error(t("pos.onlyAvailableLine", { n: max, unit: line.product.unitType, name: line.product.name }));
        return prev;
      }
      return next;
    });
  };

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const q = term.trim();
    if (!q) return;
    // Enter adds the only matching medicine (or, with barcode scanning enabled, the exact barcode match).
    runSearch(q, (items) => {
      const exact = (FEATURES.barcode ? items.find((i) => i.barcode === q) : undefined) ?? (items.length === 1 ? items[0] : null);
      if (exact) {
        addProduct(exact);
        setTerm("");
      } else if (items.length === 0) toast.error(t("pos.notFound", { q }));
    });
  };

  /* ------------------------------ Totals ------------------------------ */
  const discount: CartDiscount | null = useMemo(() => {
    const v = Number(discountValue);
    if (!v || v <= 0) return null;
    return discountType === "amount" ? { type: "amount", value: Math.round(v * 100) } : { type: "percent", value: Math.min(v, 100) };
  }, [discountType, discountValue]);

  // Same functions and rounding as the server (one item-discount rounding per line).
  const totals = useMemo(() => {
    const lines = cart.map((l) => {
      const gross = baseQty(l) * l.product.sellingPrice;
      const d = percentOf(gross, l.product.discountPercent);
      return { quantity: baseQty(l), unitPrice: l.product.sellingPrice, unitCost: 0, discountPercent: l.product.discountPercent, gross, discount: d, lineTotal: gross - d, cost: 0 };
    });
    return computeTotals(lines, discount, vatPercent);
  }, [cart, discount, vatPercent]);

  const receivedPaisa = received.trim() === "" ? null : Math.round(Number(received) * 100);
  const effectiveReceived = receivedPaisa ?? totals.total;
  const hasCustomer = customer !== null;
  const shortfall = Math.max(totals.total - effectiveReceived, 0);
  const change = method === "cash" ? Math.max(effectiveReceived - totals.total, 0) : 0;
  const canPartial = hasCustomer;
  const blocked =
    cart.length === 0 ||
    (shortfall > 0 && !canPartial) ||
    (method !== "cash" && !reference.trim()) ||
    (method !== "cash" && effectiveReceived > totals.total) ||
    Number.isNaN(effectiveReceived);

  const reset = () => {
    setCart([]);
    setCustomer(null);
    setDiscountValue("");
    setReceived("");
    setReference("");
    setMethod("cash");
    setDone(null);
    setTerm("");
    router.refresh();
    setTimeout(() => searchRef.current?.focus(), 50);
  };

  const complete = () => {
    if (blocked) return;
    startSubmit(async () => {
      try {
        const res = await completeSaleAction({
          lines: cart.map((l) => ({ medicineId: l.product.id, unit: l.unit, quantity: l.quantity })),
          discount: discount ? { type: discount.type, value: discount.type === "amount" ? discount.value / 100 : discount.value } : null,
          paymentMethod: method,
          paymentReference: reference.trim() || null,
          amountReceived: effectiveReceived / 100,
          payInFull: shortfall === 0,
          customer: customer === null ? null : "id" in customer ? { id: customer.id } : { name: customer.name, phone: customer.phone },
        });
        if (res.ok && res.data) {
          setDone(res.data);
          runSearch(term);
        } else if (!res.ok) {
          // The POS has no inline field highlights, so show the specific problem.
          const detail = res.fieldErrors ? Object.values(res.fieldErrors)[0] : undefined;
          toast.error(detail ?? res.message);
          runSearch(term); // refresh stock figures
        }
      } catch (err) {
        console.error(err);
        toast.error(t("pos.failed"));
      }
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        complete();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_400px] xl:grid-cols-[1fr_440px]">
      {/* ------------------------------ Products ------------------------------ */}
      <section className="min-w-0">
        <div className="relative">
          {searching ? (
            <Loader2 className="absolute top-1/2 left-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
          ) : (
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          )}
          <Input
            ref={searchRef}
            autoFocus
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={onSearchKey}
            placeholder={FEATURES.barcode ? "Search medicine, generic or scan barcode…  (F2)" : t("pos.searchPlaceholder")}
            className="h-11 bg-card pr-24 pl-9 text-base"
            aria-label="Search products"
          />
          {FEATURES.barcode && (
            <span className="pointer-events-none absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-1 text-xs text-muted-foreground">
              <ScanBarcode className="size-3.5" /> Enter to add
            </span>
          )}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 2xl:grid-cols-3">
          {products.map((p) => {
            const out = p.stock <= 0;
            const soon = p.nearestExpiry ? daysUntil(p.nearestExpiry) <= 30 : false;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => addProduct(p)}
                disabled={out}
                className={cn(
                  "group flex items-center gap-3 rounded-xl border bg-card p-3 text-left transition-all",
                  out ? "cursor-not-allowed opacity-55" : "hover:-translate-y-px hover:border-primary/40 hover:shadow-md",
                )}
              >
                <MedicineThumb imageKey={p.imageKey} dosageForm={p.dosageForm} name={p.name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium group-hover:text-primary">
                    {p.name} <span className="font-normal text-muted-foreground">{p.strength}</span>
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{p.genericName ?? p.dosageForm}</span>
                  <span className="mt-1 flex items-center gap-2 text-xs">
                    <span className="num font-semibold">{money(p.sellingPrice)}</span>
                    <span className="text-muted-foreground">/{p.unitType}</span>
                    {p.discountPercent > 0 && <span className="rounded bg-success/12 px-1 font-medium text-success">-{p.discountPercent}%</span>}
                  </span>
                </span>
                <span className="text-right text-xs">
                  {out ? (
                    <span className="flex items-center gap-1 font-medium text-destructive">
                      <PackageX className="size-3.5" /> {t("pos.out")}
                    </span>
                  ) : (
                    <span className="num block font-medium">{p.stock}</span>
                  )}
                  {soon && !out && <span className="mt-1 block text-[10px] font-medium text-warning">{t("pos.expSoon")}</span>}
                </span>
              </button>
            );
          })}
          {products.length === 0 && !searching && (
            <div className="col-span-full rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">{t("pos.noProducts", { q: term })}</div>
          )}
        </div>
      </section>

      {/* -------------------------------- Cart -------------------------------- */}
      <aside className="flex flex-col rounded-xl border bg-card shadow-sm lg:sticky lg:top-20 lg:max-h-[calc(100svh-6rem)]">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <ShoppingCart className="size-4 text-primary" /> {t("pos.currentSale")}
            {cart.length > 0 && <span className="num rounded-full bg-primary/10 px-2 text-xs text-primary">{cart.length}</span>}
          </h2>
          {cart.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setCart([])}>
              <X /> {t("pos.clear")}
            </Button>
          )}
        </div>

        <div className="scrollbar-thin min-h-24 flex-1 overflow-y-auto">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground">
              <ShoppingCart className="size-8 opacity-40" />
              {t("pos.emptyCart")}
            </div>
          ) : (
            <ul className="divide-y">
              {cart.map((l, i) => {
                const gross = baseQty(l) * l.product.sellingPrice;
                const net = gross - percentOf(gross, l.product.discountPercent);
                const hasPack = !!l.product.packUnit && l.product.packSize > 1;
                return (
                  <li key={`${l.product.id}-${l.unit}-${i}`} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">
                          {l.product.name} <span className="font-normal text-muted-foreground">{l.product.strength}</span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {money(l.unit === "pack" ? l.product.sellingPrice * l.product.packSize : l.product.sellingPrice)} / {l.unit === "pack" ? l.product.packUnit : l.product.unitType}
                          {l.unit === "pack" && ` (${l.product.packSize} ${l.product.unitType})`}
                        </div>
                      </div>
                      <button type="button" onClick={() => setCart((prev) => prev.filter((_, j) => j !== i))} className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label={t("pos.remove", { name: l.product.name })}>
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex items-center rounded-lg border">
                        <button type="button" className="p-1.5 hover:bg-muted disabled:opacity-40" onClick={() => setLine(i, { quantity: Math.max(1, l.quantity - 1) })} disabled={l.quantity <= 1} aria-label="Decrease">
                          <Minus className="size-3.5" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          value={l.quantity}
                          onChange={(e) => {
                            const v = Math.floor(Number(e.target.value));
                            if (v >= 1) setLine(i, { quantity: v });
                          }}
                          className="num w-12 border-x bg-transparent py-1 text-center text-sm outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                          aria-label="Quantity"
                        />
                        <button type="button" className="p-1.5 hover:bg-muted" onClick={() => setLine(i, { quantity: l.quantity + 1 })} aria-label="Increase">
                          <Plus className="size-3.5" />
                        </button>
                      </div>
                      {hasPack && (
                        <div className="flex rounded-lg border p-0.5 text-xs">
                          {(["unit", "pack"] as const).map((u) => (
                            <button
                              key={u}
                              type="button"
                              onClick={() => l.unit !== u && setLine(i, { unit: u, quantity: 1 })}
                              className={cn("rounded-md px-2 py-0.5 capitalize", l.unit === u ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                            >
                              {u === "unit" ? l.product.unitType : l.product.packUnit}
                            </button>
                          ))}
                        </div>
                      )}
                      <span className="num ml-auto text-sm font-semibold">{money(net)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="space-y-3 border-t px-4 py-3">
          <CustomerSelect value={customer} onChange={setCustomer} />

          <div className="flex items-center gap-2">
            <span className="w-20 shrink-0 text-xs text-muted-foreground">{t("pos.discount")}</span>
            <div className="flex rounded-lg border p-0.5 text-xs">
              {(["amount", "percent"] as const).map((t) => (
                <button key={t} type="button" onClick={() => setDiscountType(t)} className={cn("rounded-md px-2 py-0.5", discountType === t ? "bg-muted font-medium" : "text-muted-foreground")}>
                  {t === "amount" ? "৳" : "%"}
                </button>
              ))}
            </div>
            <Input type="number" min={0} step="0.01" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} placeholder="0" className="h-8" aria-label="Cart discount" />
          </div>

          <dl className="space-y-1 text-sm">
            <Row label={t("pos.subtotal")} value={money(totals.subtotal)} />
            {totals.itemDiscount > 0 && <Row label={t("pos.itemDiscounts")} value={`−${money(totals.itemDiscount)}`} tone="text-success" />}
            {totals.discount > 0 && <Row label={t("pos.cartDiscount")} value={`−${money(totals.discount)}`} tone="text-success" />}
            {vatPercent > 0 && <Row label={t("pos.vat", { pct: vatPercent })} value={money(totals.vatAmount)} />}
            <div className="flex items-baseline justify-between border-t pt-2">
              <dt className="font-semibold">{t("pos.total")}</dt>
              <dd className="num text-2xl font-bold tracking-tight">{money(totals.total)}</dd>
            </div>
          </dl>

          <div className="grid grid-cols-3 gap-1.5">
            {METHODS.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => {
                  setMethod(m.value);
                  if (m.value !== "cash") setReceived("");
                }}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-lg border py-2 text-xs font-medium transition-colors",
                  method === m.value ? "border-primary bg-primary/8 text-primary" : "text-muted-foreground hover:bg-muted",
                )}
              >
                <m.icon className="size-4" />
                {t(m.labelKey)}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted-foreground">{method === "cash" ? t("pos.customerPaid") : hasCustomer ? t("pos.amountPaid") : t("pos.amount")}</span>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={received}
                onChange={(e) => setReceived(e.target.value)}
                placeholder={(totals.total / 100).toFixed(2)}
                className="num h-11 text-lg font-semibold"
                disabled={method !== "cash" && !hasCustomer}
              />
            </label>
            {method === "cash" ? (
              <div className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground">{shortfall > 0 ? (hasCustomer ? t("pos.due") : t("pos.shortBy")) : t("pos.change")}</span>
                <div
                  aria-live="polite"
                  className={cn(
                    "num flex h-11 items-center rounded-lg px-3 text-lg font-bold",
                    shortfall > 0 ? (hasCustomer ? "bg-warning/10 text-warning" : "bg-destructive/10 text-destructive") : "bg-success/10 text-success",
                  )}
                >
                  {money(shortfall > 0 ? shortfall : change)}
                </div>
              </div>
            ) : (
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("pos.reference")}</span>
                <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder={t("pos.required")} className="h-9" />
              </label>
            )}
          </div>
          {method === "cash" && totals.total > 0 && (
            <div className="flex flex-wrap gap-1">
              {[...new Set([totals.total, Math.ceil(totals.total / 10000) * 10000, Math.ceil(totals.total / 50000) * 50000, Math.ceil(totals.total / 100000) * 100000])].map((v) => (
                <button key={v} type="button" onClick={() => setReceived((v / 100).toFixed(2))} className="num rounded-md border px-2 py-0.5 text-xs text-muted-foreground hover:border-primary/40 hover:text-foreground">
                  {money(v)}
                </button>
              ))}
            </div>
          )}
          {cart.length > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2 text-xs">
              <span className="text-muted-foreground">{t("pos.cantPay")}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (!hasCustomer) {
                    toast.info(t("pos.payLaterNeedsCustomer"));
                    return;
                  }
                  setMethod("cash");
                  setReceived("0");
                }}
              >
                {t("pos.payLater")}
              </Button>
            </div>
          )}
          {shortfall > 0 && !hasCustomer && <p className="text-xs text-destructive">{t("pos.needCustomer")}</p>}
          {shortfall > 0 && hasCustomer && <p className="text-xs text-warning">{t("pos.willBeDue", { amount: money(shortfall) })}</p>}

          <Button className="h-11 w-full text-base" onClick={complete} disabled={blocked || submitting}>
            {submitting ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
            {t("pos.complete")}
            <kbd className="ml-1 hidden rounded bg-primary-foreground/15 px-1.5 font-mono text-[10px] sm:inline">Ctrl ↵</kbd>
          </Button>
        </div>
      </aside>

      <Dialog open={!!done} onOpenChange={(o) => !o && reset()}>
        <DialogContent className="sm:max-w-sm" showCloseButton={false}>
          <DialogHeader className="items-center text-center">
            <span className="mb-1 flex size-12 items-center justify-center rounded-full bg-success/12 text-success">
              <CheckCircle2 className="size-6" />
            </span>
            <DialogTitle>{t("pos.completed")}</DialogTitle>
            <DialogDescription>{t("pos.invoice", { n: done?.invoiceNumber ?? "" })}</DialogDescription>
          </DialogHeader>
          {done && (
            <dl className="space-y-1.5 rounded-lg bg-muted/50 p-3 text-sm">
              <Row label={t("pos.total")} value={money(done.total)} strong />
              {done.change > 0 && <Row label={t("pos.changeReturn")} value={money(done.change)} tone="text-success" strong />}
              {done.due > 0 && <Row label={t("pos.addedDue")} value={money(done.due)} tone="text-warning" strong />}
            </dl>
          )}
          <DialogFooter className="flex-col gap-2 sm:flex-col">
            <Button onClick={() => done && window.open(`/invoice/${done.id}?print=1`, "_blank", "noopener")} variant="outline" className="w-full">
              <Printer /> {t("pos.print")}
            </Button>
            <Button variant="ghost" asChild className="w-full">
              <Link href={done ? `/sales/${done.id}` : "/sales"}>
                <ReceiptText /> {t("pos.viewSale")}
              </Link>
            </Button>
            <Button onClick={reset} className="w-full" autoFocus>
              <Plus /> {t("pos.newSale")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({ label, value, tone, strong }: { label: string; value: string; tone?: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("num", strong && "font-semibold", tone)}>{value}</dd>
    </div>
  );
}

function CustomerSelect({ value, onChange }: { value: CustomerChoice; onChange: (c: CustomerChoice) => void }) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<{ id: string; name: string; phone: string | null }[]>([]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const t = useT();

  useEffect(() => {
    if (term.trim().length < 2) return;
    const t = setTimeout(() => customerSearchAction(term).then(setResults).catch(() => setResults([])), 200);
    return () => clearTimeout(t);
  }, [term]);

  if (value) {
    return (
      <div className="flex items-center gap-2 rounded-lg border bg-accent/40 px-3 py-2 text-sm">
        <UserRound className="size-4 text-accent-foreground" />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium">{value.name}</span>
          {value.phone && <span className="text-muted-foreground"> · {value.phone}</span>}
          {"new" in value && <span className="ml-1 text-xs text-muted-foreground">({t("pos.new")})</span>}
        </span>
        <button type="button" onClick={() => onChange(null)} className="rounded p-0.5 text-muted-foreground hover:text-foreground" aria-label={t("pos.removeCustomer")}>
          <X className="size-3.5" />
        </button>
      </div>
    );
  }

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setAdding(false);
      }}
    >
      <PopoverTrigger asChild>
        <button type="button" className="flex w-full items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground hover:border-primary/40 hover:text-foreground">
          <UserRound className="size-4" /> {t("pos.walkIn")}
          <span className="ml-auto text-xs">{t("pos.addCustomer")}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        {adding ? (
          <form
            className="space-y-2 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              onChange({ new: true, name: name.trim(), phone: phone.trim() });
              setOpen(false);
              setAdding(false);
              setName("");
              setPhone("");
            }}
          >
            <div className="text-sm font-medium">{t("pos.newCustomer")}</div>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("pos.customerName")} autoFocus required className="h-8" />
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t("pos.customerPhone")} className="h-8" />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setAdding(false)}>
                {t("pos.back")}
              </Button>
              <Button type="submit" size="sm">
                {t("pos.useCustomer")}
              </Button>
            </div>
          </form>
        ) : (
          <Command shouldFilter={false}>
            <CommandInput placeholder={t("pos.searchCustomer")} value={term} onValueChange={setTerm} />
            <CommandList>
              <CommandEmpty>{term.trim().length < 2 ? t("pos.min2") : t("pos.noCustomer")}</CommandEmpty>
              {term.trim().length >= 2 && results.length > 0 && (
                <CommandGroup>
                  {results.map((c) => (
                    <CommandItem
                      key={c.id}
                      value={c.id}
                      onSelect={() => {
                        onChange(c);
                        setOpen(false);
                      }}
                    >
                      <UserRound />
                      <span className="flex-1">{c.name}</span>
                      <span className="text-xs text-muted-foreground">{c.phone}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              <CommandGroup>
                <CommandItem value="__new" onSelect={() => setAdding(true)}>
                  <UserPlus /> {t("pos.addNewCustomer")}
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        )}
      </PopoverContent>
    </Popover>
  );
}
