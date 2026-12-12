# Try it: Source heartbeat (Noetive)

Live page: https://noetive-signal-watch.snehshah74.workers.dev

Demo file: readings-demo.csv

## Steps

1. Open the page and upload `readings-demo.csv` (48 hours of readings from 6 sensors and 4 data feeds).
2. Expected: 3 problems found out of 10 sources: Sensor R-04 Dock 3 is silent (no readings for the last 8 hours), Sensor R-06 Truck 8 is stuck on one value, and Harvest Co orders is sending fewer readings than usual.
3. Click a problem to see which forecast it feeds (Ripeness forecast, Order forecast) and a ready message to the owner.
4. If the model key is set on the Worker, click the agent button for a ranked plan.

## Note

This one needs `GROQ_API_KEY` set on its Worker for the agent part.
