/**
 * Every color the app uses lives here — screens reference tokens, never hex
 * literals, so a palette change is a one-file edit instead of a grep-and-pray.
 *
 * Status tones map onto `@domain/types`' `RentPeriodStatus` ('paid'|
 * 'partial'|'pending') plus a fourth state the domain ledger also produces
 * (`Ledger.creditPaise > 0`, an overpaid/credit balance) — four tones, no
 * overlap, each with an `on*` pair for text/icon color on top of it.
 */
export interface ColorTokens {
  background: string;
  surface: string;
  border: string;

  text: string;
  textMuted: string;

  primary: string;
  onPrimary: string;

  success: string; // paid
  onSuccess: string;
  warning: string; // partial
  onWarning: string;
  danger: string; // pending
  onDanger: string;
  credit: string; // overpaid / unapplied credit
  onCredit: string;
}

// Brand palette (light mode is the source of truth — dark mode derives its
// accents from the same hue family, lightened for contrast on a dark
// background, the way this file already did before the rebrand).
export const lightColors: ColorTokens = {
  background: '#F7FAF9',
  surface: '#FFFFFF',
  border: '#E2EAE7',

  text: '#172B2A',
  textMuted: '#5E726F',

  primary: '#079568',
  onPrimary: '#FFFFFF',

  success: '#16A34A',
  onSuccess: '#FFFFFF',
  warning: '#F59E0B',
  onWarning: '#FFFFFF',
  danger: '#EF4444',
  onDanger: '#FFFFFF',
  credit: '#7C4FE0',
  onCredit: '#FFFFFF',
};

export const darkColors: ColorTokens = {
  background: '#0A1F1C',
  surface: '#073B36',
  border: '#15433D',

  text: '#EAF9F1',
  textMuted: '#9FBFB8',

  primary: '#22C55E',
  onPrimary: '#07301D',

  success: '#4ADE80',
  onSuccess: '#052E12',
  warning: '#FBBF24',
  onWarning: '#2B1D00',
  danger: '#F87171',
  onDanger: '#330A0A',
  credit: '#B18CF2',
  onCredit: '#241539',
};
