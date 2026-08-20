# Keynote to Keyboard

Design a custom mechanical keycap by editing a Copilot **skill**, watch it render
in 3D, and claim it from a live agent canvas — all inside the **GitHub Copilot
desktop app**.

This is a ~15-minute, presenter-led conference workshop. One presenter drives the
Copilot app on a projector; the room watches, then takes the call to action.

## Run it (presenter)

1. Install the **GitHub Copilot desktop app** and open this repository as a
   project.
2. Open a Copilot chat in the project and say:

   ```
   hello
   ```

   Copilot has the whole workshop loaded (`.github/copilot-instructions.md`) and
   guides you one step at a time across the app's canvases and terminal.

That's the entire script. Everything below is reference.

## The four steps

1. **Skill diagram** — Copilot draws what an agent skill is on an Excalidraw
   canvas, using `keycap-forge` as the example.
2. **Edit the skill, live** — you edit one YAML block in
   `.github/skills/keycap-forge/SKILL.md`; the Browser canvas re-renders your cap
   as you save.
3. **Copilot CLI** — the *same skill*, recognised in the app's terminal,
   generates a printable STL.
4. **Claim canvas** — your keycap turns in 3D beside a claim code, with **Mona**,
   a live in-canvas agent who can redesign it on command.

## The one thing anyone edits

There is no config file. The single edit target is the YAML block inside
`.github/skills/keycap-forge/SKILL.md`:

```yaml
owner: Your Name
theme: debug-duck
```

`build.js` reads that block through `skill-settings.js`. Editing the skill *is*
the lesson: the same file drives the app, Copilot CLI, and the build.

## Attendees — get your own keycap (the call to action)

You do not need to run the workshop to get a cap. On the claim canvas there is a
QR code. To claim your own:

1. **Download the GitHub Copilot desktop app.**
2. **Open this repository** as a project (or install the shared **Keycap** canvas
   extension).
3. Open the **Keycap canvas** and talk to **Mona**. Tell her your name and the
   theme you want; she redesigns the cap and hands you a claim code.
4. Screenshot the claim code and redeem a real 3D-printed keycap at the booth.

Mona is a real agent **only inside the Copilot app**. In a plain browser she is
just a picture and will tell you to install the app — that asymmetry is the
point. `.github/skills/keycap-agent/SKILL.md` constrains what she is allowed to
change (theme, legend, owner — never the geometry, never an order).

## Themes

| id | name | cap | legend |
|---|---|---|---|
| `debug-duck` | Debug Duck | `#FFD200` | `#C05200` |
| `ripple` | Ripple | `#583AF7` | `#5FED83` |
| `midnight` | Midnight Universe | `#180E27` | `#AE85FF` |

## Local development

```bash
npm ci                 # install the 3 build dependencies (0 vulnerabilities)
npm run preview        # build, watch the skill, serve the preview + /claim on 4173
npm run build          # write the three themed STLs to out/
python3 render.py      # optional: write out/preview.png
```

The claim canvas is powered by the extension in
`.github/extensions/keycap-claim/`, which serves the same page as
`preview/claim/`, so the browser preview and the desktop canvas never drift.

### The mock store (optional)

Step 4 can issue a demo order through a local, stdio-only MCP server in `store/`.
Its dependencies are isolated from the workshop root:

```bash
npm install --prefix store
```

Then register it in your Copilot MCP configuration, pointing at this checkout:

```json
{
  "mcpServers": {
    "keycap-store": {
      "type": "local",
      "command": "node",
      "args": ["<absolute path to>/store/keycap-store.mjs"],
      "tools": ["*"]
    }
  }
}
```

The store records a demo order in an ignored local ledger and returns an order id
and claim code. It never takes payment, calls a vendor, or fulfills anything.
`npm audit --prefix store` may report transitive advisories not yet patched in
the registry mirror; the store is stdio-only, makes no network calls, and does
not exercise the affected code paths.

---

Built on [JSCAD](https://openjscad.xyz/) (MIT) — pure JavaScript, no native
dependencies, renders headless and in the browser.
