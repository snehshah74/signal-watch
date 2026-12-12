'use strict';
// Everything specific to this tool lives here: the words, the outcome rules, the playbook and the extra checks.
const { make } = require('./engine'); const { make: makeAgent } = require('./agentkit');
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const cfg = {
  id: 'signal-watch', product: 'Signal watch',
  unit: ['sync', 'syncs'], cap,
  dim: { customer: ['design partner', 'design partners'], workflow: ['source', 'sources'], sub: ['site', 'sites'] },
  all: { customer: 'All partners', workflow: 'All sources' },
  syn: {
    call_id: 'syncid eventid batchid messageid id',
    ts: 'timestamp datetime date time receivedat ingestedat createdat eventtime',
    customer: 'partner designpartner customer account company client tenant organization',
    workflow: 'source feed connector integration system stream',
    payer: 'site facility location plant warehouse dc building',
    outcome: 'status result outcome health state',
    reason: 'reason error errormessage errorcode cause detail',
  },
  need: { ts: 'a timestamp column', outcome: 'a status column (healthy, late, failed, empty)' },
  outcomes: [
    ['noanswer', /empty|no[\s_-]?data|heartbeat|idle|nothing/],
    ['handoff', /late|delay|degrad|stale|\blag|partial|slow/],
    ['failed', /fail|error|drop|reject|time[\s_-]?out|invalid|corrupt|offline|denied/],
    ['completed', /\bok\b|healthy|success|complete|fresh|good|received|ingested/],
  ],
  labels: { completed: 'Healthy', handoff: 'Late', failed: 'Failed or dropped', noanswer: 'Empty', other: 'Other' },
  rate: { name: 'healthy rate', verb: 'healthy', badVerb: 'arrived late or failed' },
  minReached: 25,
  playbook: [
    [/schema|field|format|column|parse|payload|mapping/, 'Compare the new payload with the mapping the integration expects, update the mapping, and add a schema check that alerts before ingestion starts failing.'],
    [/token|auth|credential|expired|permission|forbidden/, 'Refresh the credentials, and set up automatic renewal or a reminder well before they expire.'],
    [/pod|sensor|link|network|wifi|power|connect|radio/, 'Ask the site contact to confirm the pod has power and a network link. If it keeps dropping, plan a replacement or a site visit.'],
    [/clock|drift|ntp|time sync/, 'Fix time sync on the device, then re-stamp the affected readings.'],
    [/slow|delay|batch|upstream|backlog/, 'Check how long the upstream system takes to send data, and whether the sync window needs to be wider.'],
    [/timeout|unreachable|dns|vpn|firewall|hostname/, 'Ask the partner\'s IT whether anything changed on their side (VPN, firewall, hostname), and test the connection.'],
  ],
  playbookDefault: 'Pull the failed syncs for this site, group them by error, and write down the pattern before changing the integration.',
  owner: r => { const s = String(r || '').toLowerCase(); if (/pod|sensor|link|network|wifi|power|radio/.test(s)) return 'Field deployment, with the site contact'; if (/token|auth|credential|expired|timeout|vpn|firewall/.test(s)) return 'Integrations engineering, with the partner\'s IT'; return 'Integrations engineering'; },
  noteTitle: 'data health summary', noteSubject: c => 'Weekly data health for ' + c,
  system: `You help the deployment team at a company that connects factory, warehouse and logistics operations to an AI system, using its own sensing pods plus feeds from the customer's ERP and warehouse systems. A product manager has loaded a log of data syncs (one row per sync, with a status of healthy, late, failed or empty) for several design partners. Work out which sources at which sites got worse this week, why, which sources have gone silent, and what to do first.

Rules:
- Use the tools to check facts before you state them. Never invent partners, sources, sites, sync ids, rates or counts.
- Say what changed (before and after healthy rates, syncs affected) and the most likely cause from the error reasons. If the data does not show a cause, say so. Do not guess at causes the reasons do not support.
- Rank actions by syncs lost, biggest first. Name an owner: integrations engineering, field deployment, or the partner's IT.
- Tickets and partner notes are generated from the data, so do not write them.
- Plain language, no jargon, no exclamation marks.
- Finish by calling submit_plan once. If the user asked a question, put the direct answer in "answer".`,
  // Sources that normally sync every day and have sent nothing for two days or more.
  extras: (R, h) => {
    const m = new Map();
    R.calls.forEach(c => { const k = c.customer + '\u0001' + c.workflow + '\u0001' + c.payer; const o = m.get(k) || { customer: c.customer, source: c.workflow, site: c.payer, n: 0, first: c.day, last: c.day, lastMs: c.ms }; o.n++; if (c.day < o.first) o.first = c.day; if (c.day > o.last) { o.last = c.day; o.lastMs = c.ms; } m.set(k, o); });
    return [...m.values()].filter(o => { const span = (o.last - o.first) / h.DAY + 1; return (R.asOfMs - o.last) / h.DAY >= 2 && o.n >= 20 && o.n / span >= 3; }).sort((a, b) => a.last - b.last).slice(0, 6).map(o => {
      const days = Math.round((R.asOfMs - o.last) / h.DAY), per = Math.round(o.n / ((o.last - o.first) / h.DAY + 1));
      return { customer: o.customer, workflow: o.source, big: days + ' days', head: (o.site ? o.site + ': ' : '') + o.source + ' has gone quiet', where: o.customer, sub: 'It normally sends about ' + per + ' syncs a day. The last one arrived on ' + h.dayStr(o.last) + '.', next: 'Check whether the connection or credentials changed, and ask the partner whether the system was moved or switched off.' };
    });
  },
  ui: {
    tag: 'A weekly view of data health across design partner sites',
    h1: 'Which data sources went wrong at which sites, and why',
    lede: 'Upload a log of data syncs from your sensing pods and your partners\' ERP and warehouse feeds. You get the sources and sites where the healthy rate fell, the error that grew, any source that has gone quiet, a ticket for engineering and a note for each partner.',
    sampleBtn: 'Try the sample: 3,000 syncs, 3 partners',
    demoCap: 'Every square is one sync. This is invented data for one partner\'s warehouse feed at one site over 28 days. When the partner\'s system started sending a changed field, the red squares appeared.',
    needs: [['timestamp', 'Required. 2026-12-08 14:30 or 12/08/2026. The time of day helps the tool see when a source went quiet.'], ['status', 'Required. Healthy, late, failed, empty and similar words are understood.'], ['partner', 'The design partner the data belongs to.'], ['source', 'Sensing pod, ERP feed, warehouse feed.'], ['site', 'The plant, warehouse or cold store. Needed to find a problem tied to one site.'], ['reason', 'The error or cause. Needed to say why.']],
    demoFlag: 'Partner sends a changed field',
    tapeTitle: 'The sync tape', tapeSub: 'Each square is one data sync. Pick a finding or any partner and source to see what happened day by day. The shaded days are this week.',
    gridTitle: 'Every partner and source', qExample: 'Optional question, for example: is the warehouse feed problem only at one site?',
    c_paper: '#F4F6F8', c_ink: '#0E1A24', c_done: '#2A6FA8', c_hand: '#D9A21E', c_fail: '#C2410C', c_failbg: '#FCEEE6', c_goodbg: '#E3EDF6',
    colors: { completed: '#2A6FA8', handoff: '#D9A21E', failed: '#C2410C', noanswer: '#D3D8DB', other: '#B7BFC4' }, band: '#E3EDF6',
    legend: { completed: 'Healthy', handoff: 'Late', failed: 'Failed or dropped', noanswer: 'Empty' },
    verb: 'healthy', verbcap: 'Healthy', bad: 'late or failed', u1: 'sync', u2: 'syncs', u2cap: 'Syncs',
    t1: 'Syncs this week', t2: 'Healthy', t3: 'Late', custCap: 'Partner', wfCap: 'Source', subCap: 'Site',
    whyHead: 'Why syncs failed or arrived late',
    method: 'The healthy rate is healthy syncs divided by syncs that carried data. Empty syncs are left out. A segment is flagged only when both periods have at least 25 syncs, the drop is 10 points or more, and it is statistically clear. A source is called quiet when it normally syncs at least three times a day and has sent nothing for two days or more.',
    extrasTitle: 'Sources that have gone quiet', extrasSub: 'Sources that normally sync every day and have sent nothing for two days or more.',
    file: 'signal-watch', sample: 'sample-syncs.csv',
  },
};
const E = make(cfg); const A = makeAgent(cfg, E);
module.exports = { cfg, E, A };
