import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { STLLoader } from './vendor/STLLoader.js';

const viewer = document.querySelector('#viewer');
const status = document.querySelector('#status');
const title = document.querySelector('#title');
const description = document.querySelector('#description');

async function loadManifest() {
  const response = await fetch(`/out/manifest.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!response.ok) throw new Error('Run npm run build to generate the keycap manifest.');
  return response.json();
}

let manifest = await loadManifest();
let theme = manifest.themes[manifest.selectedTheme];
if (!theme) throw new Error(`The selected theme "${manifest.selectedTheme}" was not built.`);

function paintCopy() {
  document.documentElement.style.setProperty('--accent', theme.legendColor);
  title.textContent = `${manifest.owner}'s ${theme.label}`;
  description.textContent = theme.blurb;
}
paintCopy();

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 1000);
camera.position.set(29, 25, 32);
let modelRadius = null;
let viewportWidth = 0;
let viewportHeight = 0;

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
// Filmic tone mapping rolls off highlights instead of clipping them, which stops
// the bright caps blowing out to flat white under the rim lights.
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
viewer.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xbdaaff, 0x140b26, 0.55));

// Key light: front-top-right, defines the main form.
const keyLight = new THREE.DirectionalLight(0xffffff, 2.15);
keyLight.position.set(20, 30, 25);
scene.add(keyLight);

// Rim light: behind and above, aimed back at the camera. This is what gives a
// near-black cap a lit silhouette edge so it reads against a dark backdrop.
const rimLight = new THREE.DirectionalLight(0xd2c6ff, 2.4);
rimLight.position.set(-26, 3, -30);
scene.add(rimLight);

// Second rim from the opposite rear side, cool sky blue so it stays in the
// same cool family as the violet rim and never muddies a warm or dark cap.
const rimLight2 = new THREE.DirectionalLight(0xc2dcff, 1.3);
rimLight2.position.set(26, 2, -24);
scene.add(rimLight2);

// Fill: low, cool, opens up the shadow side without flattening the form.
const fillLight = new THREE.DirectionalLight(0xa98cff, 1.9);
fillLight.position.set(-22, 4, 18);
scene.add(fillLight);

// Procedural environment for image-based lighting. Generated from a canvas
// gradient so it needs no HDRI file and stays fully offline.
function studioEnvironment() {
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
scene.environment = studioEnvironment();

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0, 0);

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

let mesh = null;

function loadModel() {
  new STLLoader().load(
    `/out/${encodeURIComponent(theme.file)}?t=${Date.now()}`,
    (geometry) => {
      colorGeometry(geometry, theme.capColor, theme.legendColor);
      geometry.computeBoundingBox();
      const center = new THREE.Vector3();
      geometry.boundingBox.getCenter(center);
      geometry.translate(-center.x, -center.y, -center.z);
      geometry.computeBoundingSphere();
      modelRadius = geometry.boundingSphere.radius;

      const material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.52,
        metalness: 0.04,
        envMapIntensity: 0.35,
        flatShading: true,
      });
      if (mesh) {
        scene.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      mesh = new THREE.Mesh(geometry, material);
      mesh.rotation.x = -Math.PI / 2;
      scene.add(mesh);
      frameModel();
      if (status.parentNode) status.remove();
    },
    undefined,
    (error) => {
      status.textContent = `Could not load the STL: ${error.message}`;
    },
  );
}
loadModel();

// The preview server rebuilds when SKILL.md changes, then tells us to refresh.
// Reload in place so the participant keeps the angle they were looking at.
const events = new EventSource('/events');
events.onmessage = async (message) => {
  const event = JSON.parse(message.data);
  if (event.type === 'error') {
    status.textContent = event.message;
    viewer.appendChild(status);
    return;
  }
  manifest = await loadManifest();
  const next = manifest.themes[manifest.selectedTheme];
  if (!next) return;
  theme = next;
  paintCopy();
  loadModel();
};

function frameModel() {
  if (!modelRadius) return;

  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect);
  const limitingFov = Math.min(verticalFov, horizontalFov);
  const distance = (modelRadius / Math.sin(limitingFov / 2)) * 1.45;
  const direction = camera.position.clone().sub(controls.target).normalize();

  camera.position.copy(controls.target).addScaledVector(direction, distance);
  camera.near = Math.max(0.1, distance - modelRadius * 2);
  camera.far = distance + modelRadius * 4;
  camera.updateProjectionMatrix();
  controls.minDistance = modelRadius * 1.5;
  controls.maxDistance = distance * 3;
  controls.update();
}

function resize() {
  const { clientWidth, clientHeight } = viewer;
  if (clientWidth === viewportWidth && clientHeight === viewportHeight) return;

  viewportWidth = clientWidth;
  viewportHeight = clientHeight;
  renderer.setSize(clientWidth, clientHeight, false);
  camera.aspect = clientWidth / clientHeight;
  camera.updateProjectionMatrix();
  frameModel();
}

function animate() {
  resize();
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
animate();
