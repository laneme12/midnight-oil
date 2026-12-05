// public/app.js — Midnight Oil frontend (M1).
// Talks to the JSON API in server.js. No framework, no build step.

const $ = (sel) => document.querySelector(sel);

function shiftLabel(shift) {
  if (shift.type === 'off') return 'Off';
  const times = `${shift.start}–${shift.end}`;
  return shift.type === 'day' ? `Day shift · ${times}` : `Night shift · ${times}`;
}

function shiftClass(type) {
  return type === 'day' ? 'shift-day' : type === 'night' ? 'shift-night' : 'shift-off';
}

function weekdayShort(isoDate) {
  return new Date(`${isoDate}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
}

async function loadDemo() {
  const res = await fetch('/api/demo');
  const demo = await res.json();
  if (!res.ok) {
    $('#demo-user').textContent = `Could not load demo data: ${demo.error || res.status}`;
    return;
  }
  $('#demo-user').textContent =
    `${demo.user.name} · ${demo.user.role} · ${demo.pattern.name} (cycle starts ${demo.pattern.startDate})`;

  const t = demo.today;
  $('#today').innerHTML =
    `Today, ${t.date}: <span class="${shiftClass(t.type)}">${shiftLabel(t)}</span>` +
    (t.type !== 'off' ? ` <span class="muted">· cycle day ${t.cycleDay + 1} of ${t.cycleLength}</span>` : '');

  $('#week').innerHTML = demo.week
    .map(
      (d) => `<div class="day-cell kind-${d.type}${d.date === t.date ? ' today-cell' : ''}">
        <span class="dow">${weekdayShort(d.date)}</span>
        <span class="dnum">${d.date.slice(8)}</span>
        <span class="kind ${shiftClass(d.type)}">${d.type === 'off' ? 'Off' : d.type === 'day' ? 'Day' : 'Night'}</span>
        <span class="dow">${d.type === 'off' ? '—' : `${d.start}–${d.end}`}</span>
      </div>`,
    )
    .join('');

  const ta = demo.turnarounds;
  $('#turnarounds').innerHTML = ta.length
    ? `<div class="warn">⚠️ Short turnaround this week: ${ta
        .map((f) => `${f.date} — only ${f.gapHours}h between a ${f.fromType} shift and the next ${f.toType} shift`)
        .join('; ')}.</div>`
    : `<div class="ok-note">✓ No short turnarounds this week — every gap between shifts is 10 hours or more.</div>`;
}

async function loadPresets() {
  const res = await fetch('/api/presets');
  const presets = await res.json();
  const select = $('#preset');
  select.innerHTML = presets.map((p) => `<option value="${p.id}">${p.name}</option>`).join('');
  $('#presets').innerHTML = presets
    .map((p) => `<li><strong>${p.name}</strong><span>${p.description}</span></li>`)
    .join('');
}

async function lookup(event) {
  event.preventDefault();
  const preset = $('#preset').value;
  const date = $('#date').value;
  const res = await fetch(`/api/shift?preset=${encodeURIComponent(preset)}&date=${encodeURIComponent(date)}`);
  const data = await res.json();
  if (!res.ok) {
    $('#result').innerHTML = `<span class="muted">Error: ${data.error || res.status}</span>`;
    return;
  }
  const s = data.shift;
  $('#result').innerHTML =
    `<span class="big ${shiftClass(s.type)}">${shiftLabel(s)}</span><br>` +
    `<span class="muted">${s.date} · ${data.pattern.name} · cycle day ${s.cycleDay + 1} of ${s.cycleLength}</span>` +
    (s.type !== 'off'
      ? `<br><span class="muted">Shift runs ${new Date(s.shiftStart).toLocaleString()} → ${new Date(s.shiftEnd).toLocaleString()}</span>`
      : '');
}

document.addEventListener('DOMContentLoaded', () => {
  $('#date').value = new Date().toISOString().slice(0, 10);
  loadPresets();
  loadDemo();
  $('#lookup').addEventListener('submit', lookup);
});
