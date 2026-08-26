const KINDS = ["demo", "talk", "live", "explain", "handoff"];

let data = null;
let active = 1;
let ownRevision = -1;
let saveTimer = null;

const panels = document.getElementById("panels");
const heroCard = document.getElementById("heroCard");
const clockTotal = document.getElementById("clockTotal");

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function minutesOf(section) {
    return section.blocks.reduce((sum, block) => sum + (Number(block.minutes) || 0), 0);
}

function clock(totalMinutes) {
    const m = Math.floor(totalMinutes);
    return `${String(m).padStart(2, "0")}:${String(Math.round((totalMinutes - m) * 60)).padStart(2, "0")}`;
}

function hms(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return h
        ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
        : `${m}:${String(s).padStart(2, "0")}`;
}

// Edits are saved a moment after typing stops, so the field never fights the
// cursor and the agent's own changes cannot land mid-keystroke.
function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 500);
}

async function save() {
    const response = await fetch("/api/program", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sections: data.sections }),
    });
    const result = await response.json();
    ownRevision = result.revision;
    flashSaved();
}

function flashSaved() {
    for (const node of document.querySelectorAll(".saved")) {
        node.classList.add("is-on");
        setTimeout(() => node.classList.remove("is-on"), 900);
    }
}

function momentFor(slug) {
    return data.moments.find((moment) => moment.slug === slug) || null;
}

function watchLink(moment) {
    const link = el("a", "watch", `Watch ${hms(moment.t)}`);
    link.href = `https://www.youtube.com/watch?v=${moment.video}&t=${moment.t}s`;
    link.target = "_blank";
    link.rel = "noreferrer";
    return link;
}

function renderBlock(section, block, index, startAt) {
    const row = el("li", "block");
    row.dataset.id = block.id;

    // time
    const time = el("div", "block-time");
    const minutes = el("input", "block-min");
    minutes.type = "number";
    minutes.min = "0";
    minutes.max = "60";
    minutes.value = String(block.minutes ?? 0);
    minutes.setAttribute("aria-label", `Minutes for ${block.title}`);
    minutes.addEventListener("input", () => {
        block.minutes = Number(minutes.value) || 0;
        paintTotals();
        scheduleSave();
    });
    time.append(minutes, el("span", "block-at", clock(startAt)));

    // body
    const body = el("div", "block-body");
    const title = el("input", "block-title");
    title.value = block.title;
    title.setAttribute("aria-label", "Segment title");
    title.addEventListener("input", () => {
        block.title = title.value;
        scheduleSave();
    });

    const note = el("textarea", "block-note");
    note.value = block.note || "";
    note.rows = 2;
    note.placeholder = "What happens here, and why it works…";
    note.addEventListener("input", () => {
        block.note = note.value;
        scheduleSave();
    });

    const tags = el("div", "block-tags");
    const kind = el("button", `kind kind-${block.kind || "demo"}`, block.kind || "demo");
    kind.type = "button";
    kind.title = "Click to change the kind of segment";
    kind.addEventListener("click", () => {
        const next = KINDS[(KINDS.indexOf(block.kind || "demo") + 1) % KINDS.length];
        block.kind = next;
        kind.textContent = next;
        kind.className = `kind kind-${next}`;
        scheduleSave();
    });

    const presenter = el("input", "presenter");
    presenter.value = block.presenter || "";
    presenter.placeholder = "presenter";
    presenter.setAttribute("aria-label", "Presenter");
    presenter.addEventListener("input", () => {
        block.presenter = presenter.value;
        scheduleSave();
    });

    tags.append(kind, presenter);
    const moment = block.moment ? momentFor(block.moment) : null;
    if (moment) tags.append(watchLink(moment));
    body.append(title, note, tags);

    // side
    const side = el("div", "block-side");
    if (moment) {
        const thumb = el("a", "thumb");
        thumb.href = `https://www.youtube.com/watch?v=${moment.video}&t=${moment.t}s`;
        thumb.target = "_blank";
        thumb.rel = "noreferrer";
        thumb.title = moment.why;
        const img = el("img");
        img.src = `shots/${moment.slug}.jpg`;
        img.alt = moment.label;
        img.loading = "lazy";
        thumb.append(img);
        side.append(thumb);
    }

    const tools = el("div", "rowtools");
    const up = el("button", "icon", "↑");
    up.type = "button";
    up.title = "Move earlier";
    up.disabled = index === 0;
    up.addEventListener("click", () => {
        section.blocks.splice(index - 1, 0, section.blocks.splice(index, 1)[0]);
        render();
        scheduleSave();
    });
    const down = el("button", "icon", "↓");
    down.type = "button";
    down.title = "Move later";
    down.disabled = index === section.blocks.length - 1;
    down.addEventListener("click", () => {
        section.blocks.splice(index + 1, 0, section.blocks.splice(index, 1)[0]);
        render();
        scheduleSave();
    });
    const remove = el("button", "icon danger", "✕");
    remove.type = "button";
    remove.title = "Remove segment";
    remove.addEventListener("click", () => {
        section.blocks.splice(index, 1);
        render();
        scheduleSave();
    });
    tools.append(up, down, remove);
    side.append(tools);

    row.append(time, body, side);
    return row;
}

function renderSection(section) {
    const panel = el("section", "panel");
    panel.dataset.panel = String(section.id);
    panel.style.setProperty("--accent", section.accent);
    if (section.id === active) panel.classList.add("is-active");

    const brief = el("div", "brief");
    brief.append(el("h2", null, section.name));
    const dl = el("dl");
    for (const [term, value] of [
        ["Goal", section.goal],
        ["Room", section.audience],
        ["Tone", section.tone],
    ]) {
        dl.append(el("dt", null, term), el("dd", null, value));
    }
    brief.append(dl);
    panel.append(brief);

    // run of show
    const head = el("div", "section-head");
    head.append(el("h3", null, "Run of show"));
    const meter = el("div", "meter");
    meter.dataset.meter = String(section.id);
    meter.append(el("span"));
    head.append(meter, el("span", "saved", "saved"));
    panel.append(head);

    const list = el("ul", "blocks");
    let startAt = 0;
    section.blocks.forEach((block, index) => {
        list.append(renderBlock(section, block, index, startAt));
        startAt += Number(block.minutes) || 0;
    });
    panel.append(list);

    const add = el("button", "add", "+ Add a segment");
    add.type = "button";
    add.addEventListener("click", () => {
        section.blocks.push({
            id: `s${section.id}-${Math.random().toString(36).slice(2, 8)}`,
            title: "New segment",
            minutes: 2,
            presenter: "",
            kind: "demo",
            note: "",
        });
        render();
        scheduleSave();
    });
    panel.append(add);

    // notes
    const notesHead = el("div", "section-head");
    notesHead.append(el("h3", null, "Standing note"));
    panel.append(notesHead);
    const notes = el("textarea", "notes");
    notes.value = section.notes || "";
    notes.placeholder = "What to cut first, what to protect, what to watch for…";
    notes.addEventListener("input", () => {
        section.notes = notes.value;
        scheduleSave();
    });
    panel.append(notes);

    // reference moments
    const used = new Set(section.blocks.map((block) => block.moment).filter(Boolean));
    const spare = data.moments.filter(
        (moment) => moment.section === section.id && !used.has(moment.slug),
    );
    const momentsHead = el("div", "section-head");
    momentsHead.append(
        el("h3", null, spare.length ? "Reference moments not yet used" : "All reference moments in use"),
    );
    panel.append(momentsHead);

    if (spare.length) {
        const grid = el("div", "moments");
        for (const moment of spare) {
            const card = el("article", "moment");
            const img = el("img");
            img.src = `shots/${moment.slug}.jpg`;
            img.alt = moment.label;
            img.loading = "lazy";
            const body = el("div", "moment-body");
            body.append(el("p", "moment-label", moment.label), el("p", "moment-why", moment.why));
            const foot = el("div", "moment-foot");
            const src = data.videos[moment.video];
            foot.append(el("span", "moment-src", `${src ? src.label : moment.video} · ${hms(moment.t)}`));
            const use = el("button", "ghost", "Add");
            use.type = "button";
            use.title = "Add this moment to the run of show";
            use.addEventListener("click", () => {
                section.blocks.push({
                    id: `s${section.id}-${Math.random().toString(36).slice(2, 8)}`,
                    title: moment.label,
                    minutes: 3,
                    presenter: "",
                    kind: "demo",
                    note: moment.why,
                    moment: moment.slug,
                });
                render();
                scheduleSave();
            });
            foot.append(use);
            body.append(foot);
            card.append(img, body);
            grid.append(card);
        }
        panel.append(grid);
    }

    return panel;
}

function paintTotals() {
    let grand = 0;
    for (const section of data.sections) {
        const spent = minutesOf(section);
        grand += spent;
        const label = document.querySelector(`[data-budget="${section.id}"]`);
        if (label) {
            label.textContent = `${spent} / ${data.budget} min`;
            label.classList.toggle("is-over", spent > data.budget);
        }
        const meter = document.querySelector(`[data-meter="${section.id}"]`);
        if (meter) {
            const bar = meter.firstElementChild;
            bar.style.width = `${Math.min(100, (spent / data.budget) * 100)}%`;
            meter.classList.toggle("is-over", spent > data.budget);
        }
    }
    clockTotal.textContent = String(grand);
    clockTotal.parentElement.classList.toggle("is-over", grand > data.budget * data.sections.length);
}

function render() {
    panels.replaceChildren(...data.sections.map(renderSection));
    for (const tab of document.querySelectorAll(".tab")) {
        const on = Number(tab.dataset.section) === active;
        tab.classList.toggle("is-active", on);
        tab.setAttribute("aria-selected", String(on));
    }
    const section = data.sections.find((candidate) => candidate.id === active);
    if (section) document.documentElement.style.setProperty("--accent", section.accent);
    paintTotals();
}

async function load() {
    data = await (await fetch("/api/program")).json();
    ownRevision = data.revision;
    heroCard.src = data.event.card;
    render();
}

for (const tab of document.querySelectorAll(".tab")) {
    tab.addEventListener("click", () => {
        active = Number(tab.dataset.section);
        render();
    });
}

document.getElementById("resetAll").addEventListener("click", async () => {
    const response = await fetch("/api/reset", { method: "POST" });
    const result = await response.json();
    data.sections = result.sections;
    render();
});

// Saved edits live in a gitignored file, so exporting is how an outline travels
// to someone else once they have the canvas itself.
document.getElementById("exportOutline").addEventListener("click", () => {
    const payload = JSON.stringify({ sections: data.sections }, null, 2);
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "universe-run-of-show.json";
    link.click();
    URL.revokeObjectURL(url);
});

const importFile = document.getElementById("importFile");
document.getElementById("importOutline").addEventListener("click", () => importFile.click());

importFile.addEventListener("change", async () => {
    const file = importFile.files?.[0];
    importFile.value = "";
    if (!file) return;
    try {
        const response = await fetch("/api/import", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: await file.text(),
        });
        const result = await response.json();
        if (!result.ok) throw new Error(result.error || "could not read that file");
        data.sections = result.sections;
        render();
        flashSaved();
    } catch (error) {
        window.alert(`That outline could not be imported: ${error.message}`);
    }
});

// The agent can edit the outline too; pick those changes up without stamping on
// whatever is being typed locally.
new EventSource("/events").addEventListener("message", (event) => {
    try {
        const { revision } = JSON.parse(event.data);
        if (revision > ownRevision) load();
    } catch {
        /* ignore malformed frames */
    }
});

const requested = Number(new URLSearchParams(location.search).get("section"));
if ([1, 2, 3].includes(requested)) active = requested;

load();
