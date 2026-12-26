"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FormSection, NativeSelect } from "@/components/shared/form";
import { MedicineThumb } from "@/components/shared/medicine-thumb";
import { useFormat } from "@/components/layout/app-settings";
import { fileUrl } from "@/lib/files";
import { FEATURES } from "@/lib/features";
import { DOSAGE_FORMS, PACK_UNITS, UNIT_TYPES, type Category, type Medicine } from "@/types/domain";
import { saveMedicine } from "./actions";

const toTaka = (paisa: number | undefined) => (paisa === undefined ? "" : (paisa / 100).toFixed(2));

export function MedicineForm({ medicine, categories, defaultMinStock }: { medicine?: Medicine; categories: Category[]; defaultMinStock: number }) {
  const router = useRouter();
  const { money } = useFormat();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<string | null>(fileUrl(medicine?.imageKey));
  const [removeImage, setRemoveImage] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [purchase, setPurchase] = useState(toTaka(medicine?.purchasePrice));
  const [selling, setSelling] = useState(toTaka(medicine?.sellingPrice));
  const [packUnit, setPackUnit] = useState(medicine?.packUnit ?? "");
  const [packSize, setPackSize] = useState(String(medicine?.packSize ?? 1));
  const isEdit = Boolean(medicine);

  const margin = useMemo(() => {
    const p = Number(purchase);
    const s = Number(selling);
    if (!s || Number.isNaN(p) || Number.isNaN(s)) return null;
    return { amount: Math.round((s - p) * 100), pct: ((s - p) / s) * 100 };
  }, [purchase, selling]);

  const onImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) {
      toast.error("Image must be 2 MB or smaller.");
      e.target.value = "";
      return;
    }
    setPreview(URL.createObjectURL(f));
    setRemoveImage(false);
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (removeImage) fd.set("removeImage", "1");
    startTransition(async () => {
      try {
        const res = await saveMedicine(null, fd);
        if (res.ok) {
          toast.success(res.message);
          router.push(`/medicines/${res.data?.id}`);
        } else {
          setErrors(res.fieldErrors ?? {});
          toast.error(res.message);
        }
      } catch (err) {
        console.error(err);
        toast.error("Could not save. If you attached an image, make sure it is under 2 MB.");
      }
    });
  };

  const err = (k: string) => errors[k];

  return (
    <form onSubmit={submit} className="grid gap-5 lg:grid-cols-[1fr_320px]" noValidate>
      {medicine && <input type="hidden" name="id" value={medicine.id} />}
      <div className="space-y-5">
        <FormSection title="Basic information" description="How the product appears in search, on the POS and on invoices.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Medicine name" htmlFor="name" required error={err("name")} className="sm:col-span-2">
              <Input id="name" name="name" defaultValue={medicine?.name} placeholder="e.g. Napa" aria-invalid={!!err("name")} autoFocus={!isEdit} />
            </Field>
            <Field label="Generic name" htmlFor="genericName" error={err("genericName")}>
              <Input id="genericName" name="genericName" defaultValue={medicine?.genericName ?? ""} placeholder="e.g. Paracetamol" />
            </Field>
            <Field label="Strength" htmlFor="strength" error={err("strength")}>
              <Input id="strength" name="strength" defaultValue={medicine?.strength ?? ""} placeholder="e.g. 500mg" />
            </Field>
            <Field label="Brand" htmlFor="brandName" error={err("brandName")}>
              <Input id="brandName" name="brandName" defaultValue={medicine?.brandName ?? ""} placeholder="e.g. Square" />
            </Field>
            <Field label="Manufacturer" htmlFor="manufacturer" error={err("manufacturer")}>
              <Input id="manufacturer" name="manufacturer" defaultValue={medicine?.manufacturer ?? ""} placeholder="e.g. Square Pharmaceuticals PLC" />
            </Field>
            <Field label="Category" htmlFor="categoryId" error={err("categoryId")} hint={categories.length === 0 ? "Create categories on the Categories page." : undefined}>
              <NativeSelect id="categoryId" name="categoryId" defaultValue={medicine?.categoryId ?? ""}>
                <option value="">Uncategorised</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Dosage form" htmlFor="dosageForm" error={err("dosageForm")}>
              <NativeSelect id="dosageForm" name="dosageForm" defaultValue={medicine?.dosageForm ?? "Tablet"}>
                <option value="">—</option>
                {DOSAGE_FORMS.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Description" htmlFor="description" error={err("description")} className="sm:col-span-2">
              <Textarea id="description" name="description" defaultValue={medicine?.description ?? ""} rows={3} placeholder="Indications, storage notes…" />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Units & pricing" description="Stock is counted in the base unit. Add a pack unit to also sell full strips or boxes.">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Base unit" htmlFor="unitType" required error={err("unitType")}>
              <NativeSelect id="unitType" name="unitType" defaultValue={medicine?.unitType ?? "tablet"}>
                {UNIT_TYPES.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Pack unit" htmlFor="packUnit" error={err("packUnit")}>
              <NativeSelect
                id="packUnit"
                name="packUnit"
                value={packUnit}
                onChange={(e) => {
                  setPackUnit(e.target.value);
                  if (!e.target.value) setPackSize("1");
                }}
              >
                <option value="">No pack</option>
                {PACK_UNITS.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Units per pack" htmlFor="packSize" error={err("packSize")}>
              <Input id="packSize" name="packSize" type="number" min={1} step={1} value={packSize} onChange={(e) => setPackSize(e.target.value)} disabled={!packUnit} />
              {!packUnit && <input type="hidden" name="packSize" value="1" />}
            </Field>
            <Field label="Purchase price / unit" htmlFor="purchasePrice" error={err("purchasePrice")} hint="Default cost for new batches">
              <Input id="purchasePrice" name="purchasePrice" type="number" min={0} step="0.01" value={purchase} onChange={(e) => setPurchase(e.target.value)} placeholder="0.00" />
            </Field>
            <Field label="Selling price / unit" htmlFor="sellingPrice" required error={err("sellingPrice")}>
              <Input id="sellingPrice" name="sellingPrice" type="number" min={0} step="0.01" value={selling} onChange={(e) => setSelling(e.target.value)} placeholder="0.00" aria-invalid={!!err("sellingPrice")} />
            </Field>
            <Field label="Discount %" htmlFor="discountPercent" error={err("discountPercent")} hint="Applied automatically at POS">
              <Input id="discountPercent" name="discountPercent" type="number" min={0} max={100} step="0.01" defaultValue={medicine?.discountPercent || ""} placeholder="0" />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            <span>
              Margin per unit:{" "}
              <strong className={margin && margin.amount < 0 ? "text-destructive" : "text-foreground"}>
                {margin ? `${money(margin.amount)} (${margin.pct.toFixed(1)}%)` : "—"}
              </strong>
            </span>
            {packUnit && Number(packSize) > 1 && Number(selling) > 0 && (
              <span>
                Price per {packUnit}: <strong className="text-foreground">{money(Math.round(Number(selling) * 100) * Number(packSize))}</strong>
              </span>
            )}
            {margin && margin.amount < 0 && <span className="text-destructive">Selling below cost</span>}
          </div>
        </FormSection>

        {!isEdit && (
          <FormSection title="Opening stock (optional)" description="Record stock already on the shelf. Later stock should come through Purchases.">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Batch number" htmlFor="batchNumber" error={err("batchNumber")}>
                <Input id="batchNumber" name="batchNumber" placeholder="e.g. SQ26A104" />
              </Field>
              <Field label="Quantity (base units)" htmlFor="batchQuantity" error={err("batchQuantity")}>
                <Input id="batchQuantity" name="batchQuantity" type="number" min={1} step={1} placeholder="0" />
              </Field>
              <Field label="Manufacturing date" htmlFor="batchMfgDate" error={err("batchMfgDate")}>
                <Input id="batchMfgDate" name="batchMfgDate" type="date" />
              </Field>
              <Field label="Expiry date" htmlFor="batchExpiryDate" error={err("batchExpiryDate")}>
                <Input id="batchExpiryDate" name="batchExpiryDate" type="date" />
              </Field>
              <Field label="Cost per unit" htmlFor="batchCost" error={err("batchCost")} hint="Defaults to purchase price">
                <Input id="batchCost" name="batchCost" type="number" min={0} step="0.01" placeholder={purchase || "0.00"} />
              </Field>
            </div>
          </FormSection>
        )}
      </div>

      <div className="space-y-5">
        {FEATURES.productImages && (
        <FormSection title="Product image">
          <div className="flex flex-col items-center gap-3">
            {preview && !removeImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="" className="size-40 rounded-xl border bg-white object-contain" />
            ) : (
              <MedicineThumb imageKey={null} name="" size="lg" className="size-40" />
            )}
            <input ref={fileRef} type="file" name="image" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={onImage} />
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <ImagePlus /> {preview && !removeImage ? "Replace" : "Upload"}
              </Button>
              {preview && !removeImage && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setRemoveImage(true);
                    if (fileRef.current) fileRef.current.value = "";
                  }}
                >
                  <Trash2 /> Remove
                </Button>
              )}
            </div>
            <p className="text-center text-xs text-muted-foreground">PNG, JPEG or WebP, up to 2 MB.</p>
            {err("image") && <p className="text-xs text-destructive">{err("image")}</p>}
          </div>
        </FormSection>
        )}

        <FormSection title="Inventory">
          <div className="space-y-4">
            <Field label="Low-stock alert at" htmlFor="minStock" error={err("minStock")} hint="Alert when sellable stock falls to this many base units">
              <Input id="minStock" name="minStock" type="number" min={0} step={1} defaultValue={medicine?.minStock ?? defaultMinStock} />
            </Field>
            {FEATURES.barcode ? (
              <Field label="Barcode" htmlFor="barcode" error={err("barcode")} hint="Scan or type; must be unique">
                <Input id="barcode" name="barcode" defaultValue={medicine?.barcode ?? ""} placeholder="e.g. 8941100500017" aria-invalid={!!err("barcode")} />
              </Field>
            ) : (
              // Hidden feature: keep any stored barcode unchanged on save.
              <input type="hidden" name="barcode" value={medicine?.barcode ?? ""} />
            )}
          </div>
        </FormSection>

        <div className="sticky bottom-4 flex gap-2 rounded-xl border bg-card/95 p-3 shadow-lg backdrop-blur">
          <Button type="button" variant="outline" className="flex-1" asChild>
            <Link href={medicine ? `/medicines/${medicine.id}` : "/medicines"}>Cancel</Link>
          </Button>
          <Button type="submit" className="flex-1" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Save />}
            {isEdit ? "Save changes" : "Add medicine"}
          </Button>
        </div>
      </div>
    </form>
  );
}
