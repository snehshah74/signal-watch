'use strict';
// Source heartbeat: sensor pods and partner feeds send readings on a schedule. This finds the ones that went silent, stuck, thin or patchy.
// Times are minutes. "Now" is the latest reading in the data. The sample is invented from a fixed seed. Browser and server.
const WINDOW = 48 * 60;
const ISSUES = { silent: { rank: 4, label: 'Silent' }, stuck: { rank: 3, label: 'Stuck reading' }, thin: { rank: 2, label: 'Fewer readings than usual' }, patchy: { rank: 1, label: 'Gaps' }, ok: { rank: 0, label: 'Healthy' } };
const ACTIONS = {
  silent: { pod: ['Check power and network at the pod', 'Send someone to the site'], feed: ['Ask the partner whether the feed is running', 'Check the connection and credentials for the feed'] },
  stuck: { pod: ['Check the sensor for a fault', 'Swap the sensor and compare readings'], feed: ['Ask the partner whether values are being refreshed'] },
  thin: { pod: ['Check signal strength at the pod'], feed: ['Compare with the partner\'s own record count', 'Ask the partner about changes on their side'] },
  patchy: { pod: ['Check signal strength at the pod'], feed: ['Ask the partner to resend the missing hours'] },
};
const FEEDS = { 'Ripeness forecast': 'Ripeness forecast', 'Order forecast': 'Order forecast', 'Stock position': 'Stock position' };
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const SRC = [['Pod P-01 Cold room 1', 'pod', 15, 'Ripeness forecast'], ['Pod P-02 Cold room 2', 'pod', 15, 'Ripeness forecast'], ['Pod P-03 Ripening bay', 'pod', 15, 'Ripeness forecast'], ['Pod P-04 Dock 2', 'pod', 15, 'Ripeness forecast'], ['Pod P-05 Truck 11', 'pod', 15, 'Ripeness forecast'], ['Pod P-06 Truck 14', 'pod', 15, 'Ripeness forecast'], ['Pod P-07 Store back room', 'pod', 15, 'Ripeness forecast'],
  ['Fresh Co orders', 'feed', 60, 'Order forecast'], ['Greenway orders', 'feed', 60, 'Order forecast'], ['Valley Farms orders', 'feed', 60, 'Order forecast'], ['Metro Grocers sales', 'feed', 60, 'Order forecast'],
  ['Dock A scans', 'feed', 30, 'Stock position'], ['Dock B scans', 'feed', 30, 'Stock position'], ['Cold store counts', 'feed', 30, 'Stock position']];
function makeSample(seed) {
  const R = rng(seed || 20261211), ev = [], NOW = 48 * 60;
  SRC.forEach(([name, kind, iv, feeds]) => { let base = kind === 'pod' ? 4 + R() * 3 : 40 + R() * 200;
    for (let t = 0; t <= NOW; t += iv) { let tt = t + Math.round((R() - .5) * 2), skip = false, v = base + Math.sin(t / 180) * (kind === 'pod' ? 0.8 : base * .15) + (R() - .5) * (kind === 'pod' ? .4 : base * .06);
      if (name === 'Pod P-04 Dock 2' && t > NOW - 9 * 60) skip = true;
      if (name === 'Pod P-06 Truck 14' && t > NOW - 5 * 60) v = 6.4;
      if (name === 'Fresh Co orders' && t > NOW - 6 * 60 && (t / 60) % 3 !== 0) skip = true;
      if (name === 'Dock B scans' && ((t > 14 * 60 && t < 18 * 60) || (t > 30 * 60 && t < 33 * 60) || (t > 38 * 60 && t < 41 * 60))) skip = true;
      if (name === 'Pod P-02 Cold room 2' && R() < .02) skip = true;
      if (!skip) ev.push({ src: name, kind, t: Math.max(0, Math.min(NOW, tt)), v: Math.round(v * 100) / 100, feeds }); } });
  return ev;
}
const median = a => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };
function analyze(events, now) {
  if (now == null) now = events.reduce((m, e) => Math.max(m, e.t), 0);
  const by = {}; events.forEach(e => { (by[e.src] = by[e.src] || { name: e.src, kind: e.kind, feeds: e.feeds || '', ev: [] }).ev.push(e); });
  const out = Object.values(by).map(s => {
    const ev = s.ev.filter(e => e.t >= now - WINDOW && e.t <= now).sort((a, b) => a.t - b.t), all = s.ev.slice().sort((a, b) => a.t - b.t);
    const gaps = []; for (let i = 1; i < all.length; i++) gaps.push(all[i].t - all[i - 1].t); const iv = Math.max(1, median(gaps) || 60);
    const last = all.length ? all[all.length - 1].t : -Infinity, silentFor = now - last, issues = [];
    if (silentFor >= Math.max(3 * iv, 45)) issues.push('silent');
    const lastVals = ev.slice(-12).map(e => e.v); if (s.kind === 'pod' && lastVals.length >= 12 && lastVals.every(v => v === lastVals[0]) && !issues.includes('silent')) issues.push('stuck');
    const prior = ev.filter(e => e.t < now - 6 * 60), recent = ev.filter(e => e.t >= now - 6 * 60), expPrior = (now - 6 * 60 - Math.max(now - WINDOW, 0)) / iv; if (!issues.includes('silent') && expPrior > 20 && recent.length <= 0.5 * (prior.length / expPrior) * (6 * 60 / iv)) issues.push('thin');
    let nGaps = 0, gapMin = 0; const pts = [Math.max(now - WINDOW, all.length ? all[0].t : 0)].concat(ev.map(e => e.t)).concat([now]); for (let i = 1; i < pts.length; i++) { const g = pts[i] - pts[i - 1]; if (g > 3 * iv && !(i === pts.length - 1 && issues.includes('silent'))) { nGaps++; gapMin += g; } }
    if (nGaps >= 2 && !issues.includes('silent') && !issues.includes('thin')) issues.push('patchy');
    const issue = issues.sort((a, b) => ISSUES[b].rank - ISSUES[a].rank)[0] || 'ok';
    const bins = []; for (let h = 0; h < 48; h++) { const a = now - WINDOW + h * 60, lo = Math.max(a - 60, now - WINDOW), hi = Math.min(a + 120, now + 1), c = ev.filter(e => e.t >= lo && e.t < hi).length, expected = Math.max((hi - lo) / iv, 1) * (iv >= 30 ? 1 : 1); bins.push({ h, count: c, ratio: Math.min(c / expected, 1.2) }); }
    return { name: s.name, kind: s.kind, feeds: s.feeds, interval: Math.round(iv), readings: ev.length, lastAgo: Math.round(silentFor), issue, issues, label: ISSUES[issue].label, gaps: nGaps, gapMin: Math.round(gapMin), bins, values: ev.slice(-96).map(e => e.v), stuckValue: issue === 'stuck' ? lastVals[0] : null, recent: recent.length, expectedRecent: Math.round(6 * 60 / iv) };
  });
  out.sort((a, b) => ISSUES[b.issue].rank - ISSUES[a.issue].rank || b.lastAgo - a.lastAgo || a.name.localeCompare(b.name));
  const feedStats = {}; out.forEach(s => { if (!s.feeds) return; const f = feedStats[s.feeds] = feedStats[s.feeds] || { name: s.feeds, total: 0, bad: 0 }; f.total++; if (s.issue !== 'ok') f.bad++; });
  return { now, sources: out, problems: out.filter(s => s.issue !== 'ok'), feeds: Object.values(feedStats), healthy: out.filter(s => s.issue === 'ok').length };
}
function actionsFor(s) { return ((ACTIONS[s.issue] || {})[s.kind]) || []; }
function describe(s) {
  const ago = m => m >= 120 ? Math.round(m / 60) + ' hours' : m + ' minutes';
  if (s.issue === 'silent') return 'No reading for ' + ago(s.lastAgo) + '. It normally reports every ' + s.interval + ' minutes.';
  if (s.issue === 'stuck') return 'The last 12 readings are all ' + s.stuckValue + '. A working sensor moves.';
  if (s.issue === 'thin') return 'Only ' + s.recent + ' readings in the last 6 hours. About ' + s.expectedRecent + ' are expected.';
  if (s.issue === 'patchy') return s.gaps + ' gaps in the last 48 hours, ' + (s.gapMin >= 120 ? Math.round(s.gapMin / 60) + ' hours' : s.gapMin + ' minutes') + ' without readings in total.';
  return 'Reporting every ' + s.interval + ' minutes as usual.';
}
function message(s, action) {
  const ago = m => m >= 120 ? Math.round(m / 60) + ' hours' : m + ' minutes';
  if (s.kind === 'feed') return 'Hi, a quick check on the "' + s.name + '" feed. ' + (s.issue === 'silent' ? 'We have not received anything for ' + ago(s.lastAgo) + '.' : s.issue === 'stuck' ? 'The values have not changed in the last 12 readings.' : s.issue === 'thin' ? 'We received ' + s.recent + ' records in the last 6 hours and expected about ' + s.expectedRecent + '.' : 'We are missing readings for ' + s.gaps + ' gaps over the last 48 hours.') + ' Could you tell us whether anything changed on your side' + (/resend/i.test(action || '') ? ' and resend the missing records' : '') + '? Thanks.';
  return 'Check on ' + s.name + ': ' + describe(s) + ' ' + (action || actionsFor(s)[0] || '') + '.';
}
function parseEvents(csv) {
  const lines = String(csv || '').split(/\r?\n/).filter(l => l.trim()); if (lines.length < 2) return { error: 'The file needs a header row and at least one reading.' };
  const d = [',', '\t', ';', '|'].sort((a, b) => lines[0].split(b).length - lines[0].split(a).length)[0], norm = s => s.toLowerCase().replace(/[^a-z]/g, '');
  const head = lines[0].split(d).map(norm), col = ns => head.findIndex(h => ns.includes(h));
  const c = { src: col(['source', 'sensor', 'feed', 'pod', 'device', 'name']), t: col(['timestamp', 'time', 'date', 'receivedat', 'at']), v: col(['value', 'reading', 'count', 'temperature', 'temp']), kind: col(['kind', 'type', 'class']), feeds: col(['feeds', 'feeding', 'dependency']) };
  if (c.src < 0 || c.t < 0) return { error: 'Needs a source column and a timestamp column. Found: ' + lines[0] + '.' };
  const rows = []; let skipped = 0; lines.slice(1).forEach(l => { const p = l.split(d).map(s => s.trim().replace(/^"|"$/g, '')), ms = /^\d+(\.\d+)?$/.test(p[c.t]) ? NaN : Date.parse(p[c.t]), mins = isNaN(ms) ? NaN : ms / 60000; if (!p[c.src] || isNaN(mins)) { skipped++; return; } const kv = c.kind >= 0 ? p[c.kind].toLowerCase() : '', v = c.v >= 0 ? parseFloat(p[c.v]) : 0; rows.push({ src: p[c.src], kind: /pod|sensor|device/.test(kv) || (!kv && /pod|sensor/i.test(p[c.src])) ? 'pod' : 'feed', t: mins, v: isNaN(v) ? 0 : v, feeds: c.feeds >= 0 ? p[c.feeds] : '' }); });
  if (!rows.length) return { error: 'No readings could be read. Timestamps should look like 2026-12-11 08:30.' };
  const min = rows.reduce((m, r) => Math.min(m, r.t), Infinity); rows.forEach(r => { r.t = Math.round(r.t - min); });
  const names = new Set(rows.map(r => r.src)); if (names.size > 60) return { error: 'More than 60 sources.' };
  return { events: rows, skipped, sources: names.size };
}
module.exports = { message, ISSUES, ACTIONS, WINDOW, makeSample, analyze, actionsFor, describe, parseEvents,
  prepare(body) { const rows = body && body.events; if (!Array.isArray(rows) || !rows.length) return { error: 'Send readings as a list: [source, kind, minutes, value, feeds].' }; if (rows.length > 8000) return { error: 'The agent takes up to 8,000 readings.' };
    const ev = []; for (const r of rows) { if (!Array.isArray(r) || r.length < 3 || !(+r[2] >= 0)) return { error: 'Each reading needs a source, kind and time in minutes.' }; ev.push({ src: String(r[0]), kind: r[1] === 'pod' ? 'pod' : 'feed', t: +r[2], v: +r[3] || 0, feeds: String(r[4] || '') }); }
    return { ctx: { events: ev, rules: analyze(ev) } }; } };
