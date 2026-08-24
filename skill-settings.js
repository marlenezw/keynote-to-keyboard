// Reads the participant's keycap settings out of the Keycap Forge skill.
//
// The skill file is the single source of truth for the workshop: participants
// edit `.github/skills/keycap-forge/SKILL.md`, not a config file, so that the
// thing they change is the same thing the agent reads.

const fs = require('fs');
const path = require('path');

const SKILL_PATH = path.resolve(__dirname, '.github', 'skills', 'keycap-forge', 'SKILL.md');
const RELATIVE_SKILL = path.relative(process.cwd(), SKILL_PATH);

function readSkillSettings(skillPath = SKILL_PATH) {
    let source;
    try {
        source = fs.readFileSync(skillPath, 'utf8');
    } catch (error) {
        throw new Error(`Could not read the keycap-forge skill at ${RELATIVE_SKILL}: ${error.message}`);
    }

    const block = source.match(/```ya?ml\s*\n([\s\S]*?)```/);
    if (!block) {
        throw new Error(
            `No \`\`\`yaml block found in ${RELATIVE_SKILL}. Restore the "Your keycap" block with owner and theme.`,
        );
    }

    const settings = {};
    for (const line of block[1].split('\n')) {
        const entry = line.match(/^\s*([A-Za-z_][\w-]*)\s*:\s*(.*?)\s*$/);
        if (!entry) continue;
        settings[entry[1]] = entry[2].replace(/^["']|["']$/g, '').trim();
    }

    // Case-insensitive lookup so `capColor`, `capcolor` and `CapColor` all work.
    const lower = {};
    for (const key of Object.keys(settings)) lower[key.toLowerCase()] = settings[key];

    return {
        owner: settings.owner || '',
        theme: settings.theme || '',
        capColor: lower.capcolor || '',
        legendColor: lower.legendcolor || '',
        motif: lower.motif || '',
        skillPath,
    };
}

function slugify(owner) {
    return owner
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
}

module.exports = { readSkillSettings, slugify, SKILL_PATH, RELATIVE_SKILL };
