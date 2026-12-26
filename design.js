// One garment being made, in layers. Each has paint, with pictures and text lying on top.
// `worn` is the finished picture, exactly what gets saved and what the avatar wears.
// `art` is the same but keeps paint see-through, so that the template guide shows below it.
// `flat` is `art` with the few pixels that parts share tidied up for the flat view.
//
// Everything is worked out on the avatar's surface, pixel by pixel, so that it keeps its
// shape there and goes on round the corners. See net.js. The two avatars wear the same
// picture, so changing from one to the other never changes a design.

import { KINDS, SIZE, trace } from './layout.js';
import { SCALE, around, asOn, bodyNow, carry, facing, sideOf, spotOn, spread, zonesNear } from './net.js';

export function makeCanvas(w, h, forReading = false) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w));
  canvas.height = Math.max(1, Math.ceil(h));
  return [canvas, canvas.getContext('2d', { willReadFrequently: forReading })];
}

export function pixelsOf(image) {
  const [, ctx] = makeCanvas(SIZE, SIZE, true);
  if (image) ctx.drawImage(image, 0, 0, SIZE, SIZE);
  return ctx.getImageData(0, 0, SIZE, SIZE);
}

// A garment made elsewhere, the way BrickPlanet shows it: see-through paint is taken for solid.
function solid(picture) {
  const { data } = picture;
  for (let k = 3; k < data.length; k += 4) data[k] = data[k] > 1 ? 255 : 0; // 1 is bare, see compose
  return picture;
}

// Which pixels of the template the body wears, and the ones just around those, each with the
// nearest worn one: they get its colour, so that nothing else shows along the seams.
const RIM = 8;
const templates = {};
function templateOf(kind) {
  if (templates[kind]) return templates[kind];
  const [, ctx] = makeCanvas(SIZE, SIZE, true);
  for (const { shapes } of KINDS[kind].zones) {
    trace(ctx, shapes);
    ctx.fill('evenodd');
  }
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
  const worn = Uint8Array.from({ length: SIZE * SIZE }, (_, i) => (data[i * 4 + 3] > 127 ? 1 : 0));
  const nearest = Int32Array.from(worn, (is, i) => (is ? i : -1));
  const rim = [];
  let edge = [...nearest.keys()].filter((i) => worn[i]);
  for (let far = 0; far < RIM; far++) {
    const next = [];
    for (const i of edge) {
      const x = i % SIZE;
      for (const [to, inside] of [[i - 1, x > 0], [i + 1, x < SIZE - 1], [i - SIZE, i >= SIZE], [i + SIZE, i < SIZE * (SIZE - 1)]]) {
        if (!inside || nearest[to] >= 0) continue;
        nearest[to] = nearest[i];
        rim.push([to, nearest[i]]);
        next.push(to);
      }
    }
    edge = next;
  }
  return templates[kind] = { worn, rim };
}

const parse = (colour) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));

// Lays a colour over a pixel. alpha is 0 to 1; the colour is not yet multiplied by it.
function over(data, k, r, g, b, alpha) {
  const under = (data[k + 3] / 255) * (1 - alpha);
  const all = alpha + under;
  if (!all) return;
  data[k] = (r * alpha + data[k] * under) / all;
  data[k + 1] = (g * alpha + data[k + 1] * under) / all;
  data[k + 2] = (b * alpha + data[k + 2] * under) / all;
  data[k + 3] = all * 255;
}

// Lays a whole picture over another.
function cover(onto, picture, opacity) {
  const [to, from] = [onto.data, picture.data];
  const [toWhole, fromWhole] = [new Uint32Array(to.buffer), new Uint32Array(from.buffer)];
  for (let i = 0; i < fromWhole.length; i++) {
    const k = i * 4;
    if (!from[k + 3]) continue;
    if (from[k + 3] === 255 && opacity === 1) toWhole[i] = fromWhole[i];
    else over(to, k, from[k], from[k + 1], from[k + 2], (from[k + 3] / 255) * opacity);
  }
}

const LETTER = 160; // text is drawn this tall, then scaled, so it stays sharp
export function drawText({ text, font, colour, outline }) {
  const [, measure] = makeCanvas(1, 1);
  measure.font = `bold ${LETTER}px ${font}`;
  const lines = text.split('\n');
  const edge = outline ? LETTER * 0.09 : 0;
  const pad = edge + LETTER * 0.06;
  const width = Math.max(...lines.map((l) => measure.measureText(l).width), LETTER * 0.2);
  const [canvas, ctx] = makeCanvas(width + pad * 2, lines.length * LETTER * 1.1 + pad * 2);
  ctx.font = measure.font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  lines.forEach((line, i) => {
    const at = [line, canvas.width / 2, pad + LETTER * 1.1 * (i + 0.5)];
    if (outline) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = edge * 2;
      ctx.strokeText(...at);
    }
    ctx.fillStyle = colour;
    ctx.fillText(...at);
  });
  return canvas;
}

// Finds the pixels that a ball touches on its way over the avatar, from a to b, and calls
// each(pixel, how much of it is covered). ways are the directions the surface faces there:
// what faces away from them is on the far side of the limb, and is left alone.
function sweep(zones, a, b, ways, radius, each) {
  const [dx, dy, dz] = b.map((n, i) => n - a[i]);
  const long = dx * dx + dy * dy + dz * dz;
  const away = (x, y, z) => { // distance from the line
    const t = long ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / long)) : 0;
    return Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y, a[2] + dz * t - z);
  };
  for (const zone of zones) {
    for (const { face, index, at, middle, reach, sharp } of zone.patches) {
      if (away(...middle) > radius + reach + 0.01) continue;
      if (!ways.some((way) => facing(way, face.normal) > -0.3)) continue;
      for (let i = 0; i < index.length; i++) {
        const share = Math.min(1, 0.5 + (radius - away(at[i * 3], at[i * 3 + 1], at[i * 3 + 2])) * sharp);
        if (share > 0) each(index[i], share);
      }
    }
  }
}

// ---- patterns ----------------------------------------------------------------------
// Each says, for a point of a side, whether it has the second colour: x counts from the
// middle of the side, down from the top of the garment, so patterns line up all round.

const PATTERNS = {
  stripes: (x, down, size) => Math.floor(down / size) & 1,
  bars: (x, down, size) => Math.floor(x / size + 0.5) & 1,
  checks: (x, down, size) => (Math.floor(x / size + 0.5) + Math.floor(down / size)) & 1,
};

// From where to where on the avatar a fade goes, as heights. The pelvis fades along with the legs.
const fades = new Map();
function fadeOf(kind, zone) {
  const group = zone.group === 'Pelvis' ? 'Left leg' : zone.group;
  const key = `${bodyNow()} ${group}`;
  if (!fades.has(key)) {
    const heights = KINDS[kind].zones.filter((z) => z.group === group && !z.on.cap)
      .flatMap((z) => z.patches.flatMap((p) => [...p.at].filter((_, i) => i % 3 === 1)));
    fades.set(key, [heights.reduce((a, b) => Math.max(a, b)), heights.reduce((a, b) => Math.min(a, b))]);
  }
  return fades.get(key);
}

// ---- pictures and text ---------------------------------------------------------------

// A sticker's picture at about the size it is shown, as { data, width, height, fine }:
// fine is how many of its pixels go into one of the flat view. Made once for each size.
const shrunk = new WeakMap();
function sheetOf({ image, scale }) {
  const kept = shrunk.get(image);
  if (kept?.scale === scale) return kept;
  const fine = Math.min(2, 1400 / (Math.max(image.width, image.height) * scale));
  const [canvas, ctx] = makeCanvas(image.width * scale * fine, image.height * scale * fine, true);
  const { width, height } = canvas;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, width, height);
  const sheet = { scale, fine, width, height, data: ctx.getImageData(0, 0, width, height).data };
  shrunk.set(image, sheet);
  return sheet;
}

const prints = new WeakMap(); // image -> the last few prints made of it, see printOf

// Where a sticker's side is folded to, for every side it can show on.
const foldsOf = (kind, s) => (s.loose ? around(kind, sideOf(kind, s.on)) : new Map([[sideOf(kind, s.on), around(kind, sideOf(kind, s.on)).get(sideOf(kind, s.on))]]));

// A layer. stickers are its pictures and text:
// { id, type, image, body: the avatar it was placed on, on: the id of its side, x, y: its middle on
// that one's flat view, scale, turn, flip, loose, ... }
// where loose ones go on round the corners. shared says that undo steps have the same paint,
// so it must be copied before painting. version is a new number whenever a layer that is not
// being worked on may look different.
let versions = 0;
const STEPS = 50; // that undo can take back
const newLayer = (name, paint = new ImageData(SIZE, SIZE)) => (
  { id: crypto.randomUUID(), name, visible: true, opacity: 1, paint, stickers: [], shade: false, shared: false, version: ++versions });
const FIRST = 'Background';

export class Design {
  constructor(kind) {
    this.kind = kind;
    this.layers = [newLayer(FIRST)]; // from the bottom up
    this.active = this.layers[0].id; // the one being worked on
    this.stacks = {}; // the layers below and above it, each put together in one picture
    this.done = new ImageData(SIZE, SIZE); // all layers together
    [this.worn, this.wornCtx] = makeCanvas(SIZE, SIZE, true);
    [this.art, this.artCtx] = makeCanvas(SIZE, SIZE, true);
    [this.flat, this.flatCtx] = KINDS[kind].hides.length ? makeCanvas(SIZE, SIZE, true) : [this.art, this.artCtx];
    this.selected = null; // sticker id, on the active layer
    // Its name, and its file in the Shirts or Pants folder once saved. Undo steps share
    // this object, so undoing a change never forgets which file the design belongs to.
    this.sheet = { name: '', file: null, stamp: null };
    // Undo steps: what the design was like on the other side of each, with did: what it did.
    this.past = [];
    this.future = [];
    this.first = 'Start'; // what the design was like before the oldest of them
    this.changed = true;
  }

  get layer() { return this.layers.find((l) => l.id === this.active); }
  get stickers() { return this.layer.stickers; }
  set stickers(list) { this.layer.stickers = list; }

  // ---- undo ------------------------------------------------------------------

  snapshot() {
    for (const layer of this.layers) layer.shared = true;
    return { layers: this.layers.map((l) => ({ ...l, stickers: l.stickers.map((s) => ({ ...s })) })), active: this.active, sheet: this.sheet };
  }

  // The active layer's pixels, to paint on.
  pixels() {
    const { layer } = this;
    if (layer.shared) Object.assign(layer, { paint: new ImageData(layer.paint.data.slice(), SIZE), shared: false });
    layer.shade = false; // from now on it is the user's own
    return layer.paint.data;
  }

  // Call before every change that undo should take back. did says what it is, for the history.
  remember(did) {
    this.past.push({ ...this.snapshot(), did });
    if (this.past.length > STEPS) this.first = this.past.shift().did;
    this.future = [];
    this.stroke = null;
    this.changed = true;
  }

  step(from, to) {
    if (!from.length) return false;
    const { did, ...then } = from.pop();
    to.push({ ...this.snapshot(), did });
    Object.assign(this, then, { changed: true });
    if (!this.sticker) this.selected = null;
    return true;
  }
  undo() { return this.step(this.past, this.future); }
  redo() { return this.step(this.future, this.past); }

  // What was done, oldest first. The design is now as it was after number past.length.
  get history() { return [this.first, ...this.past.map((s) => s.did), ...this.future.map((s) => s.did).reverse()]; }
  jump(to) {
    while (this.past.length > to && this.undo());
    while (this.past.length < to && this.redo());
  }

  // ---- layers ----------------------------------------------------------------
  // Call remember() before all of these but activate().

  activate(id) {
    if (id === this.active) return;
    if (this.layer) this.layer.version = ++versions;
    this.active = id;
    this.selected = null;
  }

  // Puts a layer right above the active one, and goes on with it.
  insert(layer) {
    this.layers.splice(this.layers.indexOf(this.layer) + 1, 0, layer);
    this.activate(layer.id);
    this.changed = true;
  }

  addLayer() {
    let n = this.layers.length + 1;
    while (this.layers.some((l) => l.name === `Layer ${n}`)) n++;
    this.insert(newLayer(`Layer ${n}`));
  }

  // Lays ready-made shading over the design, as a layer of its own. The one being worked on
  // stays that, so paint goes below the shading. Shading that is still as it came makes way.
  shade(name, paint) {
    const old = this.layers.find((l) => l.shade && !l.stickers.length);
    if (old) Object.assign(old, { name, paint, shared: true, visible: true, version: ++versions });
    else this.layers.splice(this.layers.indexOf(this.layer) + 1, 0, { ...newLayer(name, paint), shade: true, shared: true });
    this.changed = true;
  }

  copyLayer() {
    const { layer } = this;
    layer.shared = true;
    this.insert({
      ...layer,
      id: crypto.randomUUID(),
      name: `${layer.name} copy`,
      version: ++versions,
      stickers: layer.stickers.map((s) => ({ ...s, id: crypto.randomUUID() })),
    });
  }

  removeLayer() {
    const at = this.layers.indexOf(this.layer);
    this.layers.splice(at, 1);
    this.activate(this.layers[Math.max(0, at - 1)].id);
    this.changed = true;
  }

  // by: how many places up, or below 0 down.
  moveLayer(by) {
    const at = this.layers.indexOf(this.layer);
    this.layers.splice(at + by, 0, ...this.layers.splice(at, 1));
    this.changed = true;
  }

  get canMerge() {
    const at = this.layers.indexOf(this.layer);
    return at > 0 && this.layer.visible && this.layers[at - 1].visible;
  }

  // Makes the active layer one with the layer below it.
  mergeDown() {
    const at = this.layers.indexOf(this.layer);
    const [lower, upper] = this.layers.slice(at - 1, at + 1);
    const paint = new ImageData(SIZE, SIZE);
    this.blend(paint, lower);
    const solid = upper.opacity === 1; // then its pictures and text can stay as they are, on top
    if (solid) cover(paint, upper.paint, 1);
    else this.blend(paint, upper);
    this.layers.splice(at - 1, 2, { ...lower, opacity: 1, paint, shared: false, shade: false, stickers: solid ? upper.stickers : [] });
    this.active = lower.id;
    if (!this.sticker) this.selected = null;
    this.changed = true;
  }

  // ---- painting --------------------------------------------------------------

  // One bit of a brush stroke, between two spots. The brush is a ball moved over the
  // avatar, so it is round everywhere and carries on round corners. zones keeps it inside
  // those. Call remember() before a new stroke.
  line(from, to, { size, colour, erase, zones, mirror }) {
    // How much of each pixel the whole stroke covers, and the paint from before it.
    this.stroke ??= { covered: new Uint8Array(SIZE * SIZE), before: this.layer.paint.data };
    const { covered, before } = this.stroke;
    const data = this.pixels();
    const [r, g, b] = parse(colour);

    for (const flip of mirror ? [1, -1] : [1]) {
      const other = (p) => [p[0] * flip, p[1], p[2]];
      const own = (zone) => (flip === 1 ? zone : zone.mirror);
      const within = zones ? zones.map(own) : zonesNear(this.kind, own(to.zone).on.part);
      sweep(within, other(from.at), other(to.at), [other(from.normal), other(to.normal)], size / 2 / SCALE, (n, share) => {
        if (share * 255 <= covered[n]) return;
        covered[n] = share * 255;
        const k = n * 4;
        for (let c = 0; c < 4; c++) data[k + c] = before[k + c];
        if (erase) data[k + 3] = before[k + 3] * (1 - share);
        else over(data, k, r, g, b, share);
      });
    }
    this.changed = true;
  }

  // pattern: solid, stripes, bars, checks, dots, fade or bare (no paint).
  fill(zones, { pattern, colour, second, size }) {
    const data = this.pixels();
    const one = parse(colour);
    const two = parse(second);
    const { height } = KINDS[this.kind];
    const third = [-1 / 3, 0, 1 / 3];
    for (const zone of zones) {
      const { across, down, side, cap } = zone.on;
      const [high, low] = pattern === 'fade' ? fadeOf(this.kind, zone) : [];
      const has = zone.on.bounds && PATTERNS[pattern];
      for (const { index, at, flat, flatStep: [fx, fy], atStep: [ax, ay] } of zone.patches) {
        for (let i = 0; i < index.length; i++) {
          let share = 0; // of the second colour
          if (pattern === 'fade') {
            share = side === 'top' ? 0 : side === 'bottom' ? 1 : Math.min(1, Math.max(0, (high - at[i * 3 + 1]) / (high - low)));
          } else if (has) { // nine points in each pixel, for smooth edges
            for (const h of third) for (const v of third) {
              const x = flat[i * 2] + fx[0] * h + fy[0] * v;
              const y = flat[i * 2 + 1] + fx[1] * h + fy[1] * v;
              const depth = cap ? y + down : (height - at[i * 3 + 1] - ax[1] * h - ay[1] * v) * SCALE;
              share += has(x - across, depth, size) / 9;
            }
          }
          const k = index[i] * 4;
          for (let c = 0; c < 3; c++) data[k + c] = one[c] + (two[c] - one[c]) * share;
          data[k + 3] = pattern === 'bare' ? 0 : 255;
        }
      }
    }
    if (pattern === 'dots') { // whole dots, that go on round the corners
      for (const part of new Set(zones.map((z) => z.on.part))) {
        const within = zones.filter((z) => z.on.part === part);
        for (const { at, normal } of spread(this.kind, part, size * 2)) {
          sweep(within, at, at, [normal], (size * 0.54) / SCALE, (n, share) => over(data, n * 4, ...two, share));
        }
      }
    }
    this.changed = true;
  }

  // Replaces the whole design, with a picture or with layers from unpack().
  replace({ image, layers = [newLayer(FIRST, solid(pixelsOf(image)))], active = layers[0].id }) {
    Object.assign(this, { layers, active, selected: null, changed: true });
  }

  // ---- pictures and text -----------------------------------------------------

  get sticker() { return this.stickers.find((s) => s.id === this.selected) ?? null; }

  add(sticker) {
    const s = { id: crypto.randomUUID(), body: bodyNow(), turn: 0, flip: false, loose: true, ...sticker };
    this.stickers.push(s);
    this.selected = s.id;
    this.layer.visible = true;
    this.changed = true;
    return s;
  }

  // A sticker with its place on the flat view of the avatar in use.
  here(s) {
    if (s.body === bodyNow()) return s;
    const { x, y, grow } = carry(this.kind, s, s.body, bodyNow());
    return { ...s, body: bodyNow(), x, y, scale: s.scale * grow };
  }

  // The same, for good. Call it before moving, resizing or turning one.
  settle(s) { return Object.assign(s, this.here(s)); }

  remove(sticker) {
    this.stickers = this.stickers.filter((s) => s !== sticker);
    this.selected = null;
    this.changed = true;
  }

  // Covers the whole side the sticker is on, such as with a fabric picture.
  cover(sticker) {
    const { left, right, top, bottom } = sideOf(this.kind, sticker.on).bounds;
    Object.assign(sticker, { body: bodyNow(), x: (left + right) / 2, y: (top + bottom) / 2, turn: 0, loose: false });
    sticker.scale = Math.max((right - left) / sticker.image.width, (bottom - top) / sticker.image.height);
    this.changed = true;
  }

  // Merges a sticker into the paint, so it can be painted over.
  flatten(sticker) {
    this.lay(this.pixels(), sticker);
    this.remove(sticker);
  }

  lay(data, s) {
    for (const [k, r, g, b, alpha] of this.printOf(s)) over(data, k, r, g, b, alpha);
  }

  // What a sticker colours, as [where in the pixels, red, green, blue, alpha]. Worked out
  // again only when it has moved or changed, so painting below it stays quick.
  printOf(s) {
    const key = [s.body, s.on, s.x, s.y, s.scale, s.turn, s.flip, s.loose].join();
    const kept = prints.get(s.image)?.get(key);
    if (kept) return kept;
    const print = asOn(s.body, () => this.press(s));
    prints.set(s.image, new Map([...[...prints.get(s.image) ?? []].slice(-3), [key, print]]));
    return print;
  }

  press(s) {
    const print = [];
    const { data: from, width, height, fine } = sheetOf(s);
    const [cos, sin] = [Math.cos(s.turn), Math.sin(s.turn)];
    const reach = Math.hypot(s.image.width, s.image.height) * s.scale / 2;
    const [r, g, b, a] = [0, 1, 2, 3];
    const sum = new Float64Array(4);
    const take = (x, y, part) => { // one pixel of the sticker's picture
      if (x < 0 || y < 0 || x >= width || y >= height || !part) return;
      const k = (y * width + x) * 4;
      const alpha = from[k + 3] * part;
      sum[r] += from[k] * alpha;
      sum[g] += from[k + 1] * alpha;
      sum[b] += from[k + 2] * alpha;
      sum[a] += alpha;
    };
    const sample = (dx, dy) => { // a point, measured on the flat view from the sticker's middle
      const x = (dx * cos + dy * sin) * fine * (s.flip ? -1 : 1) + width / 2 - 0.5;
      const y = (-dx * sin + dy * cos) * fine + height / 2 - 0.5;
      const [x0, y0] = [Math.floor(x), Math.floor(y)];
      const [px, py] = [x - x0, y - y0];
      take(x0, y0, (1 - px) * (1 - py));
      take(x0 + 1, y0, px * (1 - py));
      take(x0, y0 + 1, (1 - px) * py);
      take(x0 + 1, y0 + 1, px * py);
    };
    for (const [side, folds] of foldsOf(this.kind, s)) {
      for (const zone of side.zones) {
        for (const { face, index, flat, flatStep } of zone.patches) {
          const near = folds.some(({ map }) => face.flat.some(([x, y], i) => {
            const [x2, y2] = face.flat[(i + 1) % 3];
            const [mx, my] = map((x + x2) / 2, (y + y2) / 2);
            return Math.hypot(mx - s.x, my - s.y) < reach + Math.hypot(x - x2, y - y2) * 1.5 + 20;
          }));
          if (!near) continue;
          for (let i = 0; i < index.length; i++) {
            let best = null;
            for (const { map, turn } of folds) {
              const [x, y] = map(flat[i * 2], flat[i * 2 + 1]);
              const off = (x - s.x) ** 2 + (y - s.y) ** 2;
              if (!best || off < best.off) best = { off, dx: x - s.x, dy: y - s.y, turn };
            }
            if (best.off > (reach + 2) ** 2) continue;
            const [c, n] = best.turn;
            const [[hx, hy], [vx, vy]] = flatStep; // four points in each pixel, for smooth edges
            sum.fill(0);
            for (const h of [-0.25, 0.25]) for (const v of [-0.25, 0.25]) {
              const [ox, oy] = [hx * h + vx * v, hy * h + vy * v];
              sample(best.dx + ox * c - oy * n, best.dy + ox * n + oy * c);
            }
            if (sum[a]) print.push([index[i] * 4, sum[r] / sum[a], sum[g] / sum[a], sum[b] / sum[a], Math.min(1, sum[a] / 1020)]);
          }
        }
      }
    }
    return print;
  }

  // Where a point falls on a sticker, measured from its middle along its own sides.
  static local(s, x, y) {
    const dx = x - s.x;
    const dy = y - s.y;
    return [dx * Math.cos(s.turn) + dy * Math.sin(s.turn), -dx * Math.sin(s.turn) + dy * Math.cos(s.turn)];
  }

  // Selects the picture or text at a spot, and the layer it is on. Returns it, or null.
  select(spot) {
    const hits = (s, x, y) => {
      const [lx, ly] = Design.local(s, x, y);
      return Math.abs(lx) <= (s.image.width * s.scale) / 2 && Math.abs(ly) <= (s.image.height * s.scale) / 2;
    };
    const isHit = (sticker) => {
      const s = this.here(sticker);
      if (spot.onFlat && hits(s, spot.x, spot.y)) return true; // inside its frame
      return !spot.off && (foldsOf(this.kind, s).get(spot.side) ?? []).some(({ map }) => hits(s, ...map(spot.x, spot.y)));
    };
    const layer = this.layers.findLast((l) => l.visible && l.stickers.some(isHit));
    if (layer) this.activate(layer.id);
    this.selected = layer?.stickers.findLast(isHit).id ?? null;
    return this.sticker;
  }

  // ---- result ----------------------------------------------------------------

  // One layer's paint with its pictures and text on it.
  whole({ paint, stickers }) {
    if (!stickers.length) return paint;
    const all = new ImageData(paint.data.slice(), SIZE);
    for (const s of stickers) this.lay(all.data, s);
    return all;
  }

  blend(onto, layer) {
    const { visible, opacity, paint, stickers } = layer;
    if (!visible || !opacity) return;
    cover(onto, opacity === 1 ? paint : this.whole(layer), opacity);
    if (opacity === 1) for (const s of stickers) this.lay(onto.data, s);
  }

  // Some layers put together, only worked out again when one of them is different.
  stack(place, layers) {
    const key = layers.map((l) => [l.id, l.version, l.visible, l.opacity].join()).join(' ');
    if (this.stacks[place]?.key !== key) {
      const picture = new ImageData(SIZE, SIZE);
      for (const layer of layers) this.blend(picture, layer);
      this.stacks[place] = { key, picture };
    }
    return this.stacks[place].picture;
  }

  compose() {
    const at = this.layers.indexOf(this.layer);
    this.done.data.set(this.stack('below', this.layers.slice(0, at)).data);
    this.blend(this.done, this.layer);
    if (at < this.layers.length - 1) cover(this.done, this.stack('above', this.layers.slice(at + 1)), 1);
    this.artCtx.putImageData(this.done, 0, 0);
    const { hides } = KINDS[this.kind];
    if (hides.length) {
      const pixels = new Uint32Array(this.done.data.buffer);
      const own = hides.map(([pixel]) => pixels[pixel]);
      const shown = hides.map(([, from]) => pixels[from]);
      hides.forEach(([pixel], i) => { pixels[pixel] = shown[i]; });
      this.flatCtx.putImageData(this.done, 0, 0);
      hides.forEach(([pixel], i) => { pixels[pixel] = own[i]; });
    }
    // As BrickPlanet takes see-through paint for solid, mix it with the white body below it.
    // With no paint the body is bare: white that is as see-through as can be, as a canvas
    // forgets the colour of what is fully see-through and BrickPlanet would show that black.
    const { data } = this.done;
    const { worn, rim } = templateOf(this.kind);
    for (let k = 0; k < data.length; k += 4) {
      const alpha = data[k + 3];
      if (alpha === 255 || (!alpha && !worn[k / 4])) continue;
      for (let c = 0; c < 3; c++) data[k + c] = (data[k + c] * alpha + 255 * (255 - alpha)) / 255;
      data[k + 3] = alpha ? 255 : 1;
    }
    const all = new Uint32Array(data.buffer);
    for (const [pixel, from] of rim) all[pixel] = all[from];
    this.wornCtx.putImageData(this.done, 0, 0);
    this.changed = false;
    return this.worn;
  }

  // The colour to see at a spot, as [red, green, blue], or null if nothing is painted there.
  colourAt({ side, u, v }) {
    const ctx = side.part === 'Pelvis' ? this.artCtx : this.flatCtx;
    const [r, g, b, a] = ctx.getImageData(Math.min(SIZE - 1, Math.max(0, Math.floor(u))), Math.min(SIZE - 1, Math.max(0, Math.floor(v))), 1, 1).data;
    return a ? [r, g, b].map((n) => Math.round((n * a + 255 * (255 - a)) / 255)) : null;
  }

  // Whether there is nothing to see.
  isEmpty() {
    return this.layers.every(({ visible, opacity, stickers, paint: { data } }) => {
      if (!visible || !opacity) return true;
      if (stickers.length) return false;
      for (let i = 3; i < data.length; i += 4) if (data[i]) return false;
      return true;
    });
  }

  get title() { return KINDS[this.kind].title; }
}

// ---- keeping unfinished work ---------------------------------------------------
// Each garment is kept in the browser as you go, so closing the page loses nothing.

const db = new Promise((resolve, reject) => {
  const open = indexedDB.open('clothing-workshop', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('designs');
  open.onsuccess = () => resolve(open.result);
  open.onerror = () => reject(open.error);
});
async function store(mode, run) {
  const box = (await db).transaction('designs', mode).objectStore('designs');
  return new Promise((resolve, reject) => {
    const request = run(box);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const pictures = new WeakMap(); // paint that won't change any more -> its file
function fileOf({ paint, shared }) {
  if (pictures.has(paint)) return pictures.get(paint);
  const [canvas, ctx] = makeCanvas(SIZE, SIZE);
  ctx.putImageData(paint, 0, 0);
  const file = new Promise((r) => canvas.toBlob(r));
  if (shared) pictures.set(paint, file);
  return file;
}

// A design as it can be stored. Pictures keep their file, text is drawn again.
export async function pack({ layers, active }) {
  return {
    active,
    layers: await Promise.all(layers.map(async (layer) => {
      const { id, name, visible, opacity, shade } = layer;
      const stickers = layer.stickers.map(({ image, ...rest }) => rest);
      return { id, name, visible, opacity, shade, stickers, paint: await fileOf(layer) };
    })),
  };
}

// Stickers used to be on the male avatar only, and before that on the template itself.
function onFlat(kind, s) {
  if (s.on) return { body: 'male', ...s };
  const spot = asOn('male', () => spotOn(kind, s.pelvis ? 'Pelvis' : null, s.x, s.y));
  return { ...s, body: 'male', on: spot.side.id, x: spot.x, y: spot.y, scale: s.scale / spot.stretch };
}

// Turns what pack() made into what replace() takes. Before there were layers, a design was a single one.
async function unpack(kind, { active, layers, paint, stickers }) {
  return {
    active,
    layers: await Promise.all((layers ?? [{ paint, stickers }]).map(async ({ paint: file, stickers: list, ...rest }) => ({
      ...newLayer(FIRST, pixelsOf(await createImageBitmap(file))),
      ...rest,
      stickers: await Promise.all(list.map(async (s) => (
        { ...onFlat(kind, s), image: s.type === 'text' ? drawText(s) : await createImageBitmap(s.file) }))),
    }))),
  };
}

export async function keep(design) {
  const kept = { ...await pack(design), sheet: design.sheet };
  await store('readwrite', (box) => box.put(kept, design.kind));
}

export async function recall(design) {
  const kept = await store('readonly', (box) => box.get(design.kind));
  if (!kept) return;
  design.replace(await unpack(design.kind, kept));
  design.sheet = { ...design.sheet, ...kept.sheet };
}

// A saved picture is a single one. Its layers are kept here, to go on with when it is opened
// again, unless the picture was changed elsewhere. stamp tells its versions apart.
export const keepLayers = (kind, file, stamp, packed) => store('readwrite', (box) => box.put({ ...packed, stamp }, `${kind}/${file}`));
export const dropLayers = (kind, file) => store('readwrite', (box) => box.delete(`${kind}/${file}`));
export async function layersOf(kind, file, stamp) {
  const kept = await store('readonly', (box) => box.get(`${kind}/${file}`));
  return kept?.stamp === stamp ? unpack(kind, kept) : null;
}
