// Default run of show for GitHub Virtual Universe.
// Everything here is a starting point - the canvas lets you edit, reorder,
// retime and add to it, and your edits are saved to program.json next door.

export const EVENT = Object.freeze({
    title: "GitHub Virtual Universe",
    subtitle: "Three 20-minute sections, back to back",
    card: "shots/universe-card.jpg",
});

export const VIDEOS = Object.freeze({
    "Wn5r4uqfsGY": { label: "The Terminal Live - Day 1", hero: "shots/hero-Wn5r4uqfsGY.jpg" },
    "yk8-Td0gz_k": { label: "The Terminal Live - Day 2", hero: "shots/hero-yk8-Td0gz_k.jpg" },
    "qV5TLeafojY": { label: "Build 2026 Day 2 - Copilot & VS Code", hero: "shots/hero-qV5TLeafojY.jpg" },
});

// Reference moments pulled from the three livestreams. `t` is seconds into the
// source video; the canvas turns it into a deep link you can click and watch.
export const MOMENTS = Object.freeze([
    { slug: "skills-intro", section: 1, video: "qV5TLeafojY", t: 946, label: "Agent skills, end to end", why: "The clearest explanation of skills anywhere in the three streams. Steal the framing, not the length." },
    { slug: "stacked-prs", section: 1, video: "qV5TLeafojY", t: 1983, label: "Stacked PRs", why: "Everyone in the room has suffered a 2,000-line review. Instant recognition, instant relief." },
    { slug: "code-review", section: 1, video: "qV5TLeafojY", t: 2917, label: "Copilot code review", why: "Comments land inline while you watch. Reads as a real teammate, not a linter." },
    { slug: "cloud-agents", section: 1, video: "Wn5r4uqfsGY", t: 1486, label: "Cloud agents kick-off", why: "The moment work leaves the laptop. Good setup for remote sessions." },
    { slug: "remote-sessions", section: 1, video: "Wn5r4uqfsGY", t: 3012, label: "Cloud agents, review, remote sessions", why: "Tim Rogers' chaptered hour - the best-structured segment across all three streams." },

    { slug: "plan-mode", section: 2, video: "yk8-Td0gz_k", t: 8306, label: "Plan mode", why: "Shows you reviewing intent instead of keystrokes. This is the mental model shift." },
    { slug: "autopilot", section: 2, video: "yk8-Td0gz_k", t: 8366, label: "Autopilot", why: "Pairs directly with plan mode - approve, then let it run. Show them back to back." },
    { slug: "canvases-kanban", section: 2, video: "yk8-Td0gz_k", t: 7997, label: "Canvases: live Kanban board", why: "The signature demo. Agent fills the canvas, you click in it, the agent answers. Also what this very page is built on." },
    { slug: "custom-agents", section: 2, video: "qV5TLeafojY", t: 5861, label: "Custom agents", why: "One file becomes a teammate with a job description. Cheap to demo, lands hard." },
    { slug: "skills-cli", section: 2, video: "Wn5r4uqfsGY", t: 12020, label: "Skills in the CLI", why: "The same SKILL.md firing on a second surface. Proof it is one system, not two products." },
    { slug: "cli-mcp", section: 2, video: "Wn5r4uqfsGY", t: 7518, label: "Copilot CLI and MCP", why: "Toby Padilla's MCP hour. Use the first ten minutes only - it goes deep fast." },
    { slug: "cli-deep", section: 2, video: "yk8-Td0gz_k", t: 15591, label: "Copilot CLI deep dive", why: "Evan Boyle's tighter retelling of the CLI story. Better paced for a 20-minute slot." },
    { slug: "copilot-sdk", section: 2, video: "yk8-Td0gz_k", t: 19586, label: "Copilot SDK", why: "For the builders. Two minutes is enough - just show that the agent is embeddable." },

    { slug: "keynote-recap", section: 3, video: "Wn5r4uqfsGY", t: 304, label: "Keynote recap", why: "Someone else already did the work of finding the throughline. Borrow the structure." },
    { slug: "tsgo-benchmark", section: 3, video: "qV5TLeafojY", t: 8961, label: "TypeScript-native speed demo", why: "97 seconds versus a few. A hard number after a stretch of narrative - the best wake-the-room moment available." },
    { slug: "aspire", section: 3, video: "yk8-Td0gz_k", t: 14528, label: "Aspire", why: "A real multi-service app actually running. Grounds the abstract talk in something that boots." },
    { slug: "visual-studio", section: 3, video: "Wn5r4uqfsGY", t: 18312, label: "Visual Studio 2026", why: "Mads Kristensen. Include it if your audience skews .NET; cut it if not." },
    { slug: "rubber-duck", section: 3, video: "Wn5r4uqfsGY", t: 13795, label: "Rubber Duck Tuesday", why: "Unpolished and human. The right note to end an hour of product on." },
]);

export const SECTIONS = Object.freeze([
    {
        id: 1,
        name: "GitHub Latest Features",
        accent: "#08872B",
        goal: "Show that the platform moved this year, not just the AI.",
        audience: "People who still think of GitHub as somewhere you push branches.",
        tone: "Fast and concrete. Everything you show shipped - say so.",
        blocks: [
            { id: "s1-open", minutes: 2, title: "Cold open: the sixty-second tour", presenter: "", kind: "live", note: "No slides. Open a real repo and point at what is new on the surface. Land the hook: everything after this shipped this year." },
            { id: "s1-stack", minutes: 5, title: "Stacked PRs", presenter: "", kind: "demo", moment: "stacked-prs", note: "Break one big change into a chain of small reviewable PRs. Show the stack on github.com, then gh stack in the terminal. Strongest demo in this section - put it early but not first." },
            { id: "s1-review", minutes: 4, title: "Copilot code review", presenter: "", kind: "demo", moment: "code-review", note: "Request a review on the top PR of the stack you just built. Continuity between demos is worth more than variety." },
            { id: "s1-cloud", minutes: 5, title: "Cloud agents and remote sessions", presenter: "", kind: "demo", moment: "remote-sessions", note: "Hand work to an agent running on GitHub's infrastructure, then pick the session up somewhere else. The 'work leaves your laptop' beat." },
            { id: "s1-skills", minutes: 3, title: "Agent skills in three minutes", presenter: "", kind: "explain", moment: "skills-intro", note: "A folder with a SKILL.md. The description decides when it fires. Keep it short - this is the setup for section two, not the payoff." },
            { id: "s1-hand", minutes: 1, title: "Handoff", presenter: "", kind: "handoff", note: "That is the platform. Next: the thing that uses it." },
        ],
        notes: "Do not open with the strongest demo - people are still arriving. Do not close with it either - you will be out of time.",
    },
    {
        id: 2,
        name: "GitHub Copilot Latest Features",
        accent: "#573AF4",
        goal: "Copilot is not autocomplete any more. It is an agent you direct across several surfaces.",
        audience: "The people who came for this section. Assume they have used Copilot and been unimpressed.",
        tone: "Demo-heavy. At most one slide in the whole twenty minutes.",
        blocks: [
            { id: "s2-plan", minutes: 4, title: "Plan mode, then autopilot", presenter: "", kind: "demo", moment: "plan-mode", note: "Ask for something non-trivial. Read the plan out loud, approve it, let it run. Show these two back to back - separately they are half a story." },
            { id: "s2-canvas", minutes: 5, title: "Canvases", presenter: "", kind: "demo", moment: "canvases-kanban", note: "Signature demo. Agent fills a canvas live, you click something in it, the agent responds. Worth saying out loud: this outline you are looking at is a canvas." },
            { id: "s2-agents", minutes: 4, title: "Custom agents and skills", presenter: "", kind: "demo", moment: "custom-agents", note: "Write one SKILL.md. Then show the same file firing in the app and again in the CLI. One system, two surfaces, nothing retyped." },
            { id: "s2-cli", minutes: 4, title: "Copilot CLI and MCP", presenter: "", kind: "demo", moment: "cli-deep", note: "The terminal surface, then MCP adding tools to it. Evan Boyle's version is better paced than the Day 1 one." },
            { id: "s2-sdk", minutes: 2, title: "Copilot SDK", presenter: "", kind: "explain", moment: "copilot-sdk", note: "For the builders. Just show that the same agent is embeddable and move on." },
            { id: "s2-hand", minutes: 1, title: "Handoff", presenter: "", kind: "handoff", note: "Signpost the seam clearly - virtual audiences lose the thread at transitions." },
        ],
        notes: "This section will overrun. Decide now which block you sacrifice: the SDK is the cheapest to cut.",
    },
    {
        id: 3,
        name: "GitHub Universe Keynote",
        accent: "#C05200",
        goal: "Tie it together, prove it is real, then end on people rather than product.",
        audience: "Everyone who has now been watching for forty minutes. Energy is the constraint.",
        tone: "Narrative and a little warmer. One hard number in the middle to wake the room up.",
        blocks: [
            { id: "s3-recap", minutes: 4, title: "Keynote recap: the throughline", presenter: "", kind: "talk", moment: "keynote-recap", note: "What the announcements add up to, not a list of them. The only genuinely slide-shaped block in the hour." },
            { id: "s3-tsgo", minutes: 4, title: "Proof it is real: TypeScript-native", presenter: "", kind: "demo", moment: "tsgo-benchmark", note: "Run the compiler benchmark live with htop alongside. A hard number lands harder than another narrative beat." },
            { id: "s3-aspire", minutes: 3, title: "Aspire", presenter: "", kind: "demo", moment: "aspire", note: "A real multi-service app booting. Keep it to one dashboard and one service." },
            { id: "s3-vs", minutes: 3, title: "Visual Studio 2026", presenter: "", kind: "demo", moment: "visual-studio", note: "Optional. Keep it if the audience skews .NET, cut it for time if not - this is your release valve." },
            { id: "s3-duck", minutes: 4, title: "Community close: Rubber Duck Tuesday", presenter: "", kind: "live", note: "Unscripted and human after an hour of product. Take live questions here rather than saving them for the end." },
            { id: "s3-cta", minutes: 2, title: "What to do tomorrow", presenter: "", kind: "talk", note: "One concrete action, not five. Write a SKILL.md for something you do every week." },
        ],
        notes: "If you are running late by the time you get here, cut Visual Studio and protect the community close.",
    },
]);

export const BUDGET_MINUTES = 20;
