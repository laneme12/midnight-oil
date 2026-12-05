// test/patterns.test.js — Tests for the shift-pattern engine.
// Run with: npm test   (node --test test/)

const test = require('node:test');
const assert = require('node:assert/strict');
const {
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
} = require('../lib/patterns');

const panama = PRESETS.panama; // starts 2026-12-07, 14-day cycle
// Cycle map (cycleDay: type): 0 day, 1 day, 2 off, 3 off, 4 night, 5 night,
// 6 night, 7 off, 8 off, 9 day, 10 day, 11 off, 12 off, 13 off.

test('date helpers: parse/format round-trip and day math', () => {
    const d = parseDate('2026-12-07');
    assert.equal(formatDate(d), '2026-12-07');
    assert.equal(formatDate(addDays(d, 1)), '2026-12-08');
    assert.equal(formatDate(addDays(d, -1)), '2026-12-06');
    assert.equal(diffDays(parseDate('2026-12-07'), parseDate('2026-12-21')), 14);
    assert.equal(diffDays(parseDate('2026-12-21'), parseDate('2026-12-07')), -14);
    assert.throws(() => parseDate('2026-02-30'), /Invalid calendar date/);
    assert.throws(() => parseDate('12/07/2026'), /Invalid date/);
    assert.throws(() => parseDate('not-a-date'), /Invalid date/);
});

test('start day: first day of the Panama cycle is a day shift', () => {
    const s = shiftOn(panama, '2026-12-07');
    assert.equal(s.type, 'day');
    assert.equal(s.start, '07:00');
    assert.equal(s.end, '19:00');
    assert.equal(s.cycleDay, 0);
    assert.equal(s.cycleLength, 14);
    assert.equal(s.shiftStart, '2026-12-07T07:00:00.000Z');
    assert.equal(s.shiftEnd, '2026-12-07T19:00:00.000Z');
});

test('mid-pattern: cycle day 4 is the first night shift', () => {
    const s = shiftOn(panama, '2026-12-11'); // start + 4 days
       assert.equal(s.type, 'night');
    assert.equal(s.cycleDay, 4);
    assert.equal(s.shiftStart, '2026-12-11T19:00:00.000Z');
    // A night shift ends the NEXT morning.
       assert.equal(s.shiftEnd, '2026-12-12T07:00:00.000Z');
});

test('mid-pattern: off days carry no times', () => {
    const s = shiftOn(panama, '2026-12-09'); // start + 2 days
       assert.equal(s.type, 'off');
    assert.equal(s.cycleDay, 2);
    assert.equal(s.start, null);
    assert.equal(s.end, null);
    assert.equal(s.shiftStart, null);
    assert.equal(s.shiftEnd, null);
});

test('far future: pattern wraps correctly 400 days out', () => {
    // 2026-12-07 + 400 days = 2028-01-11; 400 % 14 = 8 -> cycle day 8 (off).
       const s = shiftOn(panama, '2028-01-11');
    assert.equal(s.type, 'off');
    assert.equal(s.cycleDay, 8);
    // And exactly one full cycle later it is identical to the start day.
       const oneCycle = shiftOn(panama, '2026-12-21');
    assert.equal(oneCycle.type, 'day');
    assert.equal(oneCycle.cycleDay, 0);
    const far = shiftOn(panama, '2027-12-06'); // start + 364 days = 26 cycles
       assert.equal(far.type, 'day');
    assert.equal(far.cycleDay, 0);
});

test('before the start date: pattern wraps backwards', () => {
    // start - 1 day -> cycle day 13 (off); start - 4 days -> cycle day 10 (day).
       const prev = shiftOn(panama, '2026-12-06');
    assert.equal(prev.type, 'off');
    assert.equal(prev.cycleDay, 13);
    const fourBack = shiftOn(panama, '2026-12-03');
    assert.equal(fourBack.type, 'day');
    assert.equal(fourBack.cycleDay, 10);
});

test('expandCycle: Panama is 2 day, 2 off, 3 night, 2 off, 2 day, 3 off', () => {
    const cycle = expandCycle(panama);
    assert.equal(cycle.length, 14);
    assert.deepEqual(
          cycle.map((d) => d.type),
          ['day', 'day', 'off', 'off', 'night', 'night', 'night', 'off', 'off', 'day', 'day', 'off', 'off', 'off'],
        );
    assert.equal(cycleLength(panama), 14);
    assert.equal(cycleLength(PRESETS['four-on-three-off']), 7);
    assert.equal(cycleLength(PRESETS['straight-nights']), 7);
    assert.equal(cycleLength(PRESETS['rotating-4-4']), 14);
});

test('rotating day/night: day block then night block in one cycle', () => {
    const rot = PRESETS['rotating-4-4'];
    assert.equal(shiftOn(rot, '2026-12-07').type, 'day'); // cycle day 0
       assert.equal(shiftOn(rot, '2026-12-10').type, 'day'); // cycle day 3
       assert.equal(shiftOn(rot, '2026-12-11').type, 'off'); // cycle day 4
       assert.equal(shiftOn(rot, '2026-12-14').type, 'night'); // cycle day 7
       assert.equal(shiftOn(rot, '2026-12-17').type, 'night'); // cycle day 10
       assert.equal(shiftOn(rot, '2026-12-18').type, 'off'); // cycle day 11
});

test('straight nights: five nights then two off', () => {
    const nights = PRESETS['straight-nights'];
    assert.equal(shiftOn(nights, '2026-12-07').type, 'night');
    assert.equal(shiftOn(nights, '2026-12-11').type, 'night'); // cycle day 4
       assert.equal(shiftOn(nights, '2026-12-12').type, 'off'); // cycle day 5
       assert.equal(shiftOn(nights, '2026-12-13').type, 'off'); // cycle day 6
       assert.equal(shiftOn(nights, '2026-12-14').type, 'night'); // next cycle
});

test('shiftRange: a full week from the Panama start', () => {
    const week = shiftRange(panama, '2026-12-07', '2026-12-13');
    assert.equal(week.length, 7);
    assert.deepEqual(
          week.map((d) => `${d.date}:${d.type}`),
          [
                  '2026-12-07:day',
                  '2026-12-08:day',
                  '2026-12-09:off',
                  '2026-12-10:off',
                  '2026-12-11:night',
                  '2026-12-12:night',
                  '2026-12-13:night',
                ],
        );
    assert.throws(() => shiftRange(panama, '2026-12-13', '2026-12-07'), /before 'from'/);
});

test('short-turnaround flag: night ending 07:00 into a day starting 07:00', () => {
    // Nights straight into days with no rest in between: 0 hours between.
       const brutal = {
             id: 'brutal',
             name: 'Brutal flip',
             startDate: '2026-12-07',
             blocks: [
               { type: 'night', days: 2, start: '19:00', end: '07:00' },
               { type: 'day', days: 2, start: '07:00', end: '19:00' },
               { type: 'off', days: 3 },
                   ],
       };
    const flags = turnarounds(brutal, '2026-12-07', '2026-12-13');
    assert.equal(flags.length, 1);
    assert.equal(flags[0].date, '2026-12-09'); // the day shift after the last night
       assert.equal(flags[0].gapHours, 0);
    assert.equal(flags[0].fromType, 'night');
    assert.equal(flags[0].toType, 'day');
    assert.equal(flags[0].kind, 'short');
});

test('short-turnaround flag: overlapping shifts are flagged as overlap', () => {
    const overlap = {
          id: 'overlap',
          name: 'Overlap',
          startDate: '2026-12-07',
          blocks: [
            { type: 'night', days: 1, start: '19:00', end: '07:00' },
            { type: 'day', days: 1, start: '06:00', end: '18:00' },
            { type: 'off', days: 5 },
                ],
    };
    const flags = turnarounds(overlap, '2026-12-07', '2026-12-13');
    assert.equal(flags.length, 1);
    assert.equal(flags[0].date, '2026-12-08');
    assert.equal(flags[0].gapHours, -1);
    assert.equal(flags[0].kind, 'overlap');
});

test('no false flags: Panama and 4-on-3-off have no short turnarounds', () => {
    // Panama: nights are followed by off days; days end 19:00, next day starts 07:00 (12h).
       assert.deepEqual(turnarounds(panama, '2026-12-07', '2026-12-20'), []);
    // 4-on-3-off: day shifts end 19:00, next starts 07:00 next day (12h rest).
       assert.deepEqual(turnarounds(PRESETS['four-on-three-off'], '2026-12-07', '2026-12-20'), []);
    // Straight nights: night ends 07:00, next night starts 19:00 (12h rest).
       assert.deepEqual(turnarounds(PRESETS['straight-nights'], '2026-12-07', '2026-12-20'), []);
    // A custom threshold still flags the brutal flip at 12h when min is 13.
       const brutal = {
             id: 'brutal',
             name: 'Brutal flip',
             startDate: '2026-12-07',
             blocks: [
               { type: 'night', days: 2, start: '19:00', end: '07:00' },
               { type: 'day', days: 2, start: '07:00', end: '19:00' },
               { type: 'off', days: 3 },
                   ],
       };
    const flags = turnarounds(brutal, '2026-12-07', '2026-12-13', 13);
    // Now the 12h gaps also flag: night-to-night, the 0h flip, and day-to-day.
       assert.equal(flags.length, 3);
    assert.equal(flags[0].date, '2026-12-08');
    assert.equal(flags[0].gapHours, 12);
    assert.equal(flags[1].date, '2026-12-09');
    assert.equal(flags[1].gapHours, 0);
    assert.equal(flags[2].date, '2026-12-10');
    assert.equal(flags[2].gapHours, 12);
});

test('validation: bad patterns throw with a useful message', () => {
    assert.throws(() => validatePattern(null), /must be an object/);
    assert.throws(() => validatePattern({ blocks: [] }), /startDate/);
    assert.throws(() => validatePattern({ startDate: '2026-12-07', blocks: [] }), /at least one block/);
    assert.throws(
          () => validatePattern({ startDate: '2026-12-07', blocks: [{ type: 'swing', days: 2 }] }),
          /type must be 'day', 'night' or 'off'/,
        );
    assert.throws(
          () => validatePattern({ startDate: '2026-12-07', blocks: [{ type: 'day', days: 0, start: '07:00', end: '19:00' }] }),
          /days must be a whole number/,
        );
    assert.throws(
          () => validatePattern({ startDate: '2026-12-07', blocks: [{ type: 'day', days: 2, start: '7:00', end: '19:00' }] }),
          /start must be HH:MM/,
        );
    assert.throws(
          () => validatePattern({ startDate: '2026-12-07', blocks: [{ type: 'off', days: 2, start: '07:00' }] }),
          /must not have start\/end/,
        );
    assert.throws(
          () => validatePattern({ startDate: '2026-13-40', blocks: [{ type: 'off', days: 2 }] }),
          /Invalid calendar date/,
        );
});

test('presets: getPreset returns a copy of a known preset, throws on unknown', () => {
    assert.equal(getPreset('panama').name, 'Panama (2-2-3)');
    assert.equal(Object.keys(PRESETS).length, 4);
    assert.throws(() => getPreset('nope'), /Unknown preset/);
});
