const amountFormatter = new Intl.NumberFormat("ro-RO");

/** A whole-unit amount with its currency code: `1840, "RON"` → `"1.840 RON"`. */
export function formatAmount(value: number, currency: string): string {
  return `${amountFormatter.format(value)} ${currency}`;
}
