# Vyapari – online multiplayer Indian business game

Server-authoritative board game (2–6 players) with Indian cities, railways, jail ("Tihar"), Chance and Khazana cards.

## Run
    npm install
    npm start            # http://localhost:3000  (set PORT to change)
    npm test             # engine unit tests + socket smoke test

Create a room, share the 4-letter code or invite link, host presses Start.
Refreshing the page re-seats you automatically (2 min grace in a running game).

## Layout
- `server/data.js`    board tiles, rules constants, card decks
- `server/engine.js`  pure game rules (roll, buy, rent, build, jail, bankruptcy)
- `server/index.js`   Express + Socket.IO rooms
- `public/`           vanilla JS client (no build step)

## Rules (researched from classic Monopoly / Indian "Business", x10 economy)
- 40 tiles: 22 cities in 8 colour groups, 4 stations, 2 utilities, 2 taxes, Chance & Khazana cards, Tihar jail.
- Start cash ₹15,000, salary ₹2,000. No Free-Parking jackpot (official rule, keeps games short).
- Declined or unaffordable properties go to **auction** (ascending bids, min step ₹100).
- Full colour group: bare-land rent x2; build evenly up to 4 shops + tower. Selling a building refunds half.
- **Mortgage** = half price, no rent while mortgaged, lifting costs +10%; sell buildings in the group first.
- **Trading**: cash + deeds, one offer at a time; no deeds from groups with buildings; mortgaged deeds cost the receiver 10%.
- Short on cash: buildings are sold and deeds mortgaged automatically before bankruptcy. Last player standing wins.
- 🤖 Bots (host adds them in the lobby) and a disconnected player's turn (after 20s) are auto-played.

## Roadmap
Manual debt-raising screen, bot-initiated trades, turn timers, accounts/leaderboards, Hindi UI, then wrap with Capacitor for an APK.
