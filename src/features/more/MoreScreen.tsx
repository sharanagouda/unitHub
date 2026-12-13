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
import { EditableField } from '@ui/components/EditableField';
import { Screen } from '@ui/components/Screen';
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

const COUNTRY_CODE = '+91';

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

  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // userDoc.phone is the contact number shown to tenants ("call owner");
  // a phone-verified sign-in (dormant) is the fallback if nothing's saved.
  const savedPhone = userDoc?.phone ?? user?.phoneNumber ?? '';
  const phoneDigits = savedPhone.startsWith(COUNTRY_CODE) ? savedPhone.slice(COUNTRY_CODE.length) : savedPhone;
  const signInEmail = user?.email ?? userDoc?.email;

  function saveField(fields: { name?: string; phone?: string }) {
    if (!uid) return Promise.reject(new Error('Not signed in.'));
    return updateDoc(userDocRef(asUserId(uid)), fields);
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
        {/* The email an owner signs in with (free-plan mode) — read-only;
            it's their login, changed only through Firebase Auth. */}
        {signInEmail ? (
          <>
            <ThemedText variant="label">Email</ThemedText>
            <ThemedText variant="body" style={{ marginTop: theme.spacing.xs, marginBottom: theme.spacing.xs }}>
              {signInEmail}
            </ThemedText>
          </>
        ) : null}

        <ThemedText variant="label" style={labelStyle}>
          Role{(userDoc?.roles.length ?? 0) > 1 ? 's' : ''}
        </ThemedText>
        <ThemedText variant="body" style={{ marginTop: theme.spacing.xs }}>
          {(userDoc?.roles ?? []).map(r => ROLE_LABEL[r] ?? r).join(', ') || 'None yet'}
        </ThemedText>

        <EditableField
          label="Display name"
          value={userDoc?.name ?? ''}
          placeholder="Your name"
          // Nothing to display yet for a brand-new user — open straight into
          // the field until a first name is saved.
          startEditing={(userDoc?.name ?? '').trim().length === 0}
          onSave={draft => saveField({ name: draft.trim() })}
        />

        <EditableField
          label="Phone number"
          value={phoneDigits}
          displayValue={savedPhone ? formatIndianPhone(savedPhone) : ''}
          emptyText="Not added — tap the pencil to add"
          placeholder="98765 43210"
          keyboardType="number-pad"
          maxLength={10}
          sanitize={t => t.replace(/\D/g, '').slice(0, 10)}
          isValid={d => d.length === 10}
          prefix={
            <ThemedText variant="body" style={{ marginRight: theme.spacing.sm }}>
              {COUNTRY_CODE}
            </ThemedText>
          }
          onSave={draft => saveField({ phone: `${COUNTRY_CODE}${draft}` })}
        />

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
});
