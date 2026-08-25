const jscad = require('@jscad/modeling');
const { cuboid, cylinder, sphere, roundedCuboid } = jscad.primitives;
const { subtract, union, intersect } = jscad.booleans;
const { translate, rotateZ, scale } = jscad.transforms;
const { hull } = jscad.hulls;
const { extrudeLinear } = jscad.extrusions;
const { circle, rectangle, polygon, roundedRectangle } = jscad.primitives;

// Thin extruded plate with rounded corners — hull fodder for the tapered shell.
function plate(size, radius, thickness = 0.6) {
  return extrudeLinear(
    { height: thickness },
    roundedRectangle({ size: [size, size], roundRadius: radius, segments: 32 })
  );
}

// --- Cherry MX 1U keycap dimensions (mm) ---
const BASE = 18.0;
const TOP = 12.6;
const HEIGHT = 9.0;
const WALL = 1.4;
const DISH_R = 22.0;

// Tapered keycap shell: hull between a wide base plate and a narrow top plate.
function shell() {
  return hull(plate(BASE, 1.2), translate([0, 0, HEIGHT], plate(TOP, 1.6)));
}

// Spherical dish scooped out of the top face.
function dish() {
  return translate(
    [0, 0, HEIGHT + DISH_R - 0.9],
    sphere({ radius: DISH_R, segments: 48 })
  );
}

// Hollow underside so it can actually be printed and seated on a switch.
function cavity() {
  const inner = hull(
    plate(BASE - WALL * 2, 1.0),
    translate([0, 0, HEIGHT - 1.9], plate(TOP - WALL * 2, 1.2))
  );
  return translate([0, 0, -0.4], inner);
}

// Cherry MX cross stem.
function stem() {
  const post = cylinder({ radius: 2.75, height: 4.0, segments: 36 });
  const crossA = cuboid({ size: [4.1, 1.35, 4.2] });
  const crossB = cuboid({ size: [1.35, 4.1, 4.2] });
  return translate([0, 0, 2.0], subtract(post, union(crossA, crossB)));
}

// ---------- Motifs (2D, extruded then embossed on the dished top) ----------

function duckMotif() {
  const body = scale([1.2, 1.0], circle({ radius: 2.1, segments: 48 }));
  const head = translate([1.5, 2.2], circle({ radius: 1.3, segments: 40 }));
  const beak = translate([2.8, 2.0], polygon({
    points: [[0, -0.62], [1.9, 0.05], [0, 0.62]],
  }));
  const tail = translate([-2.5, 0.8], polygon({
    points: [[0, -0.8], [1.4, -0.45], [0, 0.95]],
  }));
  return translate([-0.6, -0.8], union(body, head, beak, tail));
}

function rippleMotif() {
  // Flowing wave bands echoing the Universe wallpaper ripples.
  const bands = [];
  for (let i = 0; i < 4; i++) {
    const y = -3.2 + i * 2.1;
    const seg = [];
    for (let x = -4.4; x <= 4.4; x += 0.55) {
      seg.push(translate(
        [x, y + Math.sin(x * 0.85 + i * 0.7) * 0.9],
        circle({ radius: 0.46, segments: 18 })
      ));
    }
    bands.push(union(...seg));
  }
  return union(...bands);
}

function constellationMotif() {
  const stars = [
    [-3.0, 2.4, 0.85], [0.2, 3.1, 0.6], [3.0, 1.7, 0.95],
    [-1.9, -0.6, 0.62], [1.5, -1.1, 0.8], [-3.2, -2.7, 0.58],
    [0.5, -3.1, 0.72], [3.2, -2.2, 0.55],
  ].map(([x, y, r]) => translate([x, y], circle({ radius: r, segments: 26 })));

  const links = [[0, 1], [1, 2], [1, 3], [3, 4], [4, 6], [3, 5], [4, 7]];
  const pts = [[-3.0, 2.4], [0.2, 3.1], [3.0, 1.7], [-1.9, -0.6], [1.5, -1.1], [-3.2, -2.7], [0.5, -3.1], [3.2, -2.2]];
  const lines = links.map(([a, b]) => {
    const [x1, y1] = pts[a], [x2, y2] = pts[b];
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    return translate([(x1 + x2) / 2, (y1 + y2) / 2],
      rotateZ(Math.atan2(dy, dx), rectangle({ size: [len, 0.24] })));
  });
  return union(...stars, ...lines);
}

// Extra curated motifs. These are the tasteful additions Mona may pick from
// beyond the three themes. They stay inside the ~11mm legend clip and are built
// from the same primitives as the originals so they emboss and print cleanly.

function boltShape() {
  // Two overlapping convex strokes make a robust, printable zig-zag bolt.
  const upper = polygon({ points: [[1.5, 3.2], [0.3, 3.2], [-1.5, 0.3], [-0.3, 0.3]] });
  const lower = polygon({ points: [[-1.1, 0.9], [0.5, 0.9], [1.6, -3.4]] });
  return union(upper, lower);
}

function boltMotif() {
  // "Some" thunder bolts: one bold strike plus a smaller spark beside it.
  const main = translate([-1.3, 0], boltShape());
  const spark = translate([2.6, 1.1], scale([0.55, 0.55], boltShape()));
  return union(main, spark);
}

function heartMotif() {
  const lobe = 1.7;
  const left = translate([-1.3, 1.2], circle({ radius: lobe, segments: 40 }));
  const right = translate([1.3, 1.2], circle({ radius: lobe, segments: 40 }));
  const point = polygon({ points: [[-2.9, 1.4], [2.9, 1.4], [0, -3.3]] });
  return union(left, right, point);
}

function sparkleMotif() {
  // A four-point star plus two small twinkles.
  const star = (s, dx, dy) => translate([dx, dy], scale([s, s], polygon({
    points: [[0, 3.4], [0.9, 0.9], [3.4, 0], [0.9, -0.9], [0, -3.4], [-0.9, -0.9], [-3.4, 0], [-0.9, 0.9]],
  })));
  return union(star(1.0, -0.6, -0.2), star(0.42, 2.8, 2.1), star(0.34, -2.9, 1.9));
}

const MOTIFS = {
  duck: duckMotif,
  ripple: rippleMotif,
  constellation: constellationMotif,
  bolt: boltMotif,
  heart: heartMotif,
  sparkle: sparkleMotif,
};

// Curated palette of motif ids the agent may choose from.
const MOTIF_NAMES = Object.keys(MOTIFS);

const EMBOSS = 0.75;

// The emboss is the thin spherical shell sitting just proud of the dish
// surface, clipped to the motif footprint. Building it this way makes the
// legend follow the scoop instead of poking through it.
function legend(motif) {
  const fn = MOTIFS[motif] || duckMotif;
  const column = translate([0, 0, HEIGHT - 4], extrudeLinear({ height: 8 }, fn()));
  const raised = translate([0, 0, EMBOSS], dish());
  // Clip to the top face so the emboss can never spill onto the chamfer.
  const face = translate([0, 0, HEIGHT - 6], extrudeLinear({ height: 12 },
    roundedRectangle({ size: [TOP - 1.6, TOP - 1.6], roundRadius: 1.2, segments: 32 })));
  return intersect(column, subtract(dish(), raised), face);
}

/**
 * Build one keycap.
 * @param {{motif:string}} opts
 */
function keycap(opts = {}) {
  const motif = opts.motif || 'duck';
  const body = subtract(shell(), dish(), cavity());
  const emboss = legend(motif);
  return union(body, emboss, stem());
}

module.exports = { keycap, MOTIFS, MOTIF_NAMES, BASE, TOP, HEIGHT };
