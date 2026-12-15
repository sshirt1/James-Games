# 🐣 Pocket Pet

A virtual pet to look after every day, like a Tamagotchi but kinder. Each family account has one pet, kept on the server, so it keeps going between visits and is there on any iPad.

## Setting it up (once)
Run [`supabase/pocket_pet.sql`](supabase/pocket_pet.sql) in the family Supabase project: SQL Editor → New query → paste the whole file → Run. It needs the Pinochle tables (`pinochle/supabase/pinochle.sql`), which are already there. It's safe to run again.

Until it's run, the game says "The pet house isn't built yet". To try the game without an account or the SQL, open `pocket-pet/?demo`: the pet is saved on that device only, and the ☰ menu has ⏩ buttons to skip ahead 12 hours or a day.

## How it plays
- **Make your pet:** pick a shape (blob, kitty, bunny, bear, dino, octopus), a color, a pattern, eyes and a name. You get an egg; tap it 5 times to hatch.
- **Four bars:** 🍎 food (free dinner, or treats for coins), 🎾 fun (play a mini-game, cuddle by tapping the pet), 🛁 clean (bath, or tap a 💩) and 💤 sleep (tuck it in; wake it with ☀️).
- **The 48-hour promise:** a full bar takes 48 hours to run out, so a pet that was looked after is fine for two whole days. A tucked-in pet's bars go down half as fast (4 days). Energy never makes it sick: a tired pet falls asleep by itself. Care only ever raises bars. One visit a day (dinner, a bath, one game) keeps everything full.
- **If a bar runs out:** the pet gets a 🤒 tummy ache and the streak goes back to 0. 💊 Medicine fills every bar again. It never dies or runs away.
- **Growing up:** by days you looked after it, not by time, so it never grows up while nobody's watching: Baby → Kid (3 days) → Big kid (7) → Grown-up (14). The 📖 Pet book shows how many days are left.
- **Streak 🔥:** days in a row with a visit. Missing one day doesn't break it; missing two does.
- **Coins 🪙:** a 🎁 present every day (10–25 coins, and sometimes a free hat), and the mini-games (up to 25 coins a game, 60 a day). Spend them on treats, 12 hats and 5 rooms (garden, beach, snowy hill, candy land, outer space).
- **Mini-games:** 🫧 Bubble Pop (20 seconds; gold bubbles are worth 3) and 👀 Which Way? (guess which way your pet will look, 5 rounds).
- **Family pets 👨‍👩‍👧:** see everyone's pet, visit them in their room, and send ❤️ once a day (it cheers that pet up). You see who sent your pet love next time you open the game.
- The room gets dark at night (8 pm to 7 am).

## How it works
- `pet.js`: the rules (how bars go down, what each action does, the shop). The page uses it to move the bars smoothly between server calls, and in `?demo`.
- `supabase/pocket_pet.sql`: the same rules on the server. The page can't change the tables directly; it calls `pocket_pet_get`, `pocket_pet_create`, `pocket_pet_act(action, arg)`, `pocket_pet_family` and `pocket_pet_send_heart`. The server uses its own clock, so changing the iPad's time can't cheat, and it caps game coins.
- `draw.js`: draws the pet and egg as SVG from its look, stage, mood and hat.
- `game.js`: the screens, sounds and mini-games. Sign-in and avatars come from `pinochle/js/account.js` and `pinochle/js/avatar.js`.
- Days (streaks, the daily present, game coins) use the player's own time zone, which the page sends.

## Tests
`node pocket-pet/test/pet.test.js` checks the rules. With a scratch Postgres it also loads the SQL (with a stand-in for Supabase's `auth`) and checks the server agrees with `pet.js` step by step:

```bash
POCKET_PET_PG="-h /path/to/socket -p 5432 -U postgres" node pocket-pet/test/pet.test.js
```

If you change a number in `pet.js` (like `HOURS_TO_EMPTY` or a price), change it in the SQL too; the test will tell you if they don't match.
