import { useMemo, useState } from 'react';
import { Share, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { asUserId } from '@domain/ids';
import { unitDocRef, tenanciesByOwner } from '@data/refs';
import type { TenancyDoc } from '@data/schemas/tenancy';
import { useCollection } from '@data/hooks/useCollection';
import { useDoc } from '@data/hooks/useDoc';
import { createLinkCodeDirect } from '@lib/freePlanActions';
import { createLinkCode } from '@lib/functions';
import { FREE_PLAN_MODE } from '@lib/plan';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { unitLabel } from '@ui/unitLabel';
import { Card } from '@ui/components/Card';
import { EmptyState } from '@ui/components/EmptyState';
import { OfflineBanner } from '@ui/components/OfflineBanner';
import { Screen } from '@ui/components/Screen';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { ScreenScrollView } from '@ui/components/ScreenScrollView';

interface Props {
  uid: string;
}

function formatExpiry(d: Date): string {
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

function isExpired(tenancy: TenancyDoc): boolean {
  const expiresAt = tenancy.linkCodeExpiresAt;
  return !expiresAt || expiresAt.toDate() < new Date();
}

/** One tenancy's row: unit label + tenant name, whether it's already
 *  linked, and whatever state its code is in. A fresh generate/regenerate
 *  call doesn't update local state directly — the live tenanciesByOwner
 *  listener picks up the Cloud Function's write on its own, same as every
 *  other screen here. Works the same whether the tenancy is unclaimed
 *  (first link) or already linked (re-link — e.g. the tenant lost their
 *  anonymous account and needs back in; createLinkCode/redeemLinkCode
 *  allow this and backfill the new uid across existing rentPeriods/
 *  rentPayments, so the tenant's old receipts come back with them). */
function TenantLinkRow({ tenancy }: { tenancy: TenancyDoc }) {
  const theme = useTheme();
  const { data: unit } = useDoc(useMemo(() => unitDocRef(tenancy.unitId), [tenancy.unitId]));
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const isLinked = !!tenancy.tenantUserId;
  const hasValidCode = !!tenancy.linkCode && !isExpired(tenancy);

  async function handleGenerate() {
    setGenerating(true);
    setError(null);
    try {
      if (FREE_PLAN_MODE) await createLinkCodeDirect(tenancy.id);
      else await createLinkCode({ tenancyId: tenancy.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate a code. Try again.');
    } finally {
      setGenerating(false);
    }
  }

  function handleShare() {
    if (tenancy.linkCode) Share.share({ message: tenancy.linkCode });
  }

  function handleCopy() {
    if (!tenancy.linkCode) return;
    Clipboard.setString(tenancy.linkCode);
    // Reverts on its own — no dismiss action needed for a label this short-
    // lived, same precedent as the transient "Generating…"/"Saving…" labels
    // already used throughout this screen's own buttons.
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <Card style={{ marginBottom: theme.spacing.sm }}>
      <ThemedText variant="body">{tenancy.tenantName}</ThemedText>
      {unit ? (
        <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
          {`Unit ${unitLabel(unit)}`}
        </ThemedText>
      ) : null}
      <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
        {isLinked ? 'Linked' : 'Not linked yet'}
      </ThemedText>

      {hasValidCode ? (
        <View style={{ marginTop: theme.spacing.sm }}>
          <ThemedText variant="title" style={{ letterSpacing: 4 }}>
            {tenancy.linkCode}
          </ThemedText>
          <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
            {`Valid until ${formatExpiry(tenancy.linkCodeExpiresAt!.toDate())}`}
          </ThemedText>
          <View style={{ flexDirection: 'row', gap: theme.spacing.sm, marginTop: theme.spacing.sm }}>
            <View style={{ flex: 1 }}>
              <ThemedButton title={copied ? 'Copied!' : 'Copy'} onPress={handleCopy} variant="secondary" />
            </View>
            <View style={{ flex: 1 }}>
              <ThemedButton title="Share" onPress={handleShare} />
            </View>
          </View>
          <View style={{ marginTop: theme.spacing.sm }}>
            <ThemedButton
              title={generating ? 'Generating…' : 'Generate new code'}
              onPress={handleGenerate}
              variant="secondary"
              disabled={generating}
            />
          </View>
        </View>
      ) : (
        <View style={{ marginTop: theme.spacing.sm }}>
          <ThemedButton
            title={generating ? 'Generating…' : isLinked ? 'Re-link (lost access?)' : 'Generate code'}
            onPress={handleGenerate}
            variant={isLinked ? 'secondary' : 'primary'}
            disabled={generating}
          />
        </View>
      )}

      {error ? (
        <ThemedText variant="error" style={{ marginTop: theme.spacing.sm }}>
          {error}
        </ThemedText>
      ) : null}
    </Card>
  );
}

/**
 * Lists this owner's active tenancies — each a candidate for generating a
 * short code to share with its tenant (AddTenantScreen stops here; code
 * generation is a separate, deliberate action from the More tab, not an
 * inline post-save modal). Every row supports both a first link and a
 * re-link (recovery), since an anonymous tenant account that's lost has no
 * other way back in. The free-of-cost replacement for the old phone-invite
 * flow (createTenantInvite), reached from MoreScreen's `extraSettingsRow`
 * slot, owner-only.
 */
export function TenantLinksScreen({ uid }: Props) {
  const theme = useTheme();
  const ownerId = useMemo(() => asUserId(uid), [uid]);
  const { data: tenancies, loading, error, fromCache } = useCollection(useMemo(() => tenanciesByOwner(ownerId), [ownerId]));

  const active = tenancies.filter(t => t.status === 'active');

  if (loading && tenancies.length === 0) {
    return <CenteredMessage text="Loading your tenants…" />;
  }
  if (error) {
    return <CenteredMessage text={`Couldn't load your tenants: ${error.message}`} />;
  }

  return (
    <Screen>
      <OfflineBanner visible={fromCache} />
      <ScreenScrollView showsVerticalScrollIndicator={false}>
        {active.length === 0 ? (
          <EmptyState title="No active tenants yet" message="Tenants you add will show up here." />
        ) : (
          <>
            <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
              Generate a code for a tenant you've added, then share it with them however you like — they enter it in
              their own app to link. A tenant who's lost access to their account can be re-linked the same way — it
              brings their rent history back with them.
            </ThemedText>
            {active.map(t => (
              <TenantLinkRow key={t.id} tenancy={t} />
            ))}
          </>
        )}
      </ScreenScrollView>
    </Screen>
  );
}
