import type { Paise } from './money';

/**
 * UPI IDs (VPAs) look like "name@bank" — "ravi.kumar@okhdfcbank",
 * "9876543210@ybl". The handle before "@" allows letters, digits, ".", "-"
 * and "_"; the bank part is letters and digits.
 */
const UPI_ID_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,64}$/;

/** Trims, drops spaces and lowercases: UPI IDs aren't case-sensitive. */
export function sanitizeUpiId(text: string): string {
  return text.replace(/\s/g, '').toLowerCase().slice(0, 100);
}

export function isValidUpiId(id: string): boolean {
  return UPI_ID_PATTERN.test(id);
}

export interface UpiPayment {
  /** The payee's UPI ID. */
  upiId: string;
  /** The payee's name, shown by the UPI app before paying. */
  payeeName?: string;
  amountPaise: Paise;
  /** Shown in both parties' UPI history, e.g. "Rent December 2026". */
  note: string;
}

/**
 * A `upi://pay` link (NPCI's UPI linking spec). Opening it lets the tenant
 * pick GPay, PhonePe, Paytm or their bank's app, with the payee and amount
 * filled in; they still confirm with their own UPI PIN. Nothing is paid
 * through UnitHub and nothing comes back to it, so the owner still records
 * the payment (DECISIONS #30).
 */
export function upiPayUrl({ upiId, payeeName, amountPaise, note }: UpiPayment): string {
  const params: [string, string][] = [['pa', upiId]];
  const name = payeeName?.trim();
  if (name) params.push(['pn', name]);
  params.push(['am', (amountPaise / 100).toFixed(2)], ['cu', 'INR'], ['tn', note.slice(0, 80)]);
  return `upi://pay?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}
