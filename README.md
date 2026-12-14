# James Games 🎮

**Play it:** https://sshirt1.github.io/james-games/

A collection of small touch games for kids, made for iPad (Safari) and working in any modern browser. The site is plain HTML and JavaScript with no build step, served by GitHub Pages from the `main` branch.

- **Home page:** `index.html` shows a big tile for every game.
- **Each game lives in its own folder.**

| Game | Folder | What it is |
|---|---|---|
| 🂭 Clabyosh Pinochle | [`pinochle/`](pinochle/) | Four-handed partnership pinochle the family way: solo against computer players or online with friends (camera/mic, spectators), a practice hand, bid suggestions, two-game matches and player stats. Details: [`pinochle/README.md`](pinochle/README.md) |
| 🏢 Tile Tycoon | [`tile-tycoon/`](tile-tycoon/) | Board game for 2–6: place tiles to start and grow companies, buy shares, and earn bonuses when a big company swallows a small one. Play against computers or pass-and-play with people. |
| 🁢 Domino Rally | [`dominoes/`](dominoes/) | 3D domino building: build runs, tricks and towers, then knock them down and replay. Design: [`dominoes/DESIGN.md`](dominoes/DESIGN.md) |
| 🔋 Charge Rush | [`charge-rush/`](charge-rush/) | Drag gadgets onto charging pads before their batteries run out. |

## Adding a new game
See [`CLAUDE.md`](CLAUDE.md). In short: make a new folder with an `index.html` and a `thumb.jpg`, add a 🏠 link back to `../`, and add one entry to the `GAMES` list in the root `index.html`.

## On the iPad
Open the site in Safari, then tap **Share → Add to Home Screen**. It opens full-screen like an app and works offline.
