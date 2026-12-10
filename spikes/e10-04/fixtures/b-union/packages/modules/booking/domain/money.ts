export type Money = number & { readonly __brand: 'Money' };

// negative n-format: a general exported helper next to the value it formats.
export function formatYen(amount: Money): string {
  return `${amount.toLocaleString('ja-JP')}円`;
}

// negative n-const: a plain constant.
export const MAX_PARTY_SIZE = 8;
