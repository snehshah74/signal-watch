'use strict';
// The agent reads which sources look unhealthy and chooses the order and the next step for each. It can only name sources the rules
// flagged, and only actions from the fixed list for that source and issue. Sources with a more serious issue always come first.
const { makeClient } = require('./llm'); const D = require('./domain');
const TOOLS = [
  { name: 'list_sources', description: 'Every source with its kind (pod or feed), what it feeds, and its health issue if any.', input_schema: { type: 'object', properties: {} } },
  { name: 'get_source', description: 'Detail for one source: reporting interval, minutes since last reading, readings in the last 6 hours, gaps, and the actions available.', input_schema: { type: 'object', properties: { source: { type: 'string' } }, required: ['source'] } },
  { name: 'get_feed_impact', description: 'For each downstream use (forecast), how many of its sources have a problem.', input_schema: { type: 'object', properties: {} } },
  { name: 'submit_triage', description: 'Submit once. "items" is an ordered list of {source, action}. "action" must be one of the actions get_source gave for that source. "summary" is one plain sentence. If a question was asked, put the answer in "answer".', input_schema: { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: { source: { type: 'string' }, action: { type: 'string' } } } }, summary: { type: 'string' }, answer: { type: 'string' } }, required: ['items', 'summary'] } },
];
const SYSTEM = `You help an operations lead at a produce supply chain company decide which data sources to chase first. Sensor pods and partner feeds report on a schedule; some have gone silent, stuck on one value, thin or patchy.

Rules:
- Read the sources and their detail with the tools before you decide.
- Only name sources the tools show as unhealthy. Choose each action only from the list get_source returns.
- A silent source outranks a stuck one, which outranks a thin one, which outranks gaps. Within the same issue, put first the source feeding the forecast with the most problems.
- Plain language, no exclamation marks. Finish by calling submit_triage once.`;
const find = (ctx, name) => ctx.rules.sources.find(s => s.name === name);
function runTool(name, input, ctx) {
  const R = ctx.rules;
  if (name === 'list_sources') return { now_note: 'Times are measured back from the latest reading.', sources: R.sources.map(s => ({ source: s.name, kind: s.kind, feeds: s.feeds, issue: s.issue === 'ok' ? 'none' : s.label })) };
  if (name === 'get_source') { const s = find(ctx, String(input.source)); return s ? { source: s.name, kind: s.kind, feeds: s.feeds, issue: s.label, what_we_see: D.describe(s), reports_every_minutes: s.interval, minutes_since_last_reading: s.lastAgo, readings_last_6h: s.recent, expected_last_6h: s.expectedRecent, gaps_48h: s.gaps, actions: D.actionsFor(s) } : { error: 'No such source.' }; }
  if (name === 'get_feed_impact') return { feeds: R.feeds.map(f => ({ feeds: f.name, sources: f.total, with_problems: f.bad })) };
  return { error: 'Unknown tool.' };
}
const describe = (n, i, o) => n === 'list_sources' ? 'Listed ' + (o.sources || []).length + ' sources' : n === 'get_source' ? 'Looked at ' + (i.source || '?') : n === 'get_feed_impact' ? 'Checked what each forecast depends on' : n;
function assemble(ctx, picks, source, summary, answer) {
  const R = ctx.rules, fb = {}; R.feeds.forEach(f => fb[f.name] = f.bad);
  const items = picks.map(p => { const s = find(ctx, p.source), acts = D.actionsFor(s); return { source: s.name, kind: s.kind, feeds: s.feeds, issue: s.issue, label: s.label, what: D.describe(s), action: acts.includes(p.action) ? p.action : acts[0], alsoBad: Math.max((fb[s.feeds] || 1) - 1, 0) }; });
  return { source, items, summary, answer };
}
function build(ctx, sub, source) {
  sub = sub || {}; const rank = {}, act = {}; (Array.isArray(sub.items) ? sub.items : []).forEach((x, i) => { const s = find(ctx, String(x.source)); if (s && s.issue !== 'ok' && rank[s.name] == null) { rank[s.name] = i; act[s.name] = x.action; } });
  const probs = ctx.rules.problems.slice().sort((a, b) => D.ISSUES[b.issue].rank - D.ISSUES[a.issue].rank || (rank[a.name] == null ? 999 : rank[a.name]) - (rank[b.name] == null ? 999 : rank[b.name]));
  return assemble(ctx, probs.map(s => ({ source: s.name, action: act[s.name] })), source, String(sub.summary || '').slice(0, 300), String(sub.answer || '').slice(0, 500));
}
function basePlan(ctx) { return assemble(ctx, ctx.rules.problems.map(s => ({ source: s.name })), 'rules', '', ''); }
async function runAgent(o) {
  const ctx = o.ctx, client = o.client || makeClient(o.llm, { fetchImpl: o.fetchImpl, sleep: o.sleep }), maxTurns = o.maxTurns || 9;
  client.start(SYSTEM, TOOLS, ctx.rules.sources.length + ' sources are being watched; ' + ctx.rules.problems.length + ' look unhealthy.\n\n' + (o.question ? 'Question from the operations lead: ' + String(o.question).slice(0, 400) + '\n\n' : '') + 'Read the sources with the tools, then submit your triage.');
  const trace = [], usage = { input: 0, output: 0 }; let sub = null;
  for (let t = 0; t < maxTurns && !sub; t++) {
    const x = await client.step(); usage.input += x.usage.input; usage.output += x.usage.output;
    if (!x.calls.length) { client.nudge('Call submit_triage now.'); continue; }
    const results = [];
    for (const c of x.calls) {
      if (c.name === 'submit_triage') { sub = c.input || {}; trace.push({ tool: 'submit_triage', note: 'Triage submitted' }); results.push({ id: c.id, content: 'Received.' }); continue; }
      const out = runTool(c.name, c.input || {}, ctx); trace.push({ tool: c.name, input: c.input || {}, note: describe(c.name, c.input || {}, out) }); results.push({ id: c.id, content: JSON.stringify(out).slice(0, 4500) });
    }
    client.addResults(results);
  }
  if (!sub) { const b = basePlan(ctx); b.note = 'The agent did not finish, so this is the rule-based triage.'; return { plan: b, trace, usage }; }
  return { plan: build(ctx, sub, 'agent'), trace, usage, model: client.label };
}
module.exports = { TOOLS, SYSTEM, runTool, basePlan, build, runAgent };
