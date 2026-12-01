# 🪙 Vyapari

An online multiplayer Indian business board game (a Monopoly-style game with Indian cities). 2–6 players, real-time rooms, auctions, trading, mortgages and bots. Plays in any browser, no install needed.

**Play now: https://vyapari-9jyx.onrender.com** (free host, so the first load after idle can take ~30 s to wake up)

## Features
- **40-tile board**: 22 Indian cities in 8 colour groups, 4 railway stations, 2 utilities, taxes, jail ("Tihar"), Chance and Khazana cards
- **Online rooms**: create a room, share a 4-letter code or invite link, play with friends
- **Auctions**: declined or unaffordable properties go to auction
- **Trading**: offer cash and places to other players
- **Mortgages and buildings**: build shops and towers on full colour groups, mortgage places for cash
- **Bots**: the host can fill empty seats with computer players, and a disconnected player's turn is auto-played
- **Reconnect**: refresh the page and you keep your seat
- **Timers**: 45 s per turn, 20 s per auction bid, 30 s to answer a trade. A stuck player is auto-played (safe moves only, never spends money) and removed after 3 timeouts in a row. Idle rooms close after 30 min
- **Connection meter**: signal bars next to every player show their ping, or that they are offline
- **Game feel**: 3D rolling dice, hopping pawns, coin bursts and floating cash, confetti, big callouts (DOUBLES, MONOPOLY, SOLD, TOWER BUILT), count-up balances, haptics on phones, synthesized sound effects
- **Looks**: wood-framed felt board, vector illustrations of Indian landmarks (Gateway of India, India Gate, Charminar, Hawa Mahal...), title-deed cards, responsive for phone, tablet and desktop
- Chat, rematch button, reduced-motion support

## Run locally
Requires Node.js 20+.

    npm install
    npm start          # http://localhost:3000 (moves to the next free port if busy)
    npm test           # rules engine tests + socket smoke test

Open the printed address, enter a name, **Create room**, then send the invite link to friends on the same network (use your machine's LAN IP), or use a tunnel such as `cloudflared tunnel --url http://localhost:3000`.

## Deploy (free, Render)
1. Fork or push this repo to GitHub.
2. On [render.com](https://render.com): **New → Blueprint**, select the repo, **Apply**. `render.yaml` configures everything.
3. Share the `onrender.com` link. Free instances sleep after ~15 min idle, and rooms live in memory, so a restart ends games in progress.

## Rules summary (x10 Monopoly economy)
- Start cash ₹15,000, salary ₹2,000 for passing Start. No Free Parking jackpot.
- Unowned property you decline (or cannot afford) is auctioned, ascending bids, minimum step ₹100.
- Own a whole colour group: bare-land rent doubles and you can build evenly, up to 4 shops then a tower. Selling a building refunds half.
- Mortgage a place for half its price. No rent is collected while mortgaged, lifting it costs +10%. Sell buildings in a group before mortgaging it.
- Trades: cash and places only, one offer at a time, not for groups with buildings. Receiving a mortgaged place costs 10% interest.
- Three doubles in a row or "Go to Jail": leave by paying ₹500, rolling a double, or after 3 turns.
- Short on cash: buildings are sold and places mortgaged automatically; if that is not enough you are bankrupt. Last player standing wins.

## Project layout
- `server/data.js`: board tiles, constants, card decks
- `server/engine.js`: pure, server-authoritative rules engine
- `server/bot.js`: bot / auto-play logic
- `server/index.js`: Express + Socket.IO rooms
- `public/`: vanilla JS client (no build step)

## Roadmap
Manual debt-raising screen, bot-initiated trades, turn timers, accounts and leaderboards, Hindi UI, Android APK via Capacitor.

## Disclaimer
Independent fan-made game inspired by classic property-trading board games. It uses its own names and artwork and is not affiliated with Hasbro or the Monopoly brand.
