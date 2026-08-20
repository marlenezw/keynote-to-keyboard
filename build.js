const fs = require('fs');
const stl = require('@jscad/stl-serializer');
const { keycap } = require('./keycap.js');
const { THEMES } = require('./themes.js');
const { readSkillSettings, slugify, RELATIVE_SKILL } = require('./skill-settings.js');

const { owner: rawOwner, theme: skillTheme } = readSkillSettings();

const which = process.argv[2];
const list = which ? [which] : Object.keys(THEMES);
const selectedTheme = which || skillTheme;
const owner = rawOwner.trim();
const ownerSlug = slugify(owner);

if (!owner || !ownerSlug) {
  console.error(`Set "owner" in the YAML block of ${RELATIVE_SKILL} before building.`);
  process.exit(1);
}
if (!THEMES[selectedTheme]) {
  const source = which ? 'command line' : RELATIVE_SKILL;
  console.error(`Unknown theme "${selectedTheme}" from ${source}. Choose: ${Object.keys(THEMES).join(', ')}`);
  process.exit(1);
}

fs.mkdirSync('out', { recursive: true });

// Participants retype their name while the live preview is running, so every
// spelling they pass through leaves an STL behind. Drop the ones that belong
// to a previous name, otherwise out/ fills with near-identical files and the
// "download the STL the skill named" step turns into a guessing game.
for (const stale of fs.readdirSync('out')) {
  if (stale.endsWith('.stl') && !stale.startsWith(`${ownerSlug}-`)) {
    fs.rmSync(`out/${stale}`, { force: true });
  }
}

const generated = {};
for (const key of list) {
  const t = THEMES[key];
  if (!t) { console.error('unknown theme', key); process.exit(1); }
  const geo = keycap({ motif: t.motif });
  const data = stl.serialize({ binary: true }, geo);
  const buf = Buffer.concat(data.map(d => Buffer.from(d)));
  const file = `${ownerSlug}-${key}.stl`;
  fs.writeFileSync(`out/${file}`, buf);
  generated[key] = file;
  const selected = key === selectedTheme ? ' ← selected' : '';
  console.log(`✓ ${t.label.padEnd(20)} out/${file}  ${(buf.length/1024).toFixed(0)} KB${selected}`);
}

const manifest = {
  owner,
  selectedTheme,
  themes: Object.fromEntries(
    Object.entries(THEMES)
      .filter(([key]) => generated[key])
      .map(([key, theme]) => [key, { ...theme, file: generated[key] }]),
  ),
};
fs.writeFileSync('out/manifest.json', `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`\nYour keycap: out/${generated[selectedTheme]}`);
