import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { signOut } from '@react-native-firebase/auth';
import { updateDoc } from '@react-native-firebase/firestore';
import { asUserId } from '@domain/ids';
import { userDocRef } from '@data/refs';
import { useDoc } from '@data/hooks/useDoc';
import { authInstance } from '@lib/auth';
import { formatIndianPhone } from '@lib/authErrors';
import { deleteAccount } from '@lib/functions';
import { FREE_PLAN_MODE } from '@lib/plan';
import { selfDeleteAccount } from '@lib/selfDeleteAccount';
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
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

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

  async function doDeleteAccount() {
    setDeleting(true);
    setDeleteError(null);
    try {
      if (FREE_PLAN_MODE) {
        // No callable on the free plan — the client deletes its own data
        // under firestore.rules' deletionRequested gate, then signs out.
        await selfDeleteAccount();
      } else {
        await deleteAccount();
        // The Auth user no longer exists server-side; signing out locally
        // lets useAuthUser start a fresh anonymous session (→ role choice).
        await signOut(authInstance()).catch(() => {});
      }
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Could not delete your account. Try again.');
      setDeleting(false);
    }
  }

  function confirmDeleteAccount() {
    const isOwner = userDoc?.roles.includes('owner') ?? false;
    Alert.alert(
      'Delete your account?',
      isOwner
        ? 'This permanently deletes your account and all your properties, units, tenants, rent records, expenses, issues and photos. Your tenants will lose access to that history too. This cannot be undone.'
        : 'This permanently deletes your account, your personal expenses and the issues you reported. Your landlord keeps their own rent records. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: doDeleteAccount },
      ],
    );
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
              style={{ marginTop: theme.spacing.md, flex: 1 }}
            />
            <Pressable
              onPress={handleSaveName}
              disabled={!canSaveName}
              hitSlop={8}
              style={({ pressed }) => [
                styles.saveNameButton,
                // Matches TextField's own default marginBottom exactly (left
                // unoverridden above) — flex-end on the row then aligns each
                // sibling's own *box* bottom, margin included, so giving both
                // the same trailing margin is what makes their visible
                // content (the circle vs. the input's own border) land on
                // the same line, rather than guessing a pixel offset.
                { marginBottom: theme.spacing.md, backgroundColor: theme.colors.primary, opacity: !canSaveName ? 0.4 : pressed ? 0.8 : 1 },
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
          <ThemedButton title="Sign out" onPress={() => signOut(authInstance())} variant="danger" disabled={deleting} />
        </View>

        <Pressable
          onPress={confirmDeleteAccount}
          disabled={deleting}
          hitSlop={8}
          style={[styles.deleteLink, { marginTop: theme.spacing.lg }]}
        >
          <ThemedText variant="label" style={{ color: theme.colors.danger }}>
            {deleting ? 'Deleting account…' : 'Delete account'}
          </ThemedText>
        </Pressable>
        {deleteError ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.sm, textAlign: 'center' }}>
            {deleteError}
          </ThemedText>
        ) : null}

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
  deleteLink: { alignSelf: 'center' },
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
