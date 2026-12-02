// Time helpers that work in the app's timezone (APP_TIMEZONE, e.g. America/Bogota)
// without a date library. Bank emails and the UI speak local wall-clock time;
// the database stores UTC instants (timestamptz).

export const APP_TIMEZONE = process.env.APP_TIMEZONE || "America/Bogota";

export type LocalParts = {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
};

/** Wall-clock parts of `date` as seen in `timeZone`. */
export function utcToLocalParts(date: Date, timeZone = APP_TIMEZONE): LocalParts {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

/** Offset (ms) between `timeZone` wall-clock and UTC at instant `utcMs`. */
function zoneOffsetMs(utcMs: number, timeZone: string): number {
  const p = utcToLocalParts(new Date(utcMs), timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return asUtc - Math.floor(utcMs / 60_000) * 60_000;
}

/** The UTC instant for a wall-clock time in `timeZone`. */
export function localToUtc(p: LocalParts, timeZone = APP_TIMEZONE): Date {
  const guess = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  let utc = guess - zoneOffsetMs(guess, timeZone);
  // Second pass settles DST transitions (no-op for fixed-offset zones like Bogotá).
  utc = guess - zoneOffsetMs(utc, timeZone);
  return new Date(utc);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-01T18:52" — value for <input type="datetime-local">. */
export function toDateTimeLocalValue(date: Date, timeZone = APP_TIMEZONE): string {
  const p = utcToLocalParts(date, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** "2026-12-01 18:52" — for tables and exports. */
export function formatLocal(date: Date, timeZone = APP_TIMEZONE): string {
  return toDateTimeLocalValue(date, timeZone).replace("T", " ");
}

/** "2026-12-01" */
export function toDateValue(date: Date, timeZone = APP_TIMEZONE): string {
  return toDateTimeLocalValue(date, timeZone).slice(0, 10);
}

/** Parses "YYYY-MM-DDTHH:mm" (datetime-local) as wall-clock time in `timeZone`. */
export function parseDateTimeLocal(value: string, timeZone = APP_TIMEZONE): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  return localToUtc({ year, month, day, hour, minute }, timeZone);
}

/** Parses "YYYY-MM-DD" into its parts, or null. */
export function parseDateValue(value: string | null | undefined) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((value ?? "").trim());
  if (!m) return null;
  const [year, month, day] = m.slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

/**
 * UTC range [from, to) covering local dates `fromDate`..`toDate` inclusive.
 */
export function localDateRange(
  fromDate: { year: number; month: number; day: number },
  toDate: { year: number; month: number; day: number },
  timeZone = APP_TIMEZONE,
): { from: Date; to: Date } {
  const from = localToUtc({ ...fromDate, hour: 0, minute: 0 }, timeZone);
  // Day after `toDate`, normalised through Date.UTC (handles month/year rollover).
  const next = new Date(Date.UTC(toDate.year, toDate.month - 1, toDate.day + 1));
  const to = localToUtc(
    { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate(), hour: 0, minute: 0 },
    timeZone,
  );
  return { from, to };
}

/** "2026-12" → local month bounds; invalid/missing → current local month. */
export function monthRange(month: string | null | undefined, now = new Date(), timeZone = APP_TIMEZONE) {
  let year: number;
  let mon: number;
  const m = /^(\d{4})-(\d{2})$/.exec(month ?? "");
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
    year = Number(m[1]);
    mon = Number(m[2]);
  } else {
    const p = utcToLocalParts(now, timeZone);
    year = p.year;
    mon = p.month;
  }
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const { from, to } = localDateRange({ year, month: mon, day: 1 }, { year, month: mon, day: lastDay }, timeZone);
  const shift = (delta: number) => {
    const d = new Date(Date.UTC(year, mon - 1 + delta, 1));
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
  };
  return {
    key: `${year}-${pad(mon)}`,
    from,
    to,
    firstDay: `${year}-${pad(mon)}-01`,
    lastDay: `${year}-${pad(mon)}-${pad(lastDay)}`,
    prev: shift(-1),
    next: shift(1),
  };
}
