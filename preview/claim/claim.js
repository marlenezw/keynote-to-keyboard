import * as THREE from 'three';
import { STLLoader } from '../vendor/STLLoader.js';

const viewer = document.querySelector('#viewer');
const status = document.querySelector('#status');
const log = document.querySelector('#mona-log');
const form = document.querySelector('#mona-form');
const input = document.querySelector('#mona-input');
const sendButton = document.querySelector('#mona-send');
const monaState = document.querySelector('#mona-state');
const monaVideo = document.querySelector('#mona-video');
const cta = document.querySelector('#cta');

const state = await fetch('/claim-state', { cache: 'no-store' })
  .then((response) => {
    if (!response.ok) throw new Error('claim state unavailable');
    return response.json();
  })
  .catch(() => null);

if (!state) {
  status.textContent = 'Run npm run build first, then reload this page.';
} else {
  paintReceipt(state);
  renderKeycap(state);
}

function paintReceipt(data) {
  document.documentElement.style.setProperty('--accent', data.legendColor);
  document.querySelector('#title').textContent = `${data.owner}'s ${data.themeLabel}`;
  document.querySelector('#lede').textContent = data.blurb;
  document.querySelector('#claim-code').textContent = data.claimCode;
  document.querySelector('#order-id').textContent = data.orderId;
  document.querySelector('#owner').textContent = data.owner;
  document.querySelector('#design').textContent = data.themeLabel;
  document.querySelector('#model').textContent = data.file;
}

/* ---------------- 3D keycap, slow GitHub-style turntable ---------------- */

function renderKeycap(data) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 1000);
  camera.position.set(29, 25, 32);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  viewer.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xbdaaff, 0x140b26, 0.55));

  const keyLight = new THREE.DirectionalLight(0xffffff, 2.15);
  keyLight.position.set(20, 30, 25);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xd2c6ff, 2.4);
  rimLight.position.set(-26, 3, -30);
  scene.add(rimLight);

  const rimLight2 = new THREE.DirectionalLight(0xc2dcff, 1.3);
  rimLight2.position.set(26, 2, -24);
  scene.add(rimLight2);

  const fillLight = new THREE.DirectionalLight(0xa98cff, 1.9);
  fillLight.position.set(-22, 4, 18);
  scene.add(fillLight);

  scene.environment = studioEnvironment(renderer);

  const pivot = new THREE.Group();
  scene.add(pivot);

  let modelRadius = null;
  let viewportWidth = 0;
  let viewportHeight = 0;

  new STLLoader().load(
    `/out/${encodeURIComponent(data.file)}?t=${Date.now()}`,
    (geometry) => {
      colorGeometry(geometry, data.capColor, data.legendColor);
      geometry.computeBoundingBox();
      const center = new THREE.Vector3();
      geometry.boundingBox.getCenter(center);
      geometry.translate(-center.x, -center.y, -center.z);
      geometry.computeBoundingSphere();
      modelRadius = geometry.boundingSphere.radius;

      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.52,
          metalness: 0.04,
          envMapIntensity: 0.35,
          flatShading: true,
        }),
      );
      mesh.rotation.x = -Math.PI / 2;
      pivot.add(mesh);
      frame();
      status.remove();
    },
    undefined,
    (error) => {
      status.textContent = `Could not load the STL: ${error.message}`;
    },
  );

  function frame() {
    if (!modelRadius) return;
    const verticalFov = THREE.MathUtils.degToRad(camera.fov);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect);
    const limitingFov = Math.min(verticalFov, horizontalFov);
    const distance = (modelRadius / Math.sin(limitingFov / 2)) * 1.5;
    camera.position.setLength(distance);
    camera.near = Math.max(0.1, distance - modelRadius * 2);
    camera.far = distance + modelRadius * 4;
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }

  function resize() {
    const { clientWidth, clientHeight } = viewer;
    if (clientWidth === viewportWidth && clientHeight === viewportHeight) return;
    viewportWidth = clientWidth;
    viewportHeight = clientHeight;
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    frame();
  }

  const slowSpin = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastFrame = performance.now();

  (function animate(now = performance.now()) {
    resize();
    if (slowSpin) pivot.rotation.y += ((now - lastFrame) / 1000) * 0.42;
    lastFrame = now;
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  })();
}

function studioEnvironment(renderer) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 32);
  g.addColorStop(0.0, '#cbb8ff');
  g.addColorStop(0.45, '#4c3a7a');
  g.addColorStop(0.75, '#191030');
  g.addColorStop(1.0, '#07040f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(tex).texture;
  pmrem.dispose();
  tex.dispose();
  return env;
}

function colorGeometry(geometry, capColor, legendColor) {
  const positions = geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);
  const cap = new THREE.Color(capColor);
  const legend = new THREE.Color(legendColor);
  const dishRadius = 22;
  const dishCenterZ = 9 + dishRadius - 0.9;

  for (let i = 0; i < positions.count; i += 3) {
    const x = (positions.getX(i) + positions.getX(i + 1) + positions.getX(i + 2)) / 3;
    const y = (positions.getY(i) + positions.getY(i + 1) + positions.getY(i + 2)) / 3;
    const z = (positions.getZ(i) + positions.getZ(i + 1) + positions.getZ(i + 2)) / 3;
    const surfaceZ = dishCenterZ - Math.sqrt(Math.max(0, dishRadius ** 2 - x ** 2 - y ** 2));
    const isLegend = Math.abs(x) < 5.5 && Math.abs(y) < 5.5 && z > surfaceZ + 0.12;
    const color = isLegend ? legend : cap;
    for (let vertex = 0; vertex < 3; vertex += 1) {
      colors.set([color.r, color.g, color.b], (i + vertex) * 3);
    }
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/* ---------------- Mona ---------------- */

function say(who, text) {
  const bubble = document.createElement('p');
  bubble.className = `bubble bubble-${who}`;
  bubble.textContent = text;
  log.appendChild(bubble);
  log.scrollTop = log.scrollHeight;
  return bubble;
}

// Mona's video has a transparent background and is only ~2.3s, so it plays as a
// reaction rather than a loop: once on load, and again whenever she speaks.
function react() {
  if (!monaVideo) return;
  monaVideo.currentTime = 0;
  const played = monaVideo.play();
  if (played && typeof played.catch === 'function') played.catch(() => {});
}
monaVideo.addEventListener('click', react);
monaVideo.addEventListener('loadeddata', react, { once: true });

const agent = await fetch('/agent/status', { cache: 'no-store' })
  .then((response) => (response.ok ? response.json() : { available: false }))
  .catch(() => ({ available: false }));

const owner = state ? state.owner : 'friend';

if (agent.available) {
  monaState.textContent = 'live';
  monaState.dataset.state = 'live';
  cta.hidden = true;
  say('mona', `Hey ${owner}. I'm running as a real agent inside this canvas. Tell me what to change — the legend, the theme, the colours — and I'll rebuild your cap.`);
} else {
  monaState.textContent = 'preview';
  say('mona', `Hi ${owner}, nice cap. I'm only a picture in this preview — my agent half needs the GitHub Copilot desktop app to run.`);
  say('mona', 'Install it, open this same page as a canvas, and I can actually redesign your keycap while you watch.');
}
react();

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = input.value.trim();
  if (!message) return;

  say('you', message);
  input.value = '';
  input.disabled = true;
  sendButton.disabled = true;

  try {
    if (!agent.available) {
      react();
      say('mona', "I can't run that here — this page is just a preview. Grab the GitHub Copilot app and I'll be a real agent on the other side.");
      return;
    }

    const thinking = say('mona', '...');
    const reply = await fetch('/agent/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    })
      .then((response) => response.json())
      .catch((error) => ({ error: error.message }));

    react();
    thinking.textContent = reply.error
      ? `Something went wrong: ${reply.error}`
      : reply.content || 'I did not get a reply that time. Try asking again.';
  } finally {
    input.disabled = false;
    sendButton.disabled = false;
    input.focus();
  }
});
