const DAY_MS = 86_400_000;

// Single source of truth for the stats period bounds; documented in
// docs/stats-period-contract.md.
export const MIN_PERIOD_DAYS = 1;
export const MAX_PERIOD_DAYS = 365;
export const DEFAULT_PERIOD_DAYS = 30;
export const INVALID_PERIOD_DAYS_MESSAGE = `days must be an integer from ${MIN_PERIOD_DAYS} through ${MAX_PERIOD_DAYS}`;

export function parseStatsDays(value) {
  if (value === undefined) return DEFAULT_PERIOD_DAYS;
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const days = Number(value);
  return Number.isInteger(days) && days >= MIN_PERIOD_DAYS && days <= MAX_PERIOD_DAYS
    ? days
    : null;
}

export function computePeriodWindows(days, now = new Date()) {
  if (
    !Number.isInteger(days) ||
    days < MIN_PERIOD_DAYS ||
    days > MAX_PERIOD_DAYS
  ) {
    throw new RangeError(INVALID_PERIOD_DAYS_MESSAGE);
  }
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const start = today - (days - 1) * DAY_MS;
  return {
    current: { start: new Date(start), end: new Date(today + DAY_MS) },
    previous: { start: new Date(start - days * DAY_MS), end: new Date(start) },
  };
}
