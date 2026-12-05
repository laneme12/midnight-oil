// server.js — Midnight Oil (M1).
// Express app serving the plain HTML/CSS/JS frontend plus a small JSON API
// for the shift-pattern engine. Local-first: data lives in midnight-oil.db
// (SQLite) on this machine and nowhere else.

const path = require('node:path');
const express = require('express');
const { openDb, seedDemo, getActivePattern } = require('./lib/db');
const {
  shiftOn,
  shiftRange,
  turnarounds,
  validatePattern,
  cycleLength,
  getPreset,
  PRESETS,
  parseDate,
  formatDate,
  addDays,
} = require('./lib/patterns');

const PORT = Number(process.env.PORT) || 3000;
const VERSION = '0.1.0 (M1)';

const db = openDb();
seedDemo(db);

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, app: 'midnight-oil', version: VERSION });
});

// List the built-in shift patterns.
app.get('/api/presets', (req, res) => {
  res.json(
    Object.values(PRESETS).map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      startDate: p.startDate,
      cycleLength: cycleLength(p),
      blocks: p.blocks,
    })),
  );
});

// Demo data: the seeded nurse, her active pattern, today's shift, and this week.
app.get('/api/demo', (req, res) => {
  const active = getActivePattern(db);
  if (!active) return res.status(404).json({ error: 'No active pattern — database is empty.' });
  const today = formatDate(new Date());
  const weekStart = parseDate(today);
  const weekEnd = addDays(weekStart, 6);
  const week = shiftRange(active, formatDate(weekStart), formatDate(weekEnd));
  res.json({
    user: { id: active.userId, name: active.userName, role: active.userRole },
    pattern: { id: active.id, name: active.name, startDate: active.startDate, blocks: active.blocks },
    today: shiftOn(active, today),
    week,
    turnarounds: turnarounds(active, formatDate(weekStart), formatDate(weekEnd)),
  });
});

// What shift is on a date? ?preset=<id>&date=YYYY-MM-DD (defaults: panama, today).
// A stored pattern can be used instead with ?patternId=<id>.
app.get('/api/shift', (req, res) => {
  try {
    const date = req.query.date || formatDate(new Date());
    let pattern;
    if (req.query.patternId) {
      const row = db
        .prepare('SELECT name, start_date AS startDate, blocks_json AS blocksJson FROM patterns WHERE id = ?')
        .get(Number(req.query.patternId));
      if (!row) return res.status(404).json({ error: `No pattern with id ${req.query.patternId}` });
      pattern = { name: row.name, startDate: row.startDate, blocks: JSON.parse(row.blocksJson) };
    } else {
      pattern = getPreset(req.query.preset || 'panama');
    }
    res.json({ pattern: { name: pattern.name, startDate: pattern.startDate }, shift: shiftOn(pattern, date) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Shifts + short-turnaround flags for a date range.
// Body: { preset?, patternId?, blocks?, startDate?, from, to, minHours? }
app.post('/api/shift-range', (req, res) => {
  try {
    const { from, to } = req.body;
    if (!from || !to) return res.status(400).json({ error: 'Body needs "from" and "to" (YYYY-MM-DD).' });
    let pattern;
    if (req.body.blocks) {
      pattern = { name: 'custom', startDate: req.body.startDate, blocks: req.body.blocks };
    } else if (req.body.patternId) {
      const row = db
        .prepare('SELECT name, start_date AS startDate, blocks_json AS blocksJson FROM patterns WHERE id = ?')
        .get(Number(req.body.patternId));
      if (!row) return res.status(404).json({ error: `No pattern with id ${req.body.patternId}` });
      pattern = { name: row.name, startDate: row.startDate, blocks: JSON.parse(row.blocksJson) };
    } else {
      pattern = getPreset(req.body.preset || 'panama');
    }
    validatePattern(pattern);
    const minHours = req.body.minHours === undefined ? 10 : Number(req.body.minHours);
    res.json({
      pattern: { name: pattern.name, startDate: pattern.startDate, cycleLength: cycleLength(pattern) },
      days: shiftRange(pattern, from, to),
      turnarounds: turnarounds(pattern, from, to, minHours),
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Midnight Oil ${VERSION} running at http://localhost:${PORT}`);
  console.log(`Demo: Maya R. (ICU nurse) on the Panama (2-2-3) schedule — see /api/demo`);
});
