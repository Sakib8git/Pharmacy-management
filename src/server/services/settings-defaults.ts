import type { Settings } from "@/types/domain";

export const DEFAULT_SETTINGS: Settings = {
  pharmacyName: "Nirapod Pharmacy",
  logoKey: null,
  address: "House 12, Road 5, Dhanmondi, Dhaka 1205",
  phone: "+880 1700-000000",
  email: "info@nirapod.local",
  currency: "BDT",
  dateFormat: "dd MMM yyyy",
  invoicePrefix: "INV",
  invoiceFormat: "a4",
  invoiceFooter: "Thank you for your purchase. Medicines once sold are not returnable without a valid reason.",
  showBatchOnInvoice: true,
  vatPercent: 0,
  defaultMinStock: 20,
  expiryAlertDays: 90,
  defaultTheme: "system",
};

export function withDefaults(partial: Partial<Settings> | null): Settings {
  return { ...DEFAULT_SETTINGS, ...(partial ?? {}) };
}
