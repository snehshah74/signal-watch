'use strict';
module.exports = {
  sample: 'sample-syncs.csv', rows: 3011, skipped: 2, asOf: '2026-12-08', idRe: /^S\d+$/,
  issues: [
    { customer: 'Cascade Freight', workflow: 'Warehouse feed', payer: 'Tacoma DC', reason: /Schema change/, suggestion: /mapping/i },
    { customer: 'Brightwater Foods', workflow: 'Sensing pod', payer: 'Plant 2', reason: /Pod lost network link/, suggestion: /power and a network link/i },
  ],
  win: { customer: 'Brightwater Foods', payer: 'Plant 1' },
  decoy: { customer: 'Cascade Freight', workflow: 'Sensing pod', payer: 'Kent DC' },
  extras: [/Spokane cold store: ERP feed has gone quiet/],
  words: { Healthy: 'completed', Late: 'handoff', Failed: 'failed', Empty: 'noanswer', Dropped: 'failed', Banana: 'other' },
  mini: { head: 'sync_id,timestamp,partner,source,site,status,reason', row: (d, c, w, p, word, reason) => ['S1', d, c, w, p, word, reason].join(','), ok: 'Healthy', bad: 'Failed', wait: 'Empty' },
  note: { customer: 'Cascade Freight', has: [/Warehouse feed/, /Schema change/, /healthy rate dropped/], hasNot: [/Brightwater|Meridian/] },
  headline: /healthy rate fell/, fakeHeadline: 'Two sources slipped. Start with the Tacoma DC warehouse feed.', fakeAnswer: 'No. Only the Tacoma DC warehouse feed is affected by the schema change.',
};
