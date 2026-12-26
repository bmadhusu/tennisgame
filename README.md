# Rally Club

A two-player browser tennis game, designed for a private match with a friend over Tailscale. Includes a practice opponent. An angled, low-resolution court, animated pixel players, stadium spectators, and a bitmap scoreboard give it an Amiga-era arcade feel. All artwork is original and drawn locally; no original game assets are used. Built with browser Canvas, JavaScript, Node.js, and WebSockets (`ws`); no accounts, database, external assets, or build step.

## Run locally

Install **Node.js 22 or newer**, then run from this repository:

```sh
npm ci
npm start
```

Open `http://localhost:3000` in a desktop browser. Click **Create a private room** and send the invite link to your friend, or choose **Play a practice match**. To try multiplayer on one computer, open the invite in a second browser tab. Each tab has its own seat.

- **WASD / arrow keys**: move. You always see yourself at the bottom.
- **Phone or tablet**: an on-screen joystick (left thumb) and **Swing** button (right thumb) appear when a match starts. Portrait and landscape both work; landscape gives a bigger court.
- **Space**: serve or swing. Hold left/right while swinging to aim.
- Get close to the ball and swing before its second bounce. Holding Space repeats swings, with a short cooldown.
- Points use 0/15/30/40, deuce, and advantage. First to **3 games** wins the match; the server alternates each game. Either player can start a rematch.

This is arcade tennis: one serve per point, no service-box faults, no end changes, and a generous racket reach. The ball has simulated height, gravity, a net, and ground bounces.

## Play remotely with Tailscale

Run the app on the computer that will host the game. Keep that computer awake with `npm start` running.

1. Install and sign into Tailscale on the host and your friend's computer. Give your friend access to the host through your tailnet or Tailscale machine sharing; applicable access rules must allow the connection.
2. Leave the game bound to its default `127.0.0.1:3000` and, **on your host computer**, run:

   ```sh
   tailscale serve --bg http://127.0.0.1:3000
   tailscale serve status
   ```

   Follow Tailscale's HTTPS enablement prompt if required. Use **Serve**, which is private to your tailnet; public Funnel is unnecessary.
3. Open the HTTPS address printed by Tailscale in your own browser. Create the room **from that address**, so the invite link also uses the address your friend can reach.
4. Send the invite to your friend. They open it and click **Join**. HTTPS automatically uses secure WebSockets (`wss://`) through the same endpoint.

A link containing `localhost` points at the recipient's own computer, so it will not work for a remote friend. Copy the invite from the Tailscale address instead. The Copy button falls back to showing the link if clipboard access isn't available.

Alternative: bind directly to the host's Tailscale IP, then use its address and port. On macOS/Linux:

```sh
HOST=100.x.y.z PORT=3000 npm start
```

Replace `100.x.y.z` with your host's actual Tailscale IPv4 address. Your firewall and tailnet policy must permit TCP port 3000. Defaulting to loopback plus Tailscale Serve avoids needing to listen on every network interface.

Tailscale connectivity from a separate remote machine has not been verified by the automated local tests.

## Development and checks

```sh
npm run dev           # restart the server when server-side files change
npm test              # game rules and real HTTP/WebSocket integration tests
npm run test:browser  # two independent Chromium browser sessions
```

Client files are served directly: refresh the page after editing them. There is no compilation step. Browser tests require a Chromium installation, defaulting to `/usr/bin/chromium`; set `CHROMIUM_PATH` to your browser executable if different. Playwright is installed by `npm ci`. Browser screenshots are written to ignored `test-results/`.

In the managed cloud workspace, if npm cannot write its default home cache, use `npm ci --cache /tmp/rally-npm-cache`.

## How it works

- `server.js`: HTTP assets, `/health`, same-origin `/ws`, six-character room codes, seat tokens, input validation, ping/pong, and room lifecycle.
- `game.js`: server-authoritative physics and tennis scoring. Clients send directional and swing inputs; they cannot set positions, ball state, or scores.
- `public/app.js`: keyboard controls, interpolated snapshots, lobby, invite links, connection recovery, and scoreboard.
- `public/touch.js`: on-screen joystick and swing button, using pointer events so both thumbs work at once.
- `public/view.js`: 640×400 pixel-art renderer, perspective projection, animated player sprites, net depth ordering, crowd, and bitmap HUD. Both players see themselves at the near baseline.
- `public/style.css`: responsive arcade-style interface with nearest-neighbor canvas scaling.
- Simulation runs at a fixed **60 Hz** with snapshots about **30 times per second**. Browser rendering uses `requestAnimationFrame`.
- If a player disconnects, play pauses. Reopening/reloading the same tab can reclaim its seat for **60 seconds** using a token held in session storage. After that the room expires. New tabs cannot reclaim another tab's seat.
- Matches live in memory. Restarting the server removes rooms and scores. Rooms expire after four hours. The instance allows up to 100 rooms and 200 WebSocket connections.

It does not include gamepad controls, sound, spectator mode, persistent matches, or latency compensation beyond snapshot interpolation. Test with your friend's actual connection before tuning ball speed and swing timing.
