/**
 * "G-01 · 2 BHK", or just "G-01" when there's no type — the one display
 * rule for combining a unit's label and type, used everywhere both show
 * together (FloorsAccordion, RentListScreen, TenantLinksScreen,
 * AddTenantScreen).
 *
 * Skips the type suffix when it's identical to the label, not just when
 * it's absent: AddUnitScreen defaults a left-blank label to the type
 * itself (the label field is optional, the type field is mandatory — see
 * its own comment), so `label === bhkType` is a real, expected case, not
 * just a coincidence — without this check it would render "1 BHK · 1 BHK".
 */
export function unitLabel(unit: { label: string; bhkType?: string | undefined }): string {
  return unit.bhkType && unit.bhkType !== unit.label ? `${unit.label} · ${unit.bhkType}` : unit.label;
}
