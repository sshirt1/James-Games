# James Games 🎮

**Play it:** https://sshirt1.github.io/james-games/

A collection of small touch games for kids, made for iPad (Safari) and working in any modern browser. The site is plain HTML and JavaScript with no build step, served by GitHub Pages from the `main` branch.

- **Home page:** `index.html` shows a big tile for every game, split into three sections: 🃏 Card Games, 🎲 Board Games and 🧸 Kids Games (in that order).
- **Each game lives in its own folder.**

| Game | Section | Folder | What it is |
|---|---|---|---|
| 🐉 Chinese Patience | Card | [`chinese-patience/`](chinese-patience/) | A race-to-empty patience game for 2–4 with one deck, played by the rules on [pagat.com](https://www.pagat.com/patience/chinese.html): build the shared Ace piles and rows, and load your cards onto the other players' piles. Play against 1–3 computer players (Easy, Medium or Hard), or online with 2–4 people using a room code (with 🎤 mic and 📷 camera). Rule choices from Pagat's variations: same number on piles, which cards must go on an Ace pile, deck card always showing, and keep going when a card fits your own pile. Kid help: spots that fit glow, a 💡 hint, a warning before ending your turn by mistake, and an illustrated how-to-play. Online play and sign-in reuse Pinochle's code; stats need [`chinese-patience/supabase/chinese_patience.sql`](chinese-patience/supabase/chinese_patience.sql) run once. Rules test: `node chinese-patience/engine.test.js`. |
| ♦️ Casino | Card | [`casino/`](casino/) | Classic Cassino for 2–4 players (4 play as two teams of partners), with no sweep points. Play offline against 1–3 computers (Easy, Medium or Hard) or online with room codes (with 🎤 mic and 📷 camera). Table cards you can take glow, 💡 suggests a move, and a running count shows cards, spades, casinos and aces. Stats use the family accounts shared with Pinochle. Details: [`casino/README.md`](casino/README.md) |
| 🃏 Yaniv | Card | [`yaniv/`](yaniv/) | Get your hand down to a few points and call Yaniv! Play against 1–3 computer players (Easy, Medium or Hard), or online with 2–4 people using a room code (with 🎤 mic and 📷 camera). The rules can be changed before each game: the Yaniv call limit, the Assaf penalty, cards dealt, Jokers, the score that knocks you out, and halving on 50s. Kid help: hand total, a glowing Yaniv button, a 💡 hint and an illustrated how-to-play. Online play and sign-in reuse Pinochle's code; stats need [`yaniv/supabase/yaniv.sql`](yaniv/supabase/yaniv.sql) run once. |
| 🂭 Clabyosh Pinochle | Card | [`pinochle/`](pinochle/) | Four-handed partnership pinochle the family way: solo against computer players or online with friends (camera/mic, spectators), a practice hand, bid suggestions, two-game matches and player stats. Details: [`pinochle/README.md`](pinochle/README.md) |
| 🚩 Capture the Flag | Board | [`capture-the-flag/`](capture-the-flag/) | Hidden-army strategy game: hide your flag, bombs and animals numbered 1–10, then attack to find out who's who (bigger number wins; the 🐭 Mouse beats the 🐉 Dragon when it attacks; only the 🦡 Badger clears 💣 bombs). Play against the computer (Easy or Smart) on one device, or against people online with a room code. **Team Battle** for 4 is like bughouse: two boards, partners on different boards, every piece you knock out (bombs too) goes to your partner to drop secretly on their board, and a team must hold all four flags to win. A captured flag can stay in hand while your own flag is on your board; otherwise it must go down within 3 turns. Offline it's you and a 🤖 partner vs two 🤖; online, any mix of people and computers. Classic 10×10 (default) or Quick 8×8 with a smaller army. Rules test: `node capture-the-flag/engine.test.js`. |
| 🏢 Tile Tycoon | Board | [`tile-tycoon/`](tile-tycoon/) | Board game for 2–6: place tiles to start and grow companies, buy shares, and earn bonuses when a big company swallows a small one. Play offline against computers, or online with a room code (each person on their own device, with voice chat and screen sharing). A TV or spare iPad can join as the board screen. Share counts are secret unless the host shows them. Online play and sign-in reuse Pinochle's code in `pinochle/`, so the same family accounts work in both games. |
| 🁢 Domino Rally | Kids | [`dominoes/`](dominoes/) | 3D domino building: build runs, tricks and towers, then knock them down and replay. Design: [`dominoes/DESIGN.md`](dominoes/DESIGN.md) |
| 🏆 Family Stats | (page) | [`stats/`](stats/) | Scoreboard across the card and board games (Chinese Patience, Casino, Yaniv, Pinochle, Tile Tycoon): trophies (most games, most wins, best win rate, each game's champ, fun records) and a leaderboard by game. It reads each game's public `*_leaderboard()` function, so it needs no SQL of its own; only signed-in games count. Opened from the 🏆 button on the home page. |
| 🔋 Charge Rush | Kids | [`charge-rush/`](charge-rush/) | Drag gadgets onto charging pads before their batteries run out. |

## Family accounts and avatars
Pinochle, Tile Tycoon, Yaniv, Casino and Chinese Patience share one family account (name + PIN). Signed-in players can tap **🎨 Avatar** to build a cartoon face (skin, hair, eyes, mouth, hat, extras, shirt and background). It shows at the table in all five games and on the Family Stats page. Avatars need [`pinochle/supabase/pinochle.sql`](pinochle/supabase/pinochle.sql) run again once in Supabase (it is safe to re-run).

## Adding a new game
See [`CLAUDE.md`](CLAUDE.md). In short: make a new folder with an `index.html` and a `thumb.jpg`, add a 🏠 link back to `../`, and add one entry to the `GAMES` list in the root `index.html`.

## On the iPad
Open the site in Safari, then tap **Share → Add to Home Screen**. It opens full-screen like an app and works offline.
