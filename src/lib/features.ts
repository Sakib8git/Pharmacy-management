/**
 * Feature switches. Hidden features keep their code and data, so they can be
 * turned back on later by flipping the flag.
 */
export const FEATURES = {
  /** Barcode scanning at the POS and the barcode field on medicines. */
  barcode: false,
  /** Product photos (upload on the medicine form). Medicines show a dosage-form icon instead. */
  productImages: false,
} as const;
