import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { signOut } from '@react-native-firebase/auth';
import { getDocs, updateDoc } from '@react-native-firebase/firestore';
import { asUserId } from '@domain/ids';
import { newBatch, tenanciesByOwner, userDocRef } from '@data/refs';
import { isValidPan, sanitizePan } from '@domain/pan';
import { DEFAULT_RENT_COLLECTION, type RentCollection } from '@domain/rent/collection';
import { SegmentedControl } from '@ui/components/SegmentedControl';
import { useDoc } from '@data/hooks/useDoc';
import { authInstance } from '@lib/auth';
import { formatIndianPhone, friendlyAuthError } from '@lib/authErrors';
import { deleteAccount } from '@lib/functions';
import { FREE_PLAN_MODE } from '@lib/plan';
import { useRemindersEnabled } from '@lib/reminders';
import { selfDeleteAccount } from '@lib/selfDeleteAccount';
import { exportAllMyData } from '@lib/dataExport';
import { reportError } from '@lib/crashReporting';
import { useTheme } from '@ui/ThemeProvider';
import { EditableField } from '@ui/components/EditableField';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { ThemedButton } from '@ui/components/ThemedButton';
import { TextField } from '@ui/components/TextField';
import { ThemedText } from '@ui/components/ThemedText';
import { ThemeToggle } from '@ui/components/ThemeToggle';

interface Props {
  /** Which tabs are showing — an account can be both an owner (a house it
   *  rents out) and a tenant (the place it rents), DECISIONS #24. */
  currentView: 'owner' | 'tenant';
  canSwitchRole: boolean;
  onSwitchRole: () => void;
  /** Caller-specific settings row(s) rendered after Theme — e.g. the
   *  tenant's default-landing-tab toggle. MoreScreen stays agnostic of
   *  what it is, same spirit as canSwitchRole/switchRoleLabel. */
  extraSettingsRow?: ReactNode;
}

const RENT_COLLECTION_OPTIONS: ReadonlyArray<{ value: RentCollection; label: string }> = [
  { value: 'arrears', label: 'After month' },
  { value: 'advance', label: 'In advance' },
];

const VIEW_OPTIONS: ReadonlyArray<{ value: 'owner' | 'tenant'; label: string }> = [
  { value: 'owner', label: 'Owner' },
  { value: 'tenant', label: 'Tenant' },
];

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
/** Copies the owner's collection setting onto each of their tenancies. */
async function syncRentCollection(uid: string, mode: RentCollection): Promise<void> {
  const snap = await getDocs(tenanciesByOwner(asUserId(uid)));
  const stale = (snap?.docs ?? []).filter(d => d.data().rentCollection !== mode);
  for (let i = 0; i < stale.length; i += 400) {
    const batch = newBatch();
    for (const d of stale.slice(i, i + 400)) batch.update(d.ref, { rentCollection: mode });
    await batch.commit();
  }
}

export function MoreScreen({ currentView, canSwitchRole, onSwitchRole, extraSettingsRow }: Props) {
  const theme = useTheme();
  const user = authInstance().currentUser;
  const uid = user?.uid;
  const ref = useMemo(() => (uid ? userDocRef(asUserId(uid)) : null), [uid]);
  const { data: userDoc } = useDoc(ref);

  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Email accounts (free plan) confirm with their password before deleting.
  const [askPassword, setAskPassword] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  async function handleExport() {
    if (!uid) return;
    setExporting(true);
    setExportError(null);
    try {
      await exportAllMyData(uid, currentView);
    } catch (err) {
      reportError(err, 'data export');
      setExportError('Could not create the file. Check your connection and try again.');
    } finally {
      setExporting(false);
    }
  }

  // userDoc.phone is the contact number shown to tenants ("call owner");
  // a phone-verified sign-in (dormant) is the fallback if nothing's saved.
  const savedPhone = userDoc?.phone ?? user?.phoneNumber ?? '';
  const phoneDigits = savedPhone.startsWith(COUNTRY_CODE) ? savedPhone.slice(COUNTRY_CODE.length) : savedPhone;
  const signInEmail = user?.email ?? userDoc?.email;
  const isOwner = userDoc?.roles.includes('owner') ?? false;
  // Owner-only settings follow the view, not the role: a dual-role account
  // looking at its tenant tabs doesn't need its landlord PAN here.
  const ownerView = currentView === 'owner';
  const rentCollection = userDoc?.rentCollection ?? DEFAULT_RENT_COLLECTION;
  const [remindersOn, setRemindersOn] = useRemindersEnabled();

  function saveField(fields: { name?: string; phone?: string; pan?: string; rentCollection?: RentCollection }) {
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
        await selfDeleteAccount(deletePassword || undefined);
      } else {
        await deleteAccount();
        // The Auth user no longer exists server-side; signing out locally
        // lets useAuthUser start a fresh anonymous session (→ role choice).
        await signOut(authInstance()).catch(() => {});
      }
    } catch (err) {
      setDeleteError(friendlyAuthError(err, err instanceof Error ? err.message : 'Could not delete your account. Try again.'));
      setDeleting(false);
    }
  }

  const needsPassword = FREE_PLAN_MODE && !!user?.email;

  function confirmDeleteAccount() {
    Alert.alert(
      'Delete your account?',
      isOwner
        ? 'This permanently deletes your account and all your properties, units, tenants, rent records, expenses, issues and photos. Your tenants will lose access to that history too. This cannot be undone.'
        : 'This permanently deletes your account, your personal expenses and the issues you reported. Your landlord keeps their own rent records. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            if (needsPassword) {
              setDeleteError(null);
              setAskPassword(true);
            } else {
              doDeleteAccount();
            }
          },
        },
      ],
    );
  }

  const labelStyle = { marginTop: theme.spacing.md, marginBottom: theme.spacing.xs };

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* Owner and tenant on one account (e.g. renting out a house back
            home while renting a flat in the city): switch which tabs show. */}
        {canSwitchRole ? (
          <View style={{ marginBottom: theme.spacing.lg }}>
            <View style={styles.themeRow}>
              <ThemedText variant="body">View as</ThemedText>
              <SegmentedControl
                options={VIEW_OPTIONS}
                value={currentView}
                onChange={v => {
                  if (v !== currentView) onSwitchRole();
                }}
              />
            </View>
            <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
              {currentView === 'owner'
                ? 'Showing the properties you rent out. Switch to Tenant for the place you rent.'
                : 'Showing the place you rent. Switch to Owner for the properties you rent out.'}
            </ThemedText>
          </View>
        ) : null}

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

        {/* Optional — printed on rent receipts next to "(Landlord)". Saving
            an empty field clears it. */}
        {ownerView ? (
          <EditableField
            label="PAN (optional)"
            value={userDoc?.pan ?? ''}
            emptyText="Not added — shown on rent receipts if added"
            placeholder="ABCDE1234F"
            autoCapitalize="characters"
            maxLength={10}
            sanitize={sanitizePan}
            isValid={d => d === '' || isValidPan(d)}
            onSave={draft => saveField({ pan: draft })}
          />
        ) : null}

        {ownerView ? (
          <View style={{ marginTop: theme.spacing.lg }}>
            <View style={styles.themeRow}>
              <ThemedText variant="body">Rent collected</ThemedText>
              <SegmentedControl
                options={RENT_COLLECTION_OPTIONS}
                value={rentCollection}
                onChange={mode => {
                  saveField({ rentCollection: mode }).catch(() => {});
                  // And on every tenancy, so tenants see the same month.
                  if (uid) syncRentCollection(uid, mode).catch(() => {});
                }}
              />
            </View>
            <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
              {rentCollection === 'arrears'
                ? "After the month — e.g. November's rent is collected in December, so the Rent list shows November."
                : "In advance — e.g. December's rent is collected in December, so the Rent list shows December."}
            </ThemedText>
          </View>
        ) : null}

        {ownerView ? (
          <View style={{ marginTop: theme.spacing.lg }}>
            <View style={styles.themeRow}>
              <ThemedText variant="body">Rent reminders</ThemedText>
              <Switch
                value={remindersOn}
                onValueChange={setRemindersOn}
                accessibilityLabel="Rent reminders"
                trackColor={{ true: theme.colors.primary, false: theme.colors.border }}
              />
            </View>
            <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
              {remindersOn
                ? 'Home lists rent that is overdue or due within a week, with a button to remind each tenant.'
                : 'Off: Home won’t list rent that is due or overdue.'}
            </ThemedText>
          </View>
        ) : null}

        <View style={[styles.themeRow, { paddingVertical: theme.spacing.md, marginTop: theme.spacing.lg }]}>
          <ThemedText variant="body">Theme</ThemedText>
          <ThemeToggle />
        </View>

        {extraSettingsRow}

        {/* Your own copy of everything, outside the app. */}
        <View style={{ marginTop: theme.spacing.sm }}>
          <ThemedButton
            title={exporting ? 'Preparing your file…' : 'Download all my data (Excel)'}
            onPress={handleExport}
            variant="secondary"
            disabled={exporting || !uid}
          />
          {exportError ? <ThemedText variant="error">{exportError}</ThemedText> : null}
        </View>

        <View style={{ marginTop: theme.spacing.lg, gap: theme.spacing.sm }}>
          <ThemedButton title="Sign out" onPress={() => signOut(authInstance())} variant="danger" disabled={deleting} />
        </View>

        {askPassword ? (
          <View style={{ marginTop: theme.spacing.lg }}>
            <TextField
              label="Enter your password to confirm"
              value={deletePassword}
              onChangeText={setDeletePassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="current-password"
            />
            <View style={{ gap: theme.spacing.sm }}>
              <ThemedButton
                title={deleting ? 'Deleting account…' : 'Delete my account permanently'}
                onPress={doDeleteAccount}
                variant="danger"
                disabled={deleting || deletePassword.length === 0}
              />
              <ThemedButton
                title="Cancel"
                onPress={() => {
                  setAskPassword(false);
                  setDeletePassword('');
                  setDeleteError(null);
                }}
                variant="secondary"
                disabled={deleting}
              />
            </View>
          </View>
        ) : null}

        <Pressable
          onPress={confirmDeleteAccount}
          disabled={deleting || askPassword}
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
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  version: { textAlign: 'center', marginTop: 24, marginBottom: 8 },
  deleteLink: { alignSelf: 'center' },
  themeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
