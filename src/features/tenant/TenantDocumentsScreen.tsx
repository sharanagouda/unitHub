import { TenancyDocumentsCard } from '@features/tenancy/TenancyDocumentsCard';
import { Screen } from '@ui/components/Screen';
import { ScreenScrollView } from '@ui/components/ScreenScrollView';

interface Props {
  route: { params: { tenancyId: string; ownerId: string } };
}

/** The tenant's read-only view of the documents their owner added (DECISIONS #28). */
export function TenantDocumentsScreen({ route }: Props) {
  return (
    <Screen>
      <ScreenScrollView showsVerticalScrollIndicator={false}>
        <TenancyDocumentsCard tenancyId={route.params.tenancyId} ownerId={route.params.ownerId} readOnly />
      </ScreenScrollView>
    </Screen>
  );
}
