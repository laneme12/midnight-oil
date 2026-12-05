# Midnight Oil — Find your second wind

A local-first life planner for shift workers. About 15 million Americans work
nights or rotating shifts, and every planner assumes a 9-to-5 life. Midnight
Oil builds your day around the shift you're actually on: schedule, sleep,
meals, childcare handoffs, bills, and recovery.

**Built for Alignerr** — "Software Engineer, Project Creation." The project
keeps developing over time; this repo is M1 of the v1 plan
(see `../shift-worker-life-planner-project-plan.md`).

## M1 — what's here

- **Shift-pattern engine** (`lib/patterns.js`) — the core. Given a repeating
  pattern (blocks of day / night / off days) and a start date, it returns the
  shift for *any* date, months ahead, plus short-turnaround flags (less than
  10 hours between shifts by default). Handles 4-on/3-off, straight nights,
  Panama (2-2-3), and rotating day/night schedules. All date math in UTC so
  daylight saving can never shift a shift.
- **Express server** (`server.js`) — serves the frontend and a small JSON API.
- **SQLite storage** (`lib/db.js`) — Node's built-in `node:sqlite`. One file,
  `midnight-oil.db`, on your machine. Nothing uploads anywhere.
- **Demo data** — Maya R., an ICU nurse on the Panama schedule, seeded on
  first run so the page shows something real immediately.
- **Frontend** (`public/`) — plain HTML/CSS/JS, no build step. Enter a
  pattern, see your shift for any date.

## Run it

```bash
npm install
npm test     # 15 tests for the pattern engine
npm start    # serves at http://localhost:3000
```

Node 22.5+ required (uses the built-in `node:sqlite` module).

## API

| Endpoint | What it does |
|---|---|
| `GET /api/health` | `{ ok: true, version }` |
| `GET /api/presets` | Built-in patterns (4 on/3 off, straight nights, Panama, rotating 4/4) |
| `GET /api/demo` | Demo nurse + active pattern + today's shift + this week + turnarounds |
| `GET /api/shift?preset=panama&date=YYYY-MM-DD` | Shift on a date (or `?patternId=<id>`) |
| `POST /api/shift-range` | `{ preset? \| patternId? \| blocks?, startDate?, from, to, minHours? }` → days + turnaround flags |

## Project layout

```
midnight-oil/
├── server.js            # Express app + JSON API
├── lib/
│   ├── patterns.js      # shift-pattern engine (the core)
│   └── db.js            # SQLite open/seed/queries
├── test/
│   └── patterns.test.js # 15 tests, node:test
├── public/
│   ├── index.html       # demo schedule + shift lookup
│   ├── styles.css       # night-shift theme
│   └── app.js           # fetches the API, renders the page
└── midnight-oil.db      # created on first run (gitignored)
```

## What's next (M2–M5)

- **M2** — Sleep planner + your-day timeline (sleep windows, wind-down
  reminders, short-turnaround flags in the UI).
- **M3** — Meals around shifts + childcare handoffs.
- **M4** — Bills/payday timing + Second Wind recovery check (sleep logged
  against target, fatigue flags).
- **M5** — Polish + submit: README screenshots, demo data, Alignerr
  application with the repo linked.

## Privacy

Local-first by design. All data lives in `midnight-oil.db` on your own
machine. No account, no tracking, no uploads.
