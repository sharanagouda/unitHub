import { I18nManager } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';

/**
 * The app's one icon entry point — every screen asks for a semantic name
 * ("home", not "home-filled" or whatever MaterialIcons calls it), so a
 * future icon-set swap (the mockup's spec was "Material Symbols Rounded",
 * which isn't an installable package — see
 * .claude/plans/expressive-napping-candy.md) only touches this file.
 */
export type IconName =
  | 'home'
  | 'units'
  | 'rent'
  | 'expenses'
  | 'issues'
  | 'more'
  | 'add'
  | 'expandMore'
  | 'expandLess'
  | 'share'
  | 'edit'
  | 'check'
  | 'download'
  | 'back'
  | 'eye'
  | 'eyeOff'
  | 'checkBox'
  | 'checkBoxBlank'
  | 'findHome'
  | 'info'
  | 'delete';

const GLYPH: Record<IconName, Parameters<typeof MaterialIcons>[0]['name']> = {
  home: 'home',
  findHome: 'travel-explore',
  units: 'apartment',
  rent: 'receipt-long',
  expenses: 'account-balance-wallet',
  issues: 'build',
  more: 'more-horiz',
  add: 'add',
  expandMore: 'expand-more',
  expandLess: 'expand-less',
  share: 'share',
  edit: 'edit',
  check: 'check',
  download: 'file-download',
  back: 'arrow-back',
  eye: 'visibility',
  eyeOff: 'visibility-off',
  checkBox: 'check-box',
  checkBoxBlank: 'check-box-outline-blank',
  info: 'info-outline',
  delete: 'delete-outline',
};

interface Props {
  name: IconName;
  size?: number;
  color?: string;
}

/** Arrows that point "back" must point right in a right-to-left layout. */
const MIRROR_IN_RTL: ReadonlySet<IconName> = new Set(['back']);

export function Icon({ name, size = 24, color }: Props) {
  const mirrored = I18nManager.isRTL && MIRROR_IN_RTL.has(name);
  return (
    <MaterialIcons
      name={GLYPH[name]}
      size={size}
      {...(color !== undefined ? { color } : {})}
      {...(mirrored ? { style: { transform: [{ scaleX: -1 }] } } : {})}
    />
  );
}
