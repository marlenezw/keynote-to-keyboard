---
name: create-octocat-agent
description: Turn a saved Octocat image into a personal agent with a face, a name, and a live canvas. Use when someone gives a path to an octocat, avatar, or profile image and asks to create an agent, build an assistant, give their agent a face, or run the "create my octocat agent" workshop step.
---

# Create Octocat Agent

Takes the Octocat someone built at [myoctocat.com](https://myoctocat.com/build-your-octocat/)
and turns it into an agent: a name they choose, a face they designed, and a
canvas it lives in.

The image and the name are the inputs. Everything else is the block below.

## Your agent

This is the only block you edit. Change the values, save the file, and reopen
the canvas.

```yaml
name: Ada
avatar: ~/Downloads/octocat-1787582086831.png
role: Work assistant
tagline: I keep an eye on your week.
accent: "#583AF7"
```

| key | what it does |
| --- | --- |
| `name` | What the assistant is called. Its name on the canvas, and how it refers to itself |
| `avatar` | Path to the Octocat image. `~` is allowed |
| `role` | One short phrase. Shapes how the assistant introduces itself |
| `tagline` | The line shown under the name on the canvas |
| `accent` | Any `#RRGGBB`. Themes the canvas around the Octocat |

## Naming your assistant

The name belongs to the participant. `Mona` is only a placeholder — an
assistant called `Pixel`, `Bug`, or `Captain Rebase` is the point of the
exercise, and the name is what makes it feel like theirs rather than ours.

- If the participant's prompt includes a name, use it exactly. Keep their
  capitalisation and spacing.
- If it does not, ask what they would like to call their assistant before you
  open the canvas. Ask once, in one short sentence, and offer `Mona` as the
  default if they would rather not decide.
- Write the answer into the `name` key above, then continue. That block is the
  source of truth.
- A name can be anything printable up to about 32 characters. Do not sanitise
  it beyond trimming surrounding whitespace, and never silently rename it.

## Workflow

1. Read the block above. If the participant's prompt names a different image
   path, assistant name, role, tagline, or accent, write it into that block
   first. The block is the source of truth.
2. Make sure the assistant has a name the participant chose. If they have not
   given one, ask before going further — see *Naming your assistant* above.
3. Resolve `avatar`. Expand a leading `~` to the home directory, and resolve a
   relative path against the repo root.
4. Check the file exists and its extension is `.png`, `.svg`, `.jpg`, or
   `.jpeg`. If it does not exist, say so plainly, show the path you tried, and
   ask the participant to save their Octocat first — do not guess at another
   file and do not substitute a placeholder image.
5. Copy it to `agent/<slug>-octocat.<ext>`, where `<slug>` is `name` lowercased
   with non-alphanumeric runs replaced by `-`. Create `agent/` if missing.
6. Open the `octocat-agent` canvas with `avatarPath` (the copied file),
   `agentName`, `role`, `tagline`, and `accent`.
7. Tell the participant their assistant is live, by name, and that they can talk
   to it in the canvas. One or two sentences.

## The three tabs

The canvas has a persistent tab bar under the Octocat. The face and the name stay
put across all three, so it always feels like one assistant.

| tab | what lives there |
| --- | --- |
| **Chat** | The conversation. Every reply comes from this live Copilot session |
| **Week** | The to-do list, the automations with Run buttons, and any reports pushed in |
| **Inbox** | What the agent has been doing. One card per piece of work, kept until dismissed |

The Week tab is the one that makes the canvas worth having: it survives the
conversation. Close the chat, come back tomorrow, the list is still there.

### Pushing things into the tabs

Six canvas actions are available. Prefer them over pasting long content into
chat — a report is much easier to read as a card than as a wall of markdown.

| action | use it when |
| --- | --- |
| `set_tasks` | You have a to-do list for the week. Replaces the whole list |
| `show_report` | An automation produced a report worth keeping. Pins it as a card |
| `set_automations` | You have looked up the participant's workflows and want Run buttons for them |
| `add_inbox` | You finished something worth reviewing later. Adds cards to the Inbox |
| `clear_inbox` | They asked for a clean slate |
| `focus_tab` | You want to point at a tab you just updated |

When someone asks for the result of an automation, do all three: run it, call
`show_report` with the structured result, and call `set_tasks` with the to-dos
you pulled out of it. Then say one short sentence in chat and let the card do the
rest.

### The Inbox tab

Chat scrolls away; the Inbox does not. When the agent finishes a piece of work —
opens a stack of pull requests, runs an automation, spots something that needs a
look — it drops a **card** there instead of burying the result in the transcript.

Each card carries a `kind` (`stack`, `pr`, `run`, `mention`, `message`, `note`),
a one-line summary, and up to four `actions`. An action is a button with a
`prompt` attached: clicking it sends that prompt back to the agent and jumps to
Chat. The agent writes its own buttons, so a card about a PR stack can offer
"Walk me through it" and a card about a failed run can offer "Try again".

A card with `kind: stack` and a `stackBranch` draws the **live** stack when you
open it — it shells out to `gh stack view --json` at that moment rather than
showing a snapshot from when the card was created. So a stack card is still
accurate days later.

```
add_inbox items: [{
  kind: "stack",
  title: "Two PRs ready for review",
  summary: "keycap-tweaks → octocat-agent",
  source: "GitHub",
  stackBranch: "octocat-agent",
  actions: [{ label: "Walk me through it", prompt: "Explain what changed in each layer." }]
}]
```

The tab shows an unread count. Opening a card marks it read; **Mark done** greys
it and sinks it to the bottom; **Dismiss** removes it for good.

Tasks tick off in the canvas and persist to `agent/canvas-board.json`, which is
ignored — the board belongs to the person, not the repo.

## Making the Octocat

If the participant has not made one yet, point them at
`https://myoctocat.com/build-your-octocat/`, have them build it, hit **Save**,
and give you the downloaded path. Do not try to generate or draw an Octocat
yourself — the face has to be theirs, and that site is the only place it comes
from.

## Guardrails

- Never invent, redraw, or synthesize an Octocat image. This skill only accepts
  a file the participant already saved.
- Never copy an image from outside the participant's machine, and never fetch
  one over the network.
- Never commit the avatar. `agent/` is ignored on purpose — the face belongs to
  the person, not to the repo.
- Never edit the canvas extension in `.github/extensions/octocat-agent/` as part
  of running this skill. Changing the agent's look is a change to this block.
- If the copy or the canvas fails, report the exact error and help fix the
  block. Do not silently fall back to a default avatar.
