// lib/patterns.js — Shift-pattern engine for Midnight Oil.
//
// A pattern is a repeating cycle of blocks. Each block:
//   { type: 'day' | 'night' | 'off', days: <integer >= 1>,
//     start?: 'HH:MM', end?: 'HH:MM' }
// 'day' and 'night' blocks need start/end times ('night' ends the NEXT
// morning, e.g. 19:00 -> 07:00). 'off' blocks have no times.
// The pattern repeats forever from startDate: cycle day 0 is the first day
// of the first block.
//
// All date math is done in UTC so daylight-saving changes can never shift
// a shift by an hour.

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** Parse a 'YYYY-MM-DD' string into a Date at UTC midnight. Throws on bad input. */
function parseDate(input) {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) throw new Error('Invalid Date object');
    return new Date(Date.UTC(input.getUTCFullYear(), input.getUTCMonth(), input.getUTCDate()));
  }
  if (typeof input !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    throw new Error(`Invalid date (expected YYYY-MM-DD): ${String(input)}`);
  }
  const [y, m, d] = input.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  // Guard against impossible dates like 2026-02-30 (Date.UTC rolls over).
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    throw new Error(`Invalid calendar date: ${input}`);
  }
  return date;
}

/** Format a Date as 'YYYY-MM-DD' (UTC). */
function formatDate(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Return a new Date n days after the given one. */
function addDays(date, n) {
  return new Date(date.getTime() + n * DAY_MS);
}

/** Whole days from a to b (b - a). Negative when b is before a. */
function diffDays(a, b) {
  return Math.round((b.getTime() - a.getTime()) / DAY_MS);
}

function isValidTime(s) {
  if (typeof s !== 'string' || !/^\d{2}:\d{2}$/.test(s)) return false;
  const [h, m] = s.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

/** Validate a pattern definition. Throws an Error describing the problem. */
function validatePattern(pattern) {
  if (!pattern || typeof pattern !== 'object') throw new Error('Pattern must be an object');
  if (!pattern.startDate) throw new Error('Pattern needs a startDate (YYYY-MM-DD)');
  parseDate(pattern.startDate); // throws if invalid
  if (!Array.isArray(pattern.blocks) || pattern.blocks.length === 0) {
    throw new Error('Pattern needs at least one block');
  }
  for (const [i, b] of pattern.blocks.entries()) {
    if (!b || typeof b !== 'object') throw new Error(`Block ${i} must be an object`);
    if (!['day', 'night', 'off'].includes(b.type)) {
      throw new Error(`Block ${i}: type must be 'day', 'night' or 'off' (got ${JSON.stringify(b.type)})`);
    }
    if (!Number.isInteger(b.days) || b.days < 1) {
      throw new Error(`Block ${i}: days must be a whole number >= 1 (got ${JSON.stringify(b.days)})`);
    }
    if (b.type === 'off') {
      if (b.start !== undefined || b.end !== undefined) {
        throw new Error(`Block ${i}: 'off' blocks must not have start/end times`);
      }
    } else {
      if (!isValidTime(b.start)) throw new Error(`Block ${i}: start must be HH:MM (got ${JSON.stringify(b.start)})`);
      if (!isValidTime(b.end)) throw new Error(`Block ${i}: end must be HH:MM (got ${JSON.stringify(b.end)})`);
    }
  }
}

/** Total days in one full cycle of the pattern. */
function cycleLength(pattern) {
  validatePattern(pattern);
  return pattern.blocks.reduce((sum, b) => sum + b.days, 0);
}

/** Expand one cycle into a per-day list: [{ cycleDay, type, start, end }]. */
function expandCycle(pattern) {
  validatePattern(pattern);
  const days = [];
  let cycleDay = 0;
  for (const b of pattern.blocks) {
    for (let i = 0; i < b.days; i++) {
      days.push({
        cycleDay,
        type: b.type,
        start: b.type === 'off' ? null : b.start,
        end: b.type === 'off' ? null : b.end,
      });
      cycleDay++;
    }
  }
  return days;
}

/** Combine a UTC-midnight date with an 'HH:MM' time into a UTC Date. */
function atTime(date, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), h, m));
}

/**
 * What shift is on a given date?
 * Returns { date, type, start, end, cycleDay, cycleLength, shiftStart, shiftEnd }.
 * shiftStart/shiftEnd are ISO strings (UTC) for work days; null for off days.
 * A 'night' shift's end is the NEXT morning.
 */
function shiftOn(pattern, dateInput) {
  validatePattern(pattern);
  const date = parseDate(dateInput);
  const start = parseDate(pattern.startDate);
  const cycle = cycleLength(pattern);
  const offset = diffDays(start, date);
  const cycleDay = ((offset % cycle) + cycle) % cycle; // wraps both directions
  const day = expandCycle(pattern)[cycleDay];

  let shiftStart = null;
  let shiftEnd = null;
  if (day.type !== 'off') {
    shiftStart = atTime(date, day.start);
    // A night shift ends the next morning; a day shift ends the same day.
    // (If end <= start on a 'day' block, e.g. 07:00 -> 07:00, treat as same-day.)
    shiftEnd = day.type === 'night' ? atTime(addDays(date, 1), day.end) : atTime(date, day.end);
  }

  return {
    date: formatDate(date),
    type: day.type,
    start: day.start,
    end: day.end,
    cycleDay,
    cycleLength: cycle,
    shiftStart: shiftStart ? shiftStart.toISOString() : null,
    shiftEnd: shiftEnd ? shiftEnd.toISOString() : null,
  };
}

/** Shifts for every day from `from` to `to` inclusive. Returns an array of shiftOn results. */
function shiftRange(pattern, fromInput, toInput) {
  validatePattern(pattern);
  const from = parseDate(fromInput);
  const to = parseDate(toInput);
  if (to < from) throw new Error(`shiftRange: 'to' (${formatDate(to)}) is before 'from' (${formatDate(from)})`);
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    out.push(shiftOn(pattern, d));
  }
  return out;
}

/**
 * Find short turnarounds in a date range: places where the gap between the
 * end of one shift and the start of the next is under minHours (default 10).
 * Returns [{ date, gapHours, fromType, toType, kind }] where `date` is the
 * day the later shift starts and kind is 'short' or 'overlap' (negative gap).
 */
function turnarounds(pattern, fromInput, toInput, minHours = 10) {
  validatePattern(pattern);
  const from = parseDate(fromInput);
  const to = parseDate(toInput);
  if (to < from) throw new Error(`turnarounds: 'to' (${formatDate(to)}) is before 'from' (${formatDate(from)})`);
  if (typeof minHours !== 'number' || minHours <= 0) throw new Error('minHours must be a positive number');

  // Look back 2 days so a turnaround landing on the first day of the range
  // is still caught (e.g. a night shift that started the day before).
  const contextStart = addDays(from, -2);
  const days = shiftRange(pattern, contextStart, to);
  const work = days
    .filter((d) => d.type !== 'off')
    .map((d) => ({ ...d, startMs: Date.parse(d.shiftStart), endMs: Date.parse(d.shiftEnd) }))
    .sort((a, b) => a.startMs - b.startMs);

  const flags = [];
  for (let i = 1; i < work.length; i++) {
    const prev = work[i - 1];
    const next = work[i];
    const gapHours = (next.startMs - prev.endMs) / HOUR_MS;
    if (gapHours < minHours && next.date >= formatDate(from) && next.date <= formatDate(to)) {
      flags.push({
        date: next.date,
        gapHours: Math.round(gapHours * 10) / 10,
        fromType: prev.type,
        toType: next.type,
        kind: gapHours < 0 ? 'overlap' : 'short',
      });
    }
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Built-in presets. startDate is an anchor (a Monday) — the cycle repeats
// from here, so any date, past or future, maps to a shift. A real user sets
// their own start date; the anchor only fixes where the cycle begins.
// ---------------------------------------------------------------------------
const PRESETS = {
  'four-on-three-off': {
    id: 'four-on-three-off',
    name: '4 on / 3 off',
    description: 'Four day shifts (07:00–19:00), then three days off. 7-day cycle.',
    startDate: '2026-12-07',
    blocks: [
      { type: 'day', days: 4, start: '07:00', end: '19:00' },
      { type: 'off', days: 3 },
    ],
  },
  'straight-nights': {
    id: 'straight-nights',
    name: 'Straight nights',
    description: 'Five night shifts (19:00–07:00), then two days off. 7-day cycle.',
    startDate: '2026-12-07',
    blocks: [
      { type: 'night', days: 5, start: '19:00', end: '07:00' },
      { type: 'off', days: 2 },
    ],
  },
  panama: {
    id: 'panama',
    name: 'Panama (2-2-3)',
    description: '2 days on, 2 off, 3 nights on, 2 off, 2 days on, 3 off. 14-day cycle.',
    startDate: '2026-12-07',
    blocks: [
      { type: 'day', days: 2, start: '07:00', end: '19:00' },
      { type: 'off', days: 2 },
      { type: 'night', days: 3, start: '19:00', end: '07:00' },
      { type: 'off', days: 2 },
      { type: 'day', days: 2, start: '07:00', end: '19:00' },
      { type: 'off', days: 3 },
    ],
  },
  'rotating-4-4': {
    id: 'rotating-4-4',
    name: 'Rotating days & nights (4/4)',
    description: '4 days on, 3 off, 4 nights on, 3 off. 14-day cycle.',
    startDate: '2026-12-07',
    blocks: [
      { type: 'day', days: 4, start: '07:00', end: '19:00' },
      { type: 'off', days: 3 },
      { type: 'night', days: 4, start: '19:00', end: '07:00' },
      { type: 'off', days: 3 },
    ],
  },
};

function getPreset(id) {
  const preset = PRESETS[id];
  if (!preset) throw new Error(`Unknown preset: ${id} (known: ${Object.keys(PRESETS).join(', ')})`);
  return preset;
}

module.exports = {
  parseDate,
  formatDate,
  addDays,
  diffDays,
  validatePattern,
  cycleLength,
  expandCycle,
  shiftOn,
  shiftRange,
  turnarounds,
  PRESETS,
  getPreset,
};
