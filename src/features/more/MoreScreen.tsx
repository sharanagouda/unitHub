import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { signOut } from '@react-native-firebase/auth';
import { getDocs, updateDoc } from '@react-native-firebase/firestore';
import { asUserId } from '@domain/ids';
import { newBatch, tenanciesByOwner, userDocRef } from '@data/refs';
import { isValidPan, sanitizePan } from '@domain/pan';
import { isValidUpiId, sanitizeUpiId } from '@domain/upi';
import { ownerProfileOf, syncOwnerProfile } from '@data/ownerProfile';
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
import { clearRentWidget } from '@lib/rentWidget';
import { useTheme } from '@ui/ThemeProvider';
import { EditableField } from '@ui/components/EditableField';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { ThemedButton } from '@ui/components/ThemedButton';
import { TextField } from '@ui/components/TextField';
import { ThemedText } from '@ui/components/ThemedText';
import { ThemeToggle } from '@ui/components/ThemeToggle';
import { LanguagePicker } from '@ui/components/LanguagePicker';
import { CurrencyPicker } from '@ui/components/CurrencyPicker';
import { TranslationInfoButton } from '@ui/components/TranslationInfoButton';
import { useLanguage, useT } from '@i18n';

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


const COUNTRY_CODE = '+91';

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
  const t = useT();
  const [language] = useLanguage();
  const RENT_COLLECTION_OPTIONS: ReadonlyArray<{ value: RentCollection; label: string }> = [
    { value: 'arrears', label: t('more.afterMonth') },
    { value: 'advance', label: t('more.inAdvance') },
  ];
  const VIEW_OPTIONS: ReadonlyArray<{ value: 'owner' | 'tenant'; label: string }> = [
    { value: 'owner', label: t('common.owner') },
    { value: 'tenant', label: t('common.tenant') },
  ];
  const ROLE_LABEL: Record<string, string> = { owner: t('common.owner'), tenant: t('common.tenant') };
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
      setExportError(t('more.exportError'));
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

  function saveField(fields: { name?: string; phone?: string; pan?: string; upiId?: string; rentCollection?: RentCollection }) {
    if (!uid) return Promise.reject(new Error(t('common.notSignedIn')));
    return updateDoc(userDocRef(asUserId(uid)), fields);
  }

  /** Name, phone, PAN and UPI ID are also copied onto the owner's tenancies, for their tenants (DECISIONS #30). */
  async function saveProfileField(fields: { name?: string; phone?: string; pan?: string; upiId?: string }) {
    await saveField(fields);
    if (uid && isOwner) syncOwnerProfile(asUserId(uid), ownerProfileOf({ ...userDoc, ...fields })).catch(() => {});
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
        clearRentWidget();
        await signOut(authInstance()).catch(() => {});
      }
    } catch (err) {
      setDeleteError(friendlyAuthError(err, err instanceof Error ? err.message : t('more.deleteError'), t));
      setDeleting(false);
    }
  }

  const needsPassword = FREE_PLAN_MODE && !!user?.email;

  function confirmDeleteAccount() {
    Alert.alert(
      t('more.deleteTitle'),
      isOwner ? t('more.deleteOwnerBody') : t('more.deleteTenantBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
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
    <Screen topInset>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" bleedTop={false} showsVerticalScrollIndicator={false}>
        {/* Owner and tenant on one account (e.g. renting out a house back
            home while renting a flat in the city): switch which tabs show. */}
        {canSwitchRole ? (
          <View style={{ marginBottom: theme.spacing.lg }}>
            <View style={styles.themeRow}>
              <ThemedText variant="body">{t('more.viewAs')}</ThemedText>
              <SegmentedControl
                options={VIEW_OPTIONS}
                value={currentView}
                onChange={v => {
                  if (v !== currentView) onSwitchRole();
                }}
              />
            </View>
            <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
              {currentView === 'owner' ? t('more.viewAsOwnerHint') : t('more.viewAsTenantHint')}
            </ThemedText>
          </View>
        ) : null}

        {/* The email an owner signs in with (free-plan mode) — read-only;
            it's their login, changed only through Firebase Auth. */}
        {signInEmail ? (
          <>
            <ThemedText variant="label">{t('more.email')}</ThemedText>
            <ThemedText variant="body" style={{ marginTop: theme.spacing.xs, marginBottom: theme.spacing.xs }}>
              {signInEmail}
            </ThemedText>
          </>
        ) : null}

        <ThemedText variant="label" style={labelStyle}>
          {(userDoc?.roles.length ?? 0) > 1 ? t('more.roles') : t('more.role')}
        </ThemedText>
        <ThemedText variant="body" style={{ marginTop: theme.spacing.xs }}>
          {(userDoc?.roles ?? []).map(r => ROLE_LABEL[r] ?? r).join(', ') || t('more.noneYet')}
        </ThemedText>

        <EditableField
          label={t('more.displayName')}
          value={userDoc?.name ?? ''}
          placeholder={t('more.yourName')}
          // Nothing to display yet for a brand-new user — open straight into
          // the field until a first name is saved.
          startEditing={(userDoc?.name ?? '').trim().length === 0}
          onSave={draft => saveProfileField({ name: draft.trim() })}
        />

        <EditableField
          label={t('more.phone')}
          value={phoneDigits}
          displayValue={savedPhone ? formatIndianPhone(savedPhone) : ''}
          emptyText={t('more.phoneEmpty')}
          placeholder="98765 43210"
          keyboardType="number-pad"
          maxLength={10}
          sanitize={text => text.replace(/\D/g, '').slice(0, 10)}
          isValid={d => d.length === 10}
          prefix={
            <ThemedText variant="body" style={{ marginRight: theme.spacing.sm }}>
              {COUNTRY_CODE}
            </ThemedText>
          }
          onSave={draft => saveProfileField({ phone: `${COUNTRY_CODE}${draft}` })}
        />

        {/* Optional — printed on rent receipts next to "(Landlord)". Saving
            an empty field clears it. */}
        {ownerView ? (
          <EditableField
            label={t('more.pan')}
            value={userDoc?.pan ?? ''}
            emptyText={t('more.panEmpty')}
            placeholder="ABCDE1234F"
            autoCapitalize="characters"
            maxLength={10}
            sanitize={sanitizePan}
            isValid={d => d === '' || isValidPan(d)}
            onSave={draft => saveProfileField({ pan: draft })}
          />
        ) : null}

        {/* Optional — tenants get a "Pay by UPI" button that opens their UPI
            app with this ID and the amount filled in. */}
        {ownerView ? (
          <EditableField
            label={t('more.upiId')}
            value={userDoc?.upiId ?? ''}
            emptyText={t('more.upiEmpty')}
            placeholder="name@okhdfcbank"
            autoCapitalize="none"
            keyboardType="email-address"
            maxLength={100}
            sanitize={sanitizeUpiId}
            isValid={d => d === '' || isValidUpiId(d)}
            onSave={draft => saveProfileField({ upiId: draft })}
          />
        ) : null}

        {ownerView ? (
          <View style={{ marginTop: theme.spacing.lg }}>
            <View style={styles.themeRow}>
              <ThemedText variant="body">{t('more.rentCollected')}</ThemedText>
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
              {rentCollection === 'arrears' ? t('more.arrearsHint') : t('more.advanceHint')}
            </ThemedText>
          </View>
        ) : null}

        {ownerView ? (
          <View style={{ marginTop: theme.spacing.lg }}>
            <View style={styles.themeRow}>
              <ThemedText variant="body">{t('more.reminders')}</ThemedText>
              <Switch
                value={remindersOn}
                onValueChange={setRemindersOn}
                accessibilityLabel={t('more.reminders')}
                trackColor={{ true: theme.colors.primary, false: theme.colors.border }}
              />
            </View>
            <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
              {remindersOn ? t('more.remindersOnHint') : t('more.remindersOffHint')}
            </ThemedText>
          </View>
        ) : null}

        <View style={[styles.themeRow, { paddingVertical: theme.spacing.md, marginTop: theme.spacing.lg }]}>
          <ThemedText variant="body">{t('more.theme')}</ThemedText>
          <ThemeToggle />
        </View>

        <View style={{ marginBottom: theme.spacing.md }}>
          <View style={[styles.labelRow, { gap: theme.spacing.sm, marginBottom: theme.spacing.sm }]}>
            <ThemedText variant="body">
              {/* Keep "Language" readable for someone who picked the wrong one. */}
              {language === 'en' ? 'Language' : `${t('more.language')} · Language`}
            </ThemedText>
            {/* English is the original; every other language was translated automatically. */}
            {language !== 'en' ? <TranslationInfoButton /> : null}
          </View>
          <LanguagePicker />
          {language !== 'en' ? (
            <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
              {t('more.languageHint')}
            </ThemedText>
          ) : null}
        </View>

        <View style={{ marginBottom: theme.spacing.md }}>
          <ThemedText variant="body" style={{ marginBottom: theme.spacing.sm }}>
            {t('more.currency')}
          </ThemedText>
          <CurrencyPicker />
          <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
            {t('more.currencyHint')}
          </ThemedText>
        </View>

        {extraSettingsRow}

        {/* Your own copy of everything, outside the app. */}
        <View style={{ marginTop: theme.spacing.sm }}>
          <ThemedButton
            title={exporting ? t('more.exporting') : t('more.exportAll')}
            onPress={handleExport}
            variant="secondary"
            disabled={exporting || !uid}
          />
          {exportError ? <ThemedText variant="error">{exportError}</ThemedText> : null}
        </View>

        <View style={{ marginTop: theme.spacing.lg, gap: theme.spacing.sm }}>
          <ThemedButton
            title={t('more.signOut')}
            onPress={() => {
              clearRentWidget();
              signOut(authInstance()).catch(() => {});
            }}
            variant="danger"
            disabled={deleting}
          />
        </View>

        {askPassword ? (
          <View style={{ marginTop: theme.spacing.lg }}>
            <TextField
              label={t('more.confirmPassword')}
              value={deletePassword}
              onChangeText={setDeletePassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="current-password"
            />
            <View style={{ gap: theme.spacing.sm }}>
              <ThemedButton
                title={deleting ? t('more.deleting') : t('more.deletePermanently')}
                onPress={doDeleteAccount}
                variant="danger"
                disabled={deleting || deletePassword.length === 0}
              />
              <ThemedButton
                title={t('common.cancel')}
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
            {deleting ? t('more.deleting') : t('more.deleteAccount')}
          </ThemedText>
        </Pressable>
        {deleteError ? (
          <ThemedText variant="error" style={{ ...styles.textCenter, marginTop: theme.spacing.sm }}>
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
  labelRow: { flexDirection: 'row', alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  version: { textAlign: 'center', marginTop: 24, marginBottom: 8 },
  deleteLink: { alignSelf: 'center' },
  themeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
