// End of 29 December 2026 in Asia/Kolkata. After this instant, the free pass stops.
export const SUPERGENCE_FREE_UNTIL_MS = Date.parse('2026-12-29T18:30:00.000Z');
export const SUPERGENCE_FREE_UNTIL_LABEL = '29 December 2026';
export const SUPERGENCE_FREE_ENDED = `The free Supergence period ended on ${SUPERGENCE_FREE_UNTIL_LABEL}.`;

export function supergenceFreePeriodOpen(at = Date.now()) {
  return Number(at) < SUPERGENCE_FREE_UNTIL_MS;
}
