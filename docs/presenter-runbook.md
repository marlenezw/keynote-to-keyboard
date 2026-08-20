# Presenter runbook — Keynote to Keyboard

A ~15-minute, presenter-led demo that runs entirely inside the **GitHub Copilot
desktop app**. You drive; the room watches; the close is a QR-code call to
action. This is the say/do script. The agent already knows the flow from
`.github/copilot-instructions.md` — this page is your backstage copy.

## Before you walk on stage (once)

1. Install the **GitHub Copilot desktop app** and sign in.
2. Clone this repo and open it as a **project** in the app.
3. In a terminal at the repo root, run once so nothing installs on stage:
   ```bash
   npm ci
   npm install --prefix store
   ```
4. (Optional but recommended) Register the mock store so Step 4 issues a real
   demo claim code. Add to your Copilot MCP config, pointing at this checkout:
   ```json
   {
     "mcpServers": {
       "keycap-store": {
         "type": "local",
         "command": "node",
         "args": ["<abs path>/store/keycap-store.mjs"],
         "tools": ["*"]
       }
     }
   }
   ```
   Without it the claim canvas still works and shows a stable demo code.
5. Make sure `copilot` (the CLI) is on your PATH for Step 3.
6. Decide your keycap ahead of time (theme + the name you'll type) so Step 2 is
   smooth. `ripple` and `midnight` look best on a projector.

## Reset between runs

- Discard your edit to `.github/skills/keycap-forge/SKILL.md` (git checkout it).
- `out/` and `store/orders.json` are throwaway and gitignored; leave them.

---

## On stage

Open a Copilot chat in the project and type `hello`. Copilot drives from here;
you supply the four beats below.

### Step 1 — Welcome + the skill diagram  (~3 min)
- **Copilot** greets the room and draws a diagram of "what a skill is" on an
  Excalidraw canvas, using `keycap-forge` as the example.
- **You say:** "Every trick you're about to see is one folder — a skill. Name,
  a description that tells the agent when to use it, and plain-English steps."
- **You do:** when Copilot asks if you're ready, say yes.
- If the live diagram ever misfires, the agent falls back to
  `docs/skill-diagram.png`. Keep moving.

### Step 2 — Edit the skill, watch it render  (~4 min)
- **Copilot** starts the preview (`npm run preview`), opens the **Browser
  canvas** at `http://localhost:4173`, and opens the skill in the **Editor
  canvas**.
- **You do:** in `.github/skills/keycap-forge/SKILL.md`, edit **only the second
  `yaml` block** — set `owner:` to your name and `theme:` to one of
  `debug-duck`, `ripple`, `midnight`. Save.
- **The moment:** the Browser canvas reloads itself and the cap changes. Pause
  on it. Try a second theme so the room sees it re-render again.
- **You say:** "I never touched a config file or restarted anything. I edited
  the skill, and the agent's world updated."
- When you've settled, tell Copilot **"ready."**

### Step 3 — Same skill, now in Copilot CLI  (~3 min)
- **Copilot** opens a **Terminal canvas** and tells you the command. **Copilot
  will not run it — you do.**
- **You run:**
  ```bash
  copilot --banner
  ```
  Choose **Yes, proceed** to trust the folder. Then type `hello`.
- **The CLI** takes over: it has you run `/skills`, confirm `keycap-forge` is
  listed under **Project skills**, then paste:
  ```
  Use the keycap-forge skill to build my keycap.
  ```
- **You say:** "Same file. Different surface. The terminal recognised the exact
  skill I just edited — my name and theme came along for free."
- The CLI reports the STL under `out/` and sends you back to Copilot chat.

### Step 4 — Claim canvas + the call to action  (~4 min)
- **You say to Copilot chat:** "open my claim canvas."
- **Copilot** places a demo order (if the store MCP is registered) and opens the
  **Keycap canvas**: your cap turns in 3D, the claim code sits beside it, the
  agent box spins, and **Mona is live**.
- **Land three things for the room:**
  1. **Claim code** — "screenshot this to redeem a real printed cap at the
     booth."
  2. **Mona is a real agent here** — ask her live: "make it midnight" or "put my
     GitHub handle on the legend." She rebuilds the cap. (`keycap-agent` keeps
     her to safe changes.)
  3. **The QR code — the ask:** "Scan this, install the Copilot app, open this
     canvas, and Mona designs and claims *your* keycap. She's only a real agent
     inside the app — that's the download."

### Close (~30 sec)
- Be honest: it's a local demo — no payment, no vendor, no fulfillment. The claim
  code is a workshop artifact, and the page says so. The QR points at this repo:
  `https://github.com/marlenezw/keynote-to-keyboard`.

---

## If something breaks

| Symptom | Fix |
|---|---|
| Preview shows an error after saving | Misspelled theme id. Valid: `debug-duck`, `ripple`, `midnight`. |
| Browser canvas didn't reload | The `npm run preview` process died — restart it; it watches the skill file. |
| `/skills` doesn't list `keycap-forge` | Terminal isn't at the repo root. `cd` to it and rerun `/skills`. |
| Claim code shows `--------` | Store MCP isn't registered. Fine for a dry run; register it for the real code. |
| Mona says "install the app" in the canvas | You're viewing the raw preview page, not the app canvas. Open it via Copilot. |

## Timings
Total ≈ 14 min. Steps: 3 / 4 / 3 / 4. Budget a couple of minutes of slack for
questions after the QR.
