// Where every pixel of the templates is on the avatar, and on the flat view.
//
// The flat view shows the avatar unfolded: every side in its real shape and size,
// measured in Blender (make-net.py, which writes the files in NETS). So a round dot there
// is a round dot on the avatar, although the template's own squares are stretched to fit.
//
// There are two avatars, who wear the same picture on bodies of a different shape. One of
// them is in use at a time, see useBody. For that one this adds to what layout.js has:
//   side.faces   its triangles { uv, at, flat, normal }: corners on the template, the avatar and the flat view
//   side.bounds  its box on the flat view, { left, top, right, bottom }
//   zone.patches the template pixels each triangle colours, see patchesOf
//   zone.tiles   its triangles on the flat view, { face, flat, uv }: those of its side, cut off where it ends
//   zone.bounds  its box there
//   zone.edge    its outline there, a Path2D
//   zone.bends   the lines inside it where the avatar's body bends, a Path2D
//   kind.net     { size, labels } of the flat view
//   kind.hides   the pixels the flat view shows something else for, as [pixel, the one shown instead]
//
// A spot is a point on the garment: { x, y } on the flat view, { u, v } on the template,
// `at` on the avatar, its side and zone, the way it faces, and how far `off` the side it is.

import { BEND, KINDS, SIZE, trace } from './layout.js';

const NETS = { male: 'net.json', female: 'net-female.json' };
const nets = Object.fromEntries(await Promise.all(Object.entries(NETS).map(async ([who, file]) => {
  const response = await fetch(file, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${file} is missing`);
  return [who, await response.json()];
})));
export const BODIES = Object.keys(NETS);
export const SCALE = nets.male.scale; // flat view pixels for one avatar unit

const chunk = (list, n) => Array.from({ length: list.length / n }, (_, i) => list.slice(i * n, i * n + n));
export const mix = (points, [a, b, c]) => points[0].map((_, i) => points[0][i] * a + points[1][i] * b + points[2][i] * c);
const minus = (a, b) => a.map((n, i) => n - b[i]);
const cross = ([a, b, c], [d, e, f]) => [b * f - c * e, c * d - a * f, a * e - b * d];
const dot = (a, b) => a.reduce((sum, n, i) => sum + n * b[i], 0);
const area = ([[ax, ay], [bx, by], [cx, cy]]) => (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

export function boxOf(points) {
  const [xs, ys] = [0, 1].map((i) => points.map((p) => p[i]));
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

// How much each corner of a triangle counts at a point. All are 0 or more inside it.
export function weights([[ax, ay], [bx, by], [cx, cy]], x, y) {
  const whole = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  const b = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / whole;
  const c = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / whole;
  return [1 - b - c, b, c];
}

// The nearest point of a triangle, as { off: distance squared, w: weights }.
function nearest(triangle, x, y) {
  const w = weights(triangle, x, y);
  if (w[0] >= 0 && w[1] >= 0 && w[2] >= 0) return { off: 0, w };
  let best = null;
  for (let i = 0; i < 3; i++) {
    const [ax, ay] = triangle[i];
    const [bx, by] = triangle[(i + 1) % 3];
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    const off = (ax + dx * t - x) ** 2 + (ay + dy * t - y) ** 2;
    if (best && best.off <= off) continue;
    best = { off, w: [0, 0, 0] };
    best.w[i] = 1 - t;
    best.w[(i + 1) % 3] = t;
  }
  return best;
}

// ---- bodies --------------------------------------------------------------------

let body = null; // the one in use
const measured = new Map(); // body -> [[a kind, side or zone, what it has for that body], ...]
export const bodyNow = () => body;

export function useBody(who) {
  if (who === body) return;
  body = who;
  if (!measured.has(who)) measured.set(who, measure(nets[who]));
  for (const [thing, own] of measured.get(who)) Object.assign(thing, own);
}

// Runs something with another body in use, then goes back.
export function asOn(who, run) {
  const before = body;
  useBody(who);
  try {
    return run();
  } finally {
    useBody(before);
  }
}

function measure(data) {
  layTriangles(data);
  findPixels();
  drawOutlines();
  setMeasures();
  const pick = (thing, ...names) => [thing, Object.fromEntries(names.map((name) => [name, thing[name]]))];
  return Object.values(KINDS).flatMap((kind) => [
    pick(kind, 'net', 'hides', 'height'),
    ...kind.sides.map((side) => pick(side, 'faces', 'bounds', 'across', 'down', 'cap')),
    ...kind.zones.map((zone) => pick(zone, 'patches', 'tiles', 'edge', 'bends', 'bounds')),
  ]);
}

// Where a place on the flat view of one body is on that of another. Both have the same
// triangles, in the same order. grow: how much bigger that side is there.
export function carry(kind, { on, x, y }, from, to) {
  const [own, other] = [from, to].map((who) => asOn(who, () => sideOf(kind, on).faces));
  let best = null;
  own.forEach(({ flat }, i) => {
    const near = nearest(flat, x, y);
    if (!best || near.off < best.off) best = { ...near, i };
  });
  const space = (faces) => faces.reduce((sum, { flat }) => sum + Math.abs(area(flat)), 0);
  const grow = Math.sqrt(space(other) / space(own));
  const [[ax, ay], [bx, by]] = [own, other].map((faces) => mix(faces[best.i].flat, best.w));
  return { x: bx + (x - ax) * grow, y: by + (y - ay) * grow, grow };
}

// ---- the triangles -----------------------------------------------------------

function layTriangles(data) {
  for (const [name, kind] of Object.entries(KINDS)) {
    const { size, labels, parts } = data[name];
    kind.net = { size, labels };
    for (const side of kind.sides) {
      side.faces = parts[side.part].filter(([on]) => on === side.side).map(([, ...n]) => {
        const at = chunk(n.slice(6, 15), 3);
        const normal = cross(minus(at[1], at[0]), minus(at[2], at[0]));
        const long = Math.hypot(...normal);
        return { uv: chunk(n.slice(0, 6), 2), at, flat: n.length > 15 ? chunk(n.slice(15), 2) : null, normal: normal.map((c) => c / long), space: long / 2 };
      }).filter((face) => face.space > 1e-9 && Math.abs(area(face.uv)) > 1e-6);
      const points = side.faces.flatMap((f) => f.flat ?? []);
      side.bounds = points.length ? boxOf(points) : null;
    }
  }
}
export const sideOf = (kind, id) => KINDS[kind].sides.find((s) => s.id === id);

// ---- the pixels --------------------------------------------------------------

const scratch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
scratch.canvas.width = scratch.canvas.height = SIZE;

// Which pixels are inside shapes: inside[k * 4 + 3] is not 0, counting k row by row in their box.
function maskOf(shapes) {
  scratch.clearRect(0, 0, SIZE, SIZE);
  trace(scratch, shapes);
  scratch.fill('evenodd');
  const [xs, ys] = [0, 1].map((i) => shapes.flat().map((p) => p[i]));
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  return { left, top, width, height, inside: scratch.getImageData(left, top, width, height).data };
}

// Shares out the pixels of a zone among the triangles of its side. Pixels beside them,
// in the unused rim of the square, go with the nearest one, so that no bare skin
// shines through at the edges. Each patch has for its pixels, one after the other:
// their index in the picture, their place on the avatar (at) and on the flat view (flat).
function patchesOf(zone) {
  const { left, top, width, height, inside } = maskOf(zone.shapes);

  const { faces } = zone.on;
  const lists = faces.map(() => []);
  const add = (face, x, y, w) => lists[face].push([(top + y) * SIZE + left + x, ...mix(faces[face].at, w), ...(faces[face].flat ? mix(faces[face].flat, w) : [0, 0])]);
  const taken = new Uint8Array(width * height);
  faces.forEach(({ uv }, i) => {
    const range = (axis, from, size) => {
      const list = uv.map((p) => p[axis] - from);
      return [Math.max(0, Math.floor(Math.min(...list))), Math.min(size - 1, Math.ceil(Math.max(...list)))];
    };
    const [x0, x1] = range(0, left, width);
    const [y0, y1] = range(1, top, height);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const k = y * width + x;
        if (taken[k] || !inside[k * 4 + 3]) continue;
        const w = weights(uv, left + x + 0.5, top + y + 0.5);
        if (w[0] < 0 || w[1] < 0 || w[2] < 0) continue;
        taken[k] = 1;
        add(i, x, y, w);
      }
    }
  });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const k = y * width + x;
      if (taken[k] || !inside[k * 4 + 3]) continue;
      let best = null;
      faces.forEach(({ uv }, i) => {
        const near = nearest(uv, left + x + 0.5, top + y + 0.5);
        if (!best || near.off < best.off) best = { ...near, i };
      });
      add(best.i, x, y, best.w);
    }
  }

  return faces.map((face, i) => {
    const list = lists[i];
    if (!list.length) return null;
    const column = (type, from, size) => type.from(list.flatMap((p) => p.slice(from, from + size)));
    const at = column(Float32Array, 1, 3);
    const middle = [0, 1, 2].map((axis) => mean(list.map((p) => p[1 + axis])));
    const origin = weights(face.uv, 0, 0);
    const perPixel = [weights(face.uv, 1, 0), weights(face.uv, 0, 1)].map((w) => minus(w, origin)); // one to the right, one down
    const slope = (points) => perPixel.map((w) => mix(points, w));
    return {
      face,
      index: column(Uint32Array, 0, 1),
      at,
      flat: column(Float32Array, 4, 2),
      middle,
      reach: Math.max(...list.map((p) => Math.hypot(p[1] - middle[0], p[2] - middle[1], p[3] - middle[2]))),
      sharp: Math.sqrt(Math.abs(area(face.uv)) / 2 / face.space), // pixels in one avatar unit
      flatStep: slope(face.flat ?? [[0, 0], [0, 0], [0, 0]]), // how far one pixel is on the flat view
      atStep: slope(face.at), // and on the avatar
    };
  }).filter(Boolean);
}

// The same place in another picture of a side: from the template (uv) to the flat view, or back.
function across(side, from, to, x, y) {
  let best = null;
  for (const face of side.faces) {
    const near = nearest(face[from], x, y);
    if (!best || near.off < best.off) best = { ...near, face };
  }
  return mix(best.face[to], best.w);
}

function findPixels() {
  for (const [name, { covers = [], zones }] of Object.entries(KINDS)) {
    for (const zone of zones) zone.patches = patchesOf(zone);
    KINDS[name].hides = covers.flatMap(({ on, shape, shift }) => {
      const side = sideOf(name, on);
      const { left, top, width, inside } = maskOf([shape]);
      return Array.from({ length: inside.length / 4 }, (_, k) => {
        if (!inside[k * 4 + 3]) return null;
        const [px, py] = [left + (k % width), top + Math.floor(k / width)];
        const [x, y] = across(side, 'uv', 'flat', px + 0.5, py + 0.5);
        const [u, v] = across(side, 'flat', 'uv', x + shift, y);
        return [py * SIZE + px, Math.floor(v) * SIZE + Math.floor(u)];
      }).filter(Boolean);
    });
  }
}

// ---- outlines ------------------------------------------------------------------

// The part of a triangle between two heights of the template, as its corners { uv, flat }.
function slice({ uv, flat }, from, until) {
  let points = uv.map((p, i) => ({ uv: p, flat: flat[i] }));
  for (const [line, sign] of [[from, 1], [until, -1]]) {
    points = points.flatMap((a, i) => {
      const b = points[(i + 1) % points.length];
      const [da, db] = [(a.uv[1] - line) * sign, (b.uv[1] - line) * sign];
      const between = (p, q) => p.map((n, k) => n + ((q[k] - n) * da) / (da - db));
      const out = da >= 0 ? [a] : [];
      if (da * db < 0) out.push({ uv: between(a.uv, b.uv), flat: between(a.flat, b.flat) });
      return out;
    });
  }
  return points;
}

const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.7;
const FLAT = Math.cos((BEND * Math.PI) / 180);
function drawOutlines() {
  for (const side of Object.values(KINDS).flatMap((kind) => kind.sides)) {
    let from = 0;
    for (const zone of side.zones) {
      Object.assign(zone, { tiles: [], edge: new Path2D(), bends: new Path2D() });
      const line = (path, a, b) => { path.moveTo(...a); path.lineTo(...b); };
      const single = []; // edges that only one triangle has
      const until = zone.until ?? SIZE;
      for (const face of side.hidden ? [] : side.faces) {
        const points = slice(face, from, until);
        for (let i = 2; i < points.length; i++) {
          const three = [points[0], points[i - 1], points[i]];
          const tile = { face, flat: three.map((p) => p.flat), uv: three.map((p) => p.uv) };
          if (Math.abs(area(tile.flat)) > 1e-3) zone.tiles.push(tile);
        }
        points.forEach(({ flat: a }, i) => {
          const { flat: b } = points[(i + 1) % points.length];
          if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.3) return;
          const twin = single.findIndex(({ p, q }) => same(p, b) && same(q, a));
          if (twin < 0) { single.push({ p: a, q: b, normal: face.normal }); return; }
          const [{ normal }] = single.splice(twin, 1);
          if (dot(normal, face.normal) < FLAT) line(zone.bends, a, b);
        });
      }
      for (const { p, q } of single) line(zone.edge, p, q);
      zone.bounds = zone.tiles.length ? boxOf(zone.tiles.flatMap((tile) => tile.flat)) : null;
      from = until;
    }
  }
}

// ---- spots ---------------------------------------------------------------------

function spotIn(side, face, x, y, off, zone) {
  const w = weights(face.flat, x, y); // goes on past the triangle's edges
  const [u, v] = mix(face.uv, w);
  return { x, y, off, side, u, v, at: mix(face.at, w), normal: face.normal, zone: zone ?? side.zones.find((z) => v < (z.until ?? Infinity)) };
}

// The spot at a point of the flat view, on one of the zones. Beside them it belongs to the nearest.
export function spotAt(zones, x, y) {
  let best = null;
  for (const zone of zones) {
    for (const { face, flat } of zone.tiles) {
      const { off } = nearest(flat, x, y);
      if (!best || off < best.off) best = { off, zone, face };
      if (!off) break;
    }
    if (best && !best.off) break;
  }
  return spotIn(best.zone.on, best.face, x, y, Math.sqrt(best.off), best.zone);
}

// The spot at a pixel of the template, on a part of the avatar: some parts share pixels.
export function spotOn(kind, part, u, v) {
  let best = null;
  for (const side of KINDS[kind].sides) {
    if (part && side.part !== part) continue;
    for (const face of side.faces) {
      if (!face.flat) continue;
      const near = nearest(face.uv, u, v);
      if (!best || near.off < best.off) best = { ...near, side, face };
    }
  }
  if (!best) return null;
  return { ...spotIn(best.side, best.face, ...mix(best.face.flat, best.w), 0), stretch: Math.sqrt(Math.abs(area(best.face.uv) / area(best.face.flat))) };
}

// The zones a brush on a part can reach.
const reaches = new Map();
export function zonesNear(kind, part) {
  if (!reaches.has(part)) {
    const { zones, touching = [] } = KINDS[kind];
    const parts = [part, ...touching.filter((pair) => pair.includes(part)).flat()];
    reaches.set(part, zones.filter((z) => parts.includes(z.on.part)));
  }
  return reaches.get(part);
}

// ---- going round corners ---------------------------------------------------------
// For pictures and text: where a point of one side would lie on the flat view if its
// side were folded flat against another one, along the edge they share.
// A fold is { map(x, y) -> [x, y], turn: how directions turn, as [cos, sin] }.

const nameOf = (point) => point.map((n) => Math.round(n * 1000)).join();
const turned = ([x, y], [cos, sin]) => [x * cos - y * sin, x * sin + y * cos];

function hinge(from, to) { // from one side onto the other
  const places = new Map(to.faces.flatMap((f) => f.at.map((p, i) => [nameOf(p), f.flat?.[i]])));
  const shared = new Map();
  for (const f of from.faces) f.at.forEach((p, i) => { if (f.flat && places.get(nameOf(p))) shared.set(nameOf(p), [f.flat[i], places.get(nameOf(p))]); });
  const pairs = [...shared.values()];
  if (pairs.length < 2) return null;

  // Along the shared edge, from its one end to its other, and square to it.
  let ends = null;
  for (const p of pairs) for (const q of pairs) {
    const long = Math.hypot(p[0][0] - q[0][0], p[0][1] - q[0][1]);
    if (!ends || long > ends.long) ends = { long, p, q };
  }
  const axes = [0, 1].map((k) => {
    const [a, b] = [ends.p[k], ends.q[k]];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { a, c: (b[0] - a[0]) / long, s: (b[1] - a[1]) / long };
  });
  const measure = ({ a, c, s }, [x, y]) => [(x - a[0]) * c + (y - a[1]) * s, -(x - a[0]) * s + (y - a[1]) * c];
  const steps = pairs.map(([p, q]) => [...measure(axes[0], p), ...measure(axes[1], q)]).sort((p, q) => p[0] - q[0]);
  const map = (x, y) => {
    const [along, out] = measure(axes[0], [x, y]);
    let i = 1;
    while (i < steps.length - 1 && steps[i][0] < along) i++;
    const [p, q] = [steps[i - 1], steps[i]];
    const t = Math.min(1, Math.max(0, (along - p[0]) / (q[0] - p[0] || 1)));
    const past = along - p[0] - (q[0] - p[0]) * t; // beyond the ends it goes straight on
    const on = (k) => p[k] + (q[k] - p[k]) * t;
    const [a2, o2] = [on(2) + past, on(3) + out - on(1)];
    const { a, c, s } = axes[1];
    return [a[0] + a2 * c - o2 * s, a[1] + a2 * s + o2 * c];
  };
  const [f, t] = axes;
  return { map, turn: [t.c * f.c + t.s * f.s, t.s * f.c - t.c * f.s] };
}

// Sides of two parts that lie in one plane, such as the fronts of the pelvis and the legs.
function beside(from, to) {
  if (from.side !== to.side || !['front', 'back'].includes(from.side)) return null;
  const place = (side) => [0, 1].map((k) => mean(side.faces.flatMap((f) => f.flat.map((p, i) => (
    p[k] - (k ? -f.at[i][1] : f.at[i][0] * (side.side === 'back' ? -1 : 1)) * SCALE)))));
  const [a, b] = [place(from), place(to)];
  return { map: (x, y) => [x + b[0] - a[0], y + b[1] - a[1]], turn: [1, 0] };
}

const folds = new Map(); // by a side's triangles, as every body has its own
function neighbours(kind, side) {
  if (!folds.has(side.faces)) {
    const { sides, touching = [] } = KINDS[kind];
    folds.set(side.faces, sides.flatMap((other) => {
      if (other === side || !other.bounds || !side.bounds) return [];
      const joined = other.part === side.part ? hinge(other, side)
        : touching.some((pair) => pair.includes(side.part) && pair.includes(other.part)) ? beside(other, side) : null;
      return joined ? [{ other, ...joined }] : [];
    }));
  }
  return folds.get(side.faces);
}

// Every side that something on `side` can reach round the corners, with the folds that
// lead there: Map of side -> folds. The far side of a limb can be reached both ways.
const routes = new Map();
export function around(kind, side) {
  if (!routes.has(side.faces)) {
    const near = neighbours(kind, side);
    const found = new Map([[side, [{ map: (x, y) => [x, y], turn: [1, 0] }]]]);
    for (const { other, map, turn } of near) found.set(other, [{ map, turn }]);
    const far = new Map();
    for (const first of near) {
      for (const next of neighbours(kind, first.other)) {
        if (found.has(next.other)) continue;
        far.set(next.other, [...far.get(next.other) ?? [], { map: (x, y) => first.map(...next.map(x, y)), turn: turned(next.turn, first.turn) }]);
      }
    }
    routes.set(side.faces, new Map([...found, ...far]));
  }
  return routes.get(side.faces);
}

// ---- measuring patterns ------------------------------------------------------------
// side.across: the middle of the side, which bars and checks are counted from.
// side.down:   add it to y on the flat view to get how far down the garment that is. Tops
//              and undersides go on counting where the front stops.
// side.cap:    whether it is one of those. On the other sides the height itself is exact.
// kind.height: the avatar's height at the top of the garment.

function setMeasures() {
  for (const [name, kind] of Object.entries(KINDS)) {
    kind.height = Math.max(...kind.sides.flatMap((s) => (s.side === 'top' ? [] : s.faces.flatMap((f) => f.at.map((p) => p[1])))));
    for (const side of kind.sides) {
      if (!side.bounds) continue;
      const front = sideOf(name, `${side.part} front`);
      side.cap = ['top', 'bottom', 'underneath'].includes(side.side);
      const { left, right } = (side.cap ? front : side).bounds;
      side.across = (left + right) / 2;
      const seam = new Set(front.faces.flatMap((f) => f.at.map(nameOf)));
      side.down = mean(side.faces.flatMap((f) => f.at.flatMap((p, i) => (!side.cap || seam.has(nameOf(p)) ? [(kind.height - p[1]) * SCALE - f.flat[i][1]] : []))));
    }
  }
}
export const facing = (a, b) => dot(a, b);

// Evenly spread middles for a pattern of dots over a part, as [{ at, normal }]. gap is in
// flat view pixels. Where two sides meet, those that would run into each other are left out.
const ORDER = ['front', 'back', 'outer', 'left side', 'right side', 'inner', 'top', 'bottom', 'underneath'];
export function spread(kind, part, gap) {
  const middles = [];
  const sides = KINDS[kind].sides.filter((s) => s.part === part && s.bounds).sort((a, b) => ORDER.indexOf(a.side) - ORDER.indexOf(b.side));
  for (const { faces, bounds, across, down } of sides) {
    const before = middles.length; // dots on one side are never too close to each other
    const high = gap * 0.87;
    for (let row = Math.floor((bounds.top + down) / high); (row + 0.5) * high - down < bounds.bottom; row++) {
      const y = (row + 0.5) * high - down;
      const shift = row & 1 ? 0.5 : 0;
      for (let column = Math.floor((bounds.left - across) / gap) - 1; across + column * gap < bounds.right; column++) {
        const x = across + (column + shift) * gap;
        const face = faces.find((f) => weights(f.flat, x, y).every((w) => w >= 0));
        if (!face) continue;
        const at = mix(face.at, weights(face.flat, x, y));
        const free = middles.every((m, i) => i >= before || Math.hypot(...minus(m.at, at)) * SCALE > gap * 0.62);
        if (free) middles.push({ at, normal: face.normal });
      }
    }
  }
  return middles;
}
