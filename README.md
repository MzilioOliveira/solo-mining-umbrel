# Solo Mining Monitor for Umbrel

An umbrelOS community app store with a single app: a web dashboard for Bitaxe / AxeOS miners on your local network. It shows a fleet summary (hashrate, power, efficiency, running cost, best difficulty, solo block odds) and one card per miner, with charts and health alerts.

The server polls the miners all the time and keeps the last 10 minutes in memory, so the charts are already filled in when you open the page. Only the app talks to the miners; your browser talks only to the Umbrel.

## Install

1. On your Umbrel, open the App Store, then the `⋯` menu, Community App Stores, and paste `https://github.com/MzilioOliveira/solo-mining-umbrel`.
2. Install Solo Mining Monitor and open it (port 4847, behind the Umbrel login).
3. In Settings, add the name and IP of each miner.

Away from home, open it through Tailscale: `http://<your-umbrel-on-tailscale>:4847`. No router ports need to be opened. The "AxeOS" link on each card points to the miner's local IP, so away from home it only works if Tailscale also routes your local network (subnet router).

To keep it on your phone, open the page and use "Add to Home Screen".

## Structure

- `solo-mining-monitor/docker-compose.yml`, `umbrel-app.yml`: the Umbrel package. It uses the official Node image, with no build step and no npm dependencies.
- `solo-mining-monitor/hooks/app/`: the app code. It lives in `hooks/` because umbrelOS updates only copy `docker-compose.yml`, templates, `exports.sh` and `hooks/`.
- Settings are stored in `data/config/config.json`, inside the app data folder.

To ship a change, bump `version` in `umbrel-app.yml`.

## Security

- Everything except the icons and the web manifest is behind the Umbrel login.
- The container runs as a regular user, with a read-only filesystem, no capabilities and a memory limit.
- Other apps on the same Umbrel share its internal Docker network and can reach this one without a login, so only install apps you trust.

## Health rules

- Offline: the last request failed (the card keeps the last data, dimmed).
- Stale data: data older than 2 × refresh interval + timeout.
- Hot: `overheat_mode` is on, ASIC ≥ 70 °C or VRM ≥ 90 °C.
- Warning: ASIC ≥ 65 °C, VRM ≥ 80 °C, rejected shares ≥ 2%, or an ASIC domain stopped for over 1 minute.

## Development

Needs only Node 22.

```sh
node --test 'test/*.test.mjs'
HOST=127.0.0.1 CONFIG_PATH=/tmp/config.json PORT=4847 node solo-mining-monitor/hooks/app/server.mjs
```
