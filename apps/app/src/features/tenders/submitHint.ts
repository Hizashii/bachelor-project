// Says why a carrier's Submit button is disabled, so it never looks broken.
// Returns null when no hint is needed (including for roles that cannot submit).

export type SubmitHint = "saveFirst" | "noDraft" | null;

export function submitHint(
  canSubmit: boolean,
  dirty: boolean,
  revision: number,
): SubmitHint {
  if (!canSubmit) return null;
  if (dirty) return "saveFirst";
  if (revision === 0) return "noDraft";
  return null;
}
