# Domino Rally: game design

A 3D domino-building toy for kids aged 6–10, made mainly for iPad. Kids build a domino run, knock it down, watch it fall, and press **Replay** to watch it again.

**Design rule: it always works.** Real dominoes are frustrating because one bump wrecks the build, and one misplaced piece stops the run. This game removes both problems. You can't knock anything over while building, and every domino is placed where it is sure to knock the next one over.

---

## 1. Core loop

```
 BUILD ──▶ PLAY (pick a starter, tap the first domino) ──▶ WATCH ──▶ 🎉 finish
   ▲                                                                   │
   └──────────────  "Build more"  ◀──── or ────▶  "Watch again" ───────┘
```

There are two big modes, switched with a toggle in the top-left corner: **🔨 Build** and **▶️ Play**.

| | Build mode | Play mode |
|---|---|---|
| Dominoes | Never fall, whatever you tap | Fall when pushed |
| One finger | Builds, draws or erases (depending on the tool) | Taps a domino to start the run, or drags to look around |
| Two fingers | Drag to pan, pinch to zoom, twist to turn | Same |

---

## 2. Building

### The glowing arrow
A pulsing yellow ring with an arrow always shows **where the next domino will go**. Every build tool grows the run from that arrow, so a kid never has to line pieces up by hand.

- **Tap a domino** to move the arrow there and keep building from it. Building from the middle of a run creates a **branch**.
- **➕ New line** clears the arrow. The next tap starts a separate run wherever you tap.

### Build tools
| Tool | What happens |
|---|---|
| ☝️ **1** | Adds one domino at the arrow, turned a little toward where you tapped. Tapping again and again steers the run into curves. |
| ✋ **5** / 🙌 **10** | Adds 5 or 10 dominoes in one tap, curving smoothly toward your finger. Good for long runs. |
| ✏️ **Draw** | Drag a finger and dominoes pop up along the path in real time. Start on the arrow to continue the run, or anywhere else to start a new one. |
| ⭐ **Tricks** | Opens the trick picker (see below). Tapping then adds the trick at the arrow. |
| 🧽 **Erase** | Rub over dominoes to remove them. The run **heals itself**: the domino before the gap now knocks over the one after it. |
| ↩️ **Undo** | Undoes the last action (up to 40 steps). |

### "It always works": how the auto-alignment works
- Every new domino goes at exactly the right **spacing** (about half a domino's height) from the one before, facing along the run.
- Turns are **limited per domino**, so curves never get too sharp for the next domino to catch.
- Each domino stores a **link** to the domino(s) it knocks over, so the run is really a chain of links rather than loose physics. In Play mode a falling domino always triggers its next one, even after an erase leaves a big gap ("magic mode").
- The fall itself is real geometry: each domino tips over its front edge until it touches the next one, then leans on it as that one falls. The fall therefore **looks** like real dominoes but can never fail.

### Tricks (⭐)
| Trick | What it builds |
|---|---|
| 🪜 **Stairs** | Wooden steps that go up 5 levels and back down, with dominoes on each step |
| 🌀 **Spiral** | A spiral that winds inward |
| ⭕ **Loop** | A full loop that comes out beside where it went in |
| 🔱 **Split** | One run splits into two (the arrow follows one branch; tap the other branch to build on it too) |
| 🔺 **Fan** | A triangle that spreads out wider and wider (each domino knocks two) |
| 🏰 **Tower** | A 5-storey tower made of dominoes (walls plus roof slabs) that collapses when hit, then sets off the next domino |
| 🛕 **Pyramid** | A 4-level stacked pyramid that collapses the same way |
| 🎉 **Confetti** | A party popper that bursts confetti when hit (a fun ending) |

### Colors (🎨)
The color you pick applies to **every domino you add from now on**, until you change it again.
- **12 solid colors.**
- **Patterns:** Rainbow (the default), Candy, Ocean, Fire, Bee, Jungle, Surprise (random).
- **🧪 Mix your own:** tap up to 6 colors in order and the pattern repeats.

The color button in the toolbar always shows the current pattern.

---

## 3. Playing

1. Press **▶️ Play**. Bouncing yellow arrows point at the **first domino of every run**.
2. Pick a **starter**:
   - 👉 **Finger**: a cartoon finger pokes the domino
   - 🥢 **Stick**: a long stick reaches in
   - 🎳 **Ball**: a ball rolls in and bumps the domino
   - 🚗 **Car**: a toy car drives in (*vroom*)
3. **Tap a domino.** The run falls from there. You can tap several runs to start them all.
4. **Speed:** 🐢 slow-motion, 🚶 normal, 🐇 fast.
5. **🎬 Follow** (on by default): the camera follows the falling wave. Touching the camera pauses following for a few seconds.
6. When everything stops, you get a **🎉 "Amazing! 241 dominoes fell down!"** card with confetti and a cheer, plus two buttons: **Watch again** and **Build more**.

### Stand up and Replay
- **🧱 Stand up** plays a rewind: every domino flies back up in reverse order, last fallen first, in about 1.5 seconds. Towers rebuild themselves piece by piece.
- **🔁 Replay** does the same rewind, then repeats **exactly** what the kid did last time: the same starter, on the same domino(s), with the same timing.
- Going back to **Build** also stands everything back up automatically.

---

## 4. Kid-friendliness checklist
- Big buttons (72–76 px) with emoji icons and one-word labels, so 6-year-olds can use the game without reading.
- A hint bubble says what the current tool does each time you pick it (for example "Draw a path with your finger ✏️").
- Taps are forgiving: tapping *near* a domino counts as tapping it.
- Nothing can be broken by accident. Wiping everything (**Start over**) takes two taps.
- **Autosave**: the build is saved on the iPad and is still there next time.
- **🎁 Show me an example** builds a sample course using every trick, so kids can see what's possible.
- Sound effects (clacks, pops, whooshes, cheers) are synthesized in code, with a mute button.
- There is no reading-heavy UI, no score pressure, and no way to lose.

---

## 5. Limits and performance
- Up to **10,000 dominoes**. A friendly message appears when you reach the limit. All dominoes are drawn as one GPU "instanced" mesh, so big builds stay smooth on iPad.
- Only the dominoes that are falling right now are simulated (usually 5–20 at a time), so a huge run costs about the same per frame as a small one.

---

## 6. Ideas for later (not in the prototype yet)
Roughly in order of how much kids would love them:

1. **Bridges and crossings**: let a run pass over another one.
2. **Bell, gong or "domino catapult" finales**, and a small set of **toy props** (a toy figure that gets bowled over, a balloon that pops).
3. **Save slots and a gallery**: several builds, each with a thumbnail. Optionally share a build as a link or QR code with a friend or parent.
4. **Photo or video mode**: record the knock-down and save it to Photos.
5. **Challenges**: "Make it reach the flag", "Use exactly 100 dominoes", "Knock over 3 towers". Optional and never required.
6. **Real-physics sandbox mode**: an advanced switch where dominoes *can* fail, for older kids who want a challenge.
7. **More starters**: a dropped marble, a blowing fan, a cat paw, a rocket.
8. **Paint bucket**: tap an existing domino or run to recolor it.
9. **Domino sizes**: giant and tiny dominoes (a tiny run that knocks a giant one is a classic).
10. **Haptics and Home Screen app**: wrap it as a real iPad app (for example with Capacitor) to get haptic clicks, full screen, and offline use.

---

## 7. Technical notes
- Plain HTML and JavaScript, no build step: `index.html` plus `game.js`. The 3D library (three.js r187) is bundled into `vendor/three.bundle.min.js` so the game works offline and doesn't depend on a CDN.
- The data model is a list of *pieces* (`domino`, `block`, `tower`, `pyramid`, `popper`). Each piece has a position, a direction, a color and a `next` list of the pieces it knocks over. A run is a graph, which is why splits and fans work.
- The fall uses a 2D tipping-and-contact solver in each domino's falling plane. Towers and pyramids break into simple tumbling pieces that land and settle flat.
- Rewind is a recorded animation, not a re-simulation. Every piece remembers when it fell, and the rewind plays those times backwards.
- Saved to `localStorage` under the key `dominoRally.v1`.
