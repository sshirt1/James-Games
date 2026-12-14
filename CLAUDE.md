# James Games: notes for Claude

This repo is **James Games**, a family website of small kids' games (ages roughly 6–10, mainly played on iPad). GitHub Pages serves it from `main` (root). Every new game idea goes into this repo as its own folder.

## Adding a new game
1. **Create a folder** with a short kebab-case name, for example `space-taxi/`, and put the game's `index.html` in it. Keep it static HTML/JS/CSS with no build step. Vendor any library into the folder; don't load it from a CDN at runtime.
2. **Use relative paths only** (`./game.js`, `../`). The site lives under a sub-path (`/<repo-name>/`), so absolute `/` paths break.
3. **Add a 🏠 button** that goes to `../` (the home page). It's needed because Home Screen apps have no browser back button. See `charge-rush/` (header link) and `dominoes/` (menu button).
4. **Add `thumb.jpg`**: a 16:10 screenshot of the game in action, about 960×600, JPEG quality around 80. Hide the UI if that looks cleaner.
5. **Register the game** by adding an entry at the **top** of the `GAMES` list in the root `index.html`: `folder`, `section`, `name`, `emoji` (or `icon`), `color` and a one-line `blurb` a kid can understand. `section` is `'card'` for card games, `'board'` for board games or `'kids'` for quick kids' games; the home page shows them in that order, each in its own section, with the games in a section sorted A–Z.
6. **Update the docs:** add the game to the table in `README.md`, and add a `<meta name="claude:search">` description to the game's `index.html`.
7. **Offline support (optional):** a big game can ship its own `sw.js` scoped to its folder (see `dominoes/sw.js`). All games share one cache storage, so name caches with a unique prefix and only delete caches with that prefix. Small single-file games can instead be added to `FILES` in the root `sw.js`.
8. **Save keys:** prefix `localStorage` / IndexedDB names with the game's name (for example `dominoRally.v1`), since every game shares one origin.

## Shared code between games
- **Family accounts and online play:** `tile-tycoon/`, `yaniv/`, `casino/`, `chinese-patience/`, `mind-match/`, `capture-the-flag/`, `letter-lists/`, `two-truths/` and `family-game/` load PeerJS, the Supabase client and `account.js` (name + PIN sign-in) from `pinochle/`, so one account works in all of them. (Tile Tycoon's voice and screen-sharing code, `tile-tycoon/media.js`, is its own; Yaniv, Casino, Mind Match, Capture the Flag, Letter Lists, Two Truths and the Family Game use Pinochle's camera/mic code `pinochle/js/media.js`.) Their stats also use the Supabase client that `pinochle/js/account.js` exports as `supabaseClient`, so the games share one sign-in session; keep that export. Yaniv keeps its stats in `yaniv_*` tables, Casino in `casino_*` tables, Chinese Patience in `chinese_patience_*` tables, Mind Match in `mind_match_*` tables, Capture the Flag in `capture_the_flag_*` tables, Letter Lists in `letter_lists_*` tables and Two Truths in `two_truths_*` tables. Keep those files where they are; if you change them, check that Tile Tycoon, Yaniv, Casino, Chinese Patience, Mind Match, Capture the Flag, Letter Lists, Two Truths and the Family Game still work. (The Family Game keeps no stats; it uses the account only for names and avatars.)
- **Avatars:** `pinochle/js/avatar.js` draws each account's build-your-own cartoon face (saved in `pinochle_players.avatar` through `pinochle_set_avatar`) and has the avatar maker. Pinochle, Tile Tycoon, Yaniv, Casino, Chinese Patience, Mind Match, Capture the Flag, Letter Lists, Two Truths, the Family Game and `stats/` use it: call `wantAvatars(userIds)` when you see account ids, `avatarHTML(userId, fallback)` to draw one, `onAvatars(render)` to redraw when they arrive, and `openAvatarBuilder()` from the signed-in area. A new game with sign-in should do the same.
- **Leaderboard page:** `stats/` combines the card and board games' public `*_leaderboard()` Supabase functions into one scoreboard. A new game with family-account stats should get a `<game>_leaderboard()` returning `[{ id, name, games, wins, ... }]` and an entry in `GAMES` in `stats/index.html`.

## Same controls in every game
- **Getting out:** the game's start screen has a "🏠 All games" button (to `../`), and the top bar has a 🏠 icon. During a game, ☰ goes back to that game's start screen (or a menu that leads there), asking first if a game would be lost.
- **Host tools in online games, so nobody gets stuck:** whenever a game waits for every player (to answer, pick, submit or move on), the host chooses time limits in the lobby (including "no limit"), and during the game can go on without waiting, add time, and take a player out of the game (and let them back in) from a 👥 players panel. Players who disconnect are not waited for. See `two-truths/` (`kick()` in `game.js`, `NetHost.kick()` in `net.js`).
- **Online mic and camera:** 🎤 and 📷 buttons in the top bar (🔇 and 🚫 when off, green when on), "🔇 Turn on mic" / "📷 Turn on camera" buttons in the lobby, and each camera picture shown where that player's face or avatar goes (`data-vid="<seat>"`). Use `pinochle/js/media.js` and copy the media block from `yaniv/game.js` (Tile Tycoon's `media.js` adds screen sharing on top).

## Kid-friendly basics
- Large touch targets (at least 44 px, ideally 64 px or more), emoji plus a single-word label, as little reading as possible.
- No way to lose progress by accident: confirm destructive actions, autosave.
- Test on an iPad-sized viewport (1180×820) and a phone size.
