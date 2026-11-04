/** Fixed pixel sizes from the design spec — distinct from `spacing.ts`'s
 *  gap/padding scale, since these are exact component dimensions, not a
 *  multiplier scale. */
export const sizes = {
  buttonHeight: 48,
  inputHeight: 52,
  screenMargin: 20,
} as const;

export type SizeToken = keyof typeof sizes;
