import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { signOut } from '@react-native-firebase/auth';
import { updateDoc } from '@react-native-firebase/firestore';
import { asUserId } from '@domain/ids';
import { userDocRef } from '@data/refs';
import { useDoc } from '@data/hooks/useDoc';
import { authInstance } from '@lib/auth';
import { formatIndianPhone } from '@lib/authErrors';
import { useTheme } from '@ui/ThemeProvider';
import { Icon } from '@ui/components/Icon';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { ThemeToggle } from '@ui/components/ThemeToggle';

interface Props {
  canSwitchRole: boolean;
  switchRoleLabel: string;
  onSwitchRole: () => void;
  /** Caller-specific settings row(s) rendered after Theme — e.g. the
   *  tenant's default-landing-tab toggle. MoreScreen stays agnostic of
   *  what it is, same spirit as canSwitchRole/switchRoleLabel. */
  extraSettingsRow?: ReactNode;
}

const ROLE_LABEL: Record<string, string> = { owner: 'Owner', tenant: 'Tenant' };

/**
 * Consolidates what used to be scattered across each home screen: the
 * native-header "Profile" link, the footer's role-switch/sign-out buttons,
 * and the header-row theme toggle — plus (folded in directly, rather than
 * a second screen reached via a "Profile" row) the phone/role display and
 * editable display-name field that used to be ProfileScreen's entire
 * content. One shared screen for both roles' More tab (`MoreStackParamList`
 * is identical on both sides).
 */
export function MoreScreen({ canSwitchRole, switchRoleLabel, onSwitchRole, extraSettingsRow }: Props) {
  const theme = useTheme();
  const user = authInstance().currentUser;
  const uid = user?.uid;
  const ref = useMemo(() => (uid ? userDocRef(asUserId(uid)) : null), [uid]);
  const { data: userDoc } = useDoc(ref);

  const [name, setName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(false);

  const displayName = name ?? userDoc?.name ?? '';
  const canSaveName = displayName.trim().length > 0 && !saving;
  const hasSavedName = (userDoc?.name ?? '').trim().length > 0;
  // Nothing to display yet for a brand-new user — the field opens straight
  // into edit mode until a first name is saved, same as toggling it
  // manually afterwards.
  const isEditingName = editingName || !hasSavedName;

  async function handleSaveName() {
    if (!uid || !canSaveName) return;
    setSaving(true);
    setError(null);
    try {
      await updateDoc(userDocRef(asUserId(uid)), { name: displayName.trim() });
      setEditingName(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your name. Try again.');
    } finally {
      setSaving(false);
    }
  }

  const labelStyle = { marginTop: theme.spacing.md, marginBottom: theme.spacing.xs };

  return (
    <Screen>
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="label">Phone number</ThemedText>
        <ThemedText variant="body" style={{ marginTop: theme.spacing.xs }}>
          {user?.phoneNumber ? formatIndianPhone(user.phoneNumber) : 'Not available'}
        </ThemedText>

        <ThemedText variant="label" style={labelStyle}>
          Role{(userDoc?.roles.length ?? 0) > 1 ? 's' : ''}
        </ThemedText>
        <ThemedText variant="body" style={{ marginTop: theme.spacing.xs }}>
          {(userDoc?.roles ?? []).map(r => ROLE_LABEL[r] ?? r).join(', ') || 'None yet'}
        </ThemedText>

        {isEditingName ? (
          <View style={[styles.nameEditRow, { gap: theme.spacing.sm }]}>
            <TextField
              label="Display name"
              value={displayName}
              onChangeText={setName}
              placeholder="Your name"
              style={{ ...labelStyle, flex: 1 }}
            />
            <Pressable
              onPress={handleSaveName}
              disabled={!canSaveName}
              hitSlop={8}
              style={({ pressed }) => [
                styles.saveNameButton,
                { backgroundColor: theme.colors.primary, opacity: !canSaveName ? 0.4 : pressed ? 0.8 : 1 },
              ]}
            >
              <Icon name="check" size={20} color={theme.colors.onPrimary} />
            </Pressable>
          </View>
        ) : (
          <>
            <ThemedText variant="label" style={labelStyle}>
              Display name
            </ThemedText>
            <View style={[styles.nameRow, { marginTop: theme.spacing.xs }]}>
              <ThemedText variant="body" style={styles.nameText} numberOfLines={1}>
                {displayName}
              </ThemedText>
              <Pressable onPress={() => setEditingName(true)} hitSlop={8}>
                <Icon name="edit" size={18} color={theme.colors.textMuted} />
              </Pressable>
            </View>
          </>
        )}

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.sm }}>
            {error}
          </ThemedText>
        ) : null}

        <View style={[styles.themeRow, { paddingVertical: theme.spacing.md, marginTop: theme.spacing.lg }]}>
          <ThemedText variant="body">Theme</ThemedText>
          <ThemeToggle />
        </View>

        {extraSettingsRow}

        <View style={{ marginTop: theme.spacing.lg, gap: theme.spacing.sm }}>
          {canSwitchRole ? <ThemedButton title={switchRoleLabel} onPress={onSwitchRole} variant="secondary" /> : null}
          <ThemedButton title="Sign out" onPress={() => signOut(authInstance())} variant="danger" />
        </View>

        <ThemedText variant="muted" style={styles.version}>
          {/* require(), not a static import: there's no resolveJsonModule
           *  flag in tsconfig, and this is the one place in the app that
           *  needs the package's own version string at all. */}
          {`v${(require('../../../package.json') as { version: string }).version}`}
        </ThemedText>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  version: { textAlign: 'center', marginTop: 24, marginBottom: 8 },
  themeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  nameRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  nameText: { flex: 1 },
  // alignItems: 'flex-end' on the row lines the check button up with the
  // bottom of TextField's own input box — TextField is a whole block (its
  // own label sits above the box), so "same line" means level with the
  // input itself, not the block's label.
  nameEditRow: { flexDirection: 'row', alignItems: 'flex-end' },
  saveNameButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
