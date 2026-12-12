'use strict';
// Builds samples/sample-syncs.csv: a made-up log of data syncs from sensing pods and ERP / warehouse feeds for three invented partners.
// Everything is synthetic. Planted stories:
//   1. Cascade Freight, warehouse feed, Tacoma DC: healthy rate collapses from Dec 2 (the partner's system added a field)
//   2. Brightwater Foods, sensing pod, Plant 2: drops from Nov 30 (pod loses its network link)
//   3. Brightwater Foods, ERP feed, Plant 1: improves from Dec 1 (token renewal fixed)
//   4. Meridian Cold Chain, ERP feed, Spokane cold store: nothing arrives after Dec 5 (gone quiet)
//   Decoy: Cascade's Kent DC pod only started on Dec 7, so it looks bad but has too few syncs to trust.
const fs = require('fs'), path = require('path');
let seed = 20261208; const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const DAY = 864e5, HR = 36e5, END = Date.UTC(2026, 11, 8, 23, 59), START = Date.UTC(2026, 10, 11);
const POD = 'Sensing pod', ERP = 'ERP feed', WMS = 'Warehouse feed';
const SERIES = [ // partner, source, site, syncs per day, base healthy rate
  ['Brightwater Foods', POD, 'Plant 1', 12, 0.95], ['Brightwater Foods', POD, 'Plant 2', 12, 0.95],
  ['Brightwater Foods', ERP, 'Plant 1', 6, 0.7], ['Brightwater Foods', ERP, 'Plant 2', 6, 0.93],
  ['Cascade Freight', POD, 'Tacoma DC', 12, 0.96], ['Cascade Freight', WMS, 'Tacoma DC', 12, 0.94], ['Cascade Freight', WMS, 'Kent DC', 12, 0.94], ['Cascade Freight', POD, 'Kent DC', 0, 0.96],
  ['Meridian Cold Chain', POD, 'Yakima cold store', 12, 0.95], ['Meridian Cold Chain', ERP, 'Yakima cold store', 6, 0.93], ['Meridian Cold Chain', ERP, 'Spokane cold store', 6, 0.94], ['Meridian Cold Chain', POD, 'Spokane cold store', 12, 0.95],
];
const REASON = { failed: { [POD]: ['Pod lost network link', 'Clock drift on device', 'Sensor offline'], [ERP]: ['Auth token expired', 'Timeout from partner system'], [WMS]: ['Timeout from partner system', 'Auth token expired'] }, handoff: ['Slow upstream response', 'Batch delayed'] };
const OUT = { completed: ['Healthy', 'OK', 'Received'], handoff: ['Late', 'Delayed'], failed: ['Failed', 'Error', 'Dropped'], noanswer: ['Empty', 'Heartbeat only'] };
const ts = ms => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
const rows = [['sync_id', 'timestamp', 'partner', 'source', 'site', 'status', 'reason']]; let id = 700000;
for (let d = 0; d < 28; d++) {
  const day = START + d * DAY, dstr = new Date(day).toISOString().slice(0, 10);
  for (const [partner, source, site, perDay, base] of SERIES) {
    let n = perDay; if (partner === 'Cascade Freight' && source === POD && site === 'Kent DC') n = dstr >= '2026-12-07' ? 4 : 0; else n = Math.round(perDay * (0.9 + rnd() * 0.2));
    for (let i = 0; i < n; i++) {
      const ms = day + Math.floor((i + rnd()) * 24 / Math.max(n, 1) * HR); if (ms > END) continue;
      if (partner === 'Meridian Cold Chain' && source === ERP && site === 'Spokane cold store' && ms > Date.UTC(2026, 11, 5, 12)) continue;
      let p = base, reason = null, bad = 'failed';
      if (partner === 'Cascade Freight' && source === WMS && site === 'Tacoma DC' && dstr >= '2026-12-02') { p = 0.38; reason = 'Schema change: new field in pick events'; }
      if (partner === 'Brightwater Foods' && source === POD && site === 'Plant 2' && dstr >= '2026-11-30') { p = 0.5; reason = 'Pod lost network link'; }
      if (partner === 'Brightwater Foods' && source === ERP && site === 'Plant 1') { if (dstr >= '2026-12-01') p = 0.97; else reason = 'Auth token expired'; }
      if (partner === 'Cascade Freight' && source === POD && site === 'Kent DC') { p = 0.2; reason = 'Pod lost network link'; }
      let outcome, why = '';
      if (rnd() < 0.04) outcome = 'noanswer';
      else if (rnd() < p) outcome = 'completed';
      else { outcome = rnd() < 0.3 ? 'handoff' : 'failed'; why = outcome === 'handoff' ? pick(REASON.handoff) : pick(REASON.failed[source]); if (reason && rnd() < 0.75) { outcome = 'failed'; why = reason; } }
      rows.push(['S' + id++, ts(ms), partner, source, site, pick(OUT[outcome]), why]);
    }
  }
}
rows.push(['S' + id++, '', 'Cascade Freight', WMS, 'Tacoma DC', 'Healthy', '']);
rows.push(['S' + id++, 'yesterday', 'Cascade Freight', WMS, 'Tacoma DC', 'Failed', 'Timeout from partner system']);
const esc = v => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
fs.writeFileSync(path.join(__dirname, 'sample-syncs.csv'), rows.map(r => r.map(esc).join(',')).join('\n') + '\n');
console.log('wrote sample-syncs.csv with ' + (rows.length - 1) + ' syncs');
