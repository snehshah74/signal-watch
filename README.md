# Source heartbeat

Shows which sensor pods and partner feeds have gone silent, stuck on one value, thin or patchy, drawn as a 48-hour heartbeat strip per source, and which forecast each one feeds. Open a source for a plain description, the next step, and a message you can copy to the partner. An optional AI agent reads each source with tools and orders the fixes.

The sample (14 sources, four planted problems) is invented from a fixed seed. Paste your own readings: source, timestamp, and optionally value, kind (pod or feed) and feeds. The latest reading sets "now".

Rules: silent after 3 reporting intervals (at least 45 minutes); stuck means 12 identical readings on a pod; thin means half the usual readings over the last 6 hours; patchy means two or more gaps over 3 intervals in 48 hours. The agent can only name flagged sources, choose actions from a fixed list, and can never put a lesser issue ahead of a more serious one.

```
npm test   # 15 engine tests, 14 agent/server tests
npm start
```
Page: GitHub Pages (`main`, `/docs`). Backend: Cloudflare Worker or Render; set `GROQ_API_KEY` and `ACCESS_CODE` only in the host's secret settings, then open the page once with `?api=https://your-backend`.

Not proven: real model runs, real pod or feed data, real deploys.
