'use strict';
// Scripted stand-in for an OpenAI-compatible model API. For browser tests only. Not a real model.
const http = require('http');
const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
http.createServer((req, res) => { let body = ''; req.on('data', c => body += c); req.on('end', () => {
  const m = JSON.parse(body), q = /Question from/.test(m.messages[1].content), nt = m.messages.filter(x => x.role === 'assistant').length;
  const steps = [[call('t1', 'list_sources', {}), call('t1b', 'get_feed_impact', {})], [call('t2', 'get_source', { source: 'Dock B scans' })],
    [call('t3', 'submit_triage', { items: [{ source: 'Dock B scans', action: 'Send a courier' }, { source: 'Pod P-01 Cold room 1', action: 'Replace it' }, { source: 'Pod P-06 Truck 14', action: 'Swap the sensor and compare readings' }], summary: 'Dock B first, then the stuck pod.', answer: q ? 'Start with the silent pod.' : '' })]];
  res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: null, tool_calls: steps[Math.min(nt, 2)] } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
}); }).listen(+process.env.FAKE_PORT || 5702);
