const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { SKILL_PATH, RELATIVE_SKILL } = require('../skill-settings.js');

const port = Number(process.env.PORT || 4173);
const previewRoot = __dirname;
const repoRoot = path.resolve(__dirname, '..');
const outRoot = path.join(repoRoot, 'out');
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.stl': 'model/stl',
  '.webm': 'video/webm',
  '.woff2': 'font/woff2',
};

// Live reload: every open preview tab holds one SSE connection.
const clients = new Set();

function broadcast(event) {
  for (const client of clients) client.write(`data: ${JSON.stringify(event)}\n\n`);
}

function rebuild() {
  return new Promise((resolve) => {
    execFile('node', [path.join(repoRoot, 'build.js')], { cwd: repoRoot }, (error, stdout, stderr) => {
      if (error) {
        const message = (stderr || stdout || error.message).trim().split('\n').pop();
        console.log(`  build failed: ${message}`);
        resolve({ ok: false, message });
        return;
      }
      resolve({ ok: true });
    });
  });
}

let pending = null;
function scheduleRebuild() {
  clearTimeout(pending);
  pending = setTimeout(async () => {
    console.log(`\n${RELATIVE_SKILL} changed - rebuilding...`);
    const result = await rebuild();
    if (result.ok) console.log('  rebuilt, refreshing the preview');
    broadcast(result.ok ? { type: 'reload' } : { type: 'error', message: result.message });
  }, 120);
}

function resolveRequest(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  if (decoded === '/') return path.join(previewRoot, 'index.html');
  if (decoded === '/claim/') return path.join(previewRoot, 'claim', 'index.html');
  if (decoded.startsWith('/out/')) return path.join(outRoot, decoded.slice('/out/'.length));
  return path.join(previewRoot, decoded);
}

// The claim page is the same code the desktop canvas serves, so it needs an
// order to display. In the browser preview there is no MCP store, so the codes
// are derived from the participant's own settings: stable across reloads, and
// clearly a demo artifact.
function claimState() {
  const manifest = JSON.parse(fs.readFileSync(path.join(outRoot, 'manifest.json'), 'utf8'));
  const theme = manifest.themes[manifest.selectedTheme];
  const digest = crypto
    .createHash('sha256')
    .update(`${manifest.owner}|${manifest.selectedTheme}`)
    .digest('hex')
    .toUpperCase();

  return {
    owner: manifest.owner,
    themeId: manifest.selectedTheme,
    themeLabel: theme.label,
    blurb: theme.blurb,
    capColor: theme.capColor,
    legendColor: theme.legendColor,
    file: theme.file,
    orderId: `KCD-${digest.slice(0, 8)}-${digest.slice(8, 12)}`,
    claimCode: `KC-${digest.slice(12, 16)}-${digest.slice(16, 18)}`,
    status: 'demo-confirmed',
  };
}

function sendJson(response, code, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(body);
}

const server = http.createServer((request, response) => {
  const urlPath = request.url.split('?')[0];

  if (urlPath === '/events') {
    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    response.write('retry: 1000\n\n');
    clients.add(response);
    request.on('close', () => clients.delete(response));
    return;
  }

  // Without the trailing slash the page's relative URLs resolve to the root.
  if (urlPath === '/claim') {
    response.writeHead(301, { Location: '/claim/' }).end();
    return;
  }

  if (urlPath === '/claim-state') {
    try {
      sendJson(response, 200, claimState());
    } catch (error) {
      sendJson(response, 503, { error: 'Run npm run build first.' });
    }
    return;
  }

  // Mona's agent half only exists inside the Copilot desktop app canvas.
  // Here she is a preview, and the page says so honestly.
  if (urlPath === '/agent/status') {
    sendJson(response, 200, { available: false, reason: 'preview' });
    return;
  }

  const file = resolveRequest(urlPath);
  const allowedRoot = file.startsWith(`${outRoot}${path.sep}`) ? outRoot : previewRoot;
  if (file !== allowedRoot && !file.startsWith(`${allowedRoot}${path.sep}`)) {
    response.writeHead(403).end('Forbidden');
    return;
  }

  fs.readFile(file, (error, data) => {
    if (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500).end('Not found');
      return;
    }
    response.writeHead(200, {
      'Content-Type': contentTypes[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    response.end(data);
  });
});

(async () => {
  if (!fs.existsSync(path.join(outRoot, 'manifest.json'))) {
    console.log('Building your keycap for the first time...');
    await rebuild();
  }

  // Watch the containing directory, not the file. Editors (and VS Code's
  // autosave) often save atomically: write a temp file, then rename it over
  // the original. That swaps the inode, and a watcher bound to the old inode
  // silently goes deaf after the first save. The directory's inode is stable.
  const skillDir = path.dirname(SKILL_PATH);
  const skillFile = path.basename(SKILL_PATH);
  const watcher = fs.watch(skillDir, (_event, filename) => {
    if (!filename || path.basename(filename) !== skillFile) return;
    scheduleRebuild();
  });
  watcher.on('error', (error) => {
    console.error(`Stopped watching ${RELATIVE_SKILL}: ${error.message}`);
    console.error('Restart with `npm run preview` to resume live reload.');
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`\nKeycap preview: http://localhost:${port}`);
    console.log('Open this URL in the Copilot app Browser canvas.');
    console.log(`Watching ${RELATIVE_SKILL} - edit it and this page updates itself.`);
    console.log('Press Ctrl+C to stop.');
  });
})();
