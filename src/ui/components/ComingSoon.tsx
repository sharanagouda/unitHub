import { Screen } from './Screen';
import { EmptyState } from './EmptyState';

interface Props {
  title: string;
  message: string;
}

/** A placeholder screen for a tab whose real content isn't built yet (Units,
 *  Rent, Issues during the navigation restructure) — an honest "coming
 *  soon", not fabricated data. */
export function ComingSoon({ title, message }: Props) {
  return (
    <Screen>
      <EmptyState title={title} message={message} />
    </Screen>
  );
}
