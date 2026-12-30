// Our template in the real shape and size of one avatar, to draw on in another program: nothing
// is squeezed there, so what is round on it is round on that avatar. It has to be opened here
// again, as BrickPlanet needs its own layout, which is what sheet.js makes.
//
// It has more room between the parts than the flat view, for the names. Only what is inside
// the parts is read back, so everything around them may be changed or painted over.

import { KINDS, SIZE } from './layout.js';
import { BODIES, asOn, bodyNow, boxOf, mix, weights } from './net.js';
import { makeCanvas } from './design.js';
import { BACK, BAR, ENDS, INK, LINE as RIM, NAME, SIDES, doodle } from './sheet.js';

const SCALE = 3; // pixels of the picture for one of the flat view, enough to lose nothing on the way
const MARGIN = 26;
const GAP = 18; // between parts
const LINE = 21; // room for a name
const TEXT = 12.5; // its size
const HEADER = 80;
const BAR_HEIGHT = 58;
const BLEED = 1.2; // how far the paint goes on past the edge of a part, so that no background gets in
const EDGE = 1; // the line around it

const BLOCKS = { shirt: [['Torso'], ['RightArm', 'LeftArm']], pants: [['Pelvis'], ['RightLeg', 'LeftLeg']] };
const TITLES = { Torso: 'TORSO', RightArm: 'LEFT ARM', LeftArm: 'RIGHT ARM', Pelvis: 'PELVIS', RightLeg: 'LEFT LEG', LeftLeg: 'RIGHT LEG' };

// ---- where everything goes, for the body in use ------------------------------

// { w, h, places: Map of side -> how far it is moved from the flat view, labels, lines }
const plans = new Map();
function planOf(kind) {
  const key = `${bodyNow()} ${kind}`;
  if (!plans.has(key)) plans.set(key, layOut(kind));
  return plans.get(key);
}

function layOut(kind) {
  const places = new Map();
  const labels = [];
  const lines = [];
  const wide = (side) => side.bounds.right - side.bounds.left;
  const rows = BLOCKS[kind].map((parts) => parts.map((part) => {
    const sides = KINDS[kind].sides.filter((s) => s.part === part && !s.hidden && s.bounds);
    const row = sides.filter((s) => s.side !== 'top' && s.side !== 'bottom').sort((a, b) => a.bounds.left - b.bounds.left);
    // The pelvis has its front and back above each other on the flat view.
    if (part === 'Pelvis') row.sort((a, b) => b.bounds.top - a.bounds.top);
    const own = GAP + (part === 'Pelvis' ? 34 : 0); // small parts need room for their names
    return { part, sides, row, own, w: row.reduce((sum, s) => sum + wide(s) + own, -own) };
  }));
  const across = (row) => row.reduce((sum, b) => sum + b.w, 0) + (row.length - 1) * (GAP * 2.4) + (row.some((b) => /Arm|Leg/.test(b.part)) ? 44 : 0);
  const w = Math.max(...rows.map(across), 420) + MARGIN * 2;

  let y = HEADER;
  for (const row of rows) {
    let x = (w - across(row)) / 2 + (across(row) - row.reduce((sum, b) => sum + b.w, 0) - (row.length - 1) * (GAP * 2.4));
    let deepest = y;
    for (const { part, sides, row: middle, own, w: width } of row) {
      const [top, bottom, front] = ['top', 'bottom', 'front'].map((name) => sides.find((s) => s.side === name));
      const names = Object.entries(ENDS).find(([limb]) => part.endsWith(limb))?.[1];
      const tall = top ? top.bounds.bottom - top.bounds.top : 0;
      const large = part === 'Torso'; // it has the most room, and its front and back matter most
      const start = y + (top ? LINE + tall + (large ? 32 : LINE) : LINE + 14); // where the row in the middle begins
      const highest = part === 'Pelvis' ? null : Math.min(...middle.map((s) => s.bounds.top)); // the row keeps its heights

      let at = x;
      let frontAt = x;
      for (const side of middle) {
        if (side === front) frontAt = at;
        const dy = start - (highest ?? side.bounds.top);
        places.set(side, [at - side.bounds.left, dy]);
        const main = side.side === 'front' || side.side === 'back';
        const text = large && main ? SIDES[side.side].toUpperCase() : SIDES[side.side];
        labels.push({ text, x: at + wide(side) / 2, y: side.bounds.top + dy - (large && main ? 8 : 6), size: large && main ? 23 : TEXT, bold: main });
        deepest = Math.max(deepest, side.bounds.bottom + dy);
        at += wide(side) + own;
      }
      const middleOf = (side) => frontAt + (wide(front) - wide(side)) / 2;
      if (top) {
        places.set(top, [middleOf(top) - top.bounds.left, y + LINE - top.bounds.top]);
        labels.push({ text: names?.top ?? SIDES.top, x: middleOf(top) + wide(top) / 2, y: y + LINE - 6, size: TEXT });
      }
      if (bottom) {
        const dy = front.bounds.bottom + places.get(front)[1] + LINE + 3;
        places.set(bottom, [middleOf(bottom) - bottom.bounds.left, dy - bottom.bounds.top]);
        labels.push({ text: names?.bottom ?? SIDES.bottom, x: middleOf(bottom) + wide(bottom) / 2, y: dy - 6, size: TEXT });
        deepest = Math.max(deepest, dy + bottom.bounds.bottom - bottom.bounds.top);
      }

      // The big name goes where the row above the front is empty.
      const [before, after] = [frontAt - x, x + width - frontAt - wide(front)];
      if (part === 'Pelvis') labels.push({ text: TITLES[part], x: x - 16, y: start + 14, size: 17, align: 'right', bold: true });
      else if (before > after) labels.push({ text: TITLES[part], x, y: y + LINE + tall / 2 + 6, size: 20, align: 'left', bold: true });
      else labels.push({ text: TITLES[part], x: x + width, y: y + LINE + tall / 2 + 6, size: 20, align: 'right', bold: true });

      // Where the hand or shoe starts. The line only shows between the parts.
      const end = middle.map((s) => s.zones[1]).find(Boolean);
      if (end) {
        const line = end.bounds.top + places.get(end.on)[1];
        lines.push({ x0: x - 10, x1: x + width + 10, y: line });
        if (part.startsWith('Right')) labels.push({ text: names.end, x: x - 14, y: line + 3.5, size: TEXT, align: 'right' });
      }
      x += width + GAP * 2.4;
    }
    y = deepest + GAP * 1.6;
  }
  // No two templates may have the same shape, as that tells which one a picture is.
  return { w, h: y - GAP * 1.6 + MARGIN + (bodyNow() === 'female' ? 18 : 0), places, labels, lines };
}

const sizeOf = ({ w, h }) => [Math.round(w * SCALE), Math.round(h * SCALE)];
const seen = (kind) => KINDS[kind].zones.filter((z) => !z.on.hidden && z.tiles.length);

// ---- making the picture --------------------------------------------------------

// Reads a colour between pixels, as [red, green, blue, alpha] with the first three times
// alpha. It stays inside box, [left, top, right, bottom].
function between({ data, width }, x, y, [left, top, right, bottom], out) {
  const px = Math.min(right - 1, Math.max(left, x - 0.5));
  const py = Math.min(bottom - 1, Math.max(top, y - 0.5));
  const [ix, iy] = [Math.floor(px), Math.floor(py)];
  const [fx, fy] = [px - ix, py - iy];
  out[0] = out[1] = out[2] = out[3] = 0;
  for (let k = 0; k < 4; k++) {
    const share = (k & 1 ? fx : 1 - fx) * (k & 2 ? fy : 1 - fy);
    if (!share) continue;
    const i = ((iy + (k >> 1)) * width + ix + (k & 1)) * 4;
    const alpha = data[i + 3] * share;
    out[0] += data[i] * alpha;
    out[1] += data[i + 1] * alpha;
    out[2] += data[i + 2] * alpha;
    out[3] += alpha;
  }
  return out;
}

// The paint of a design on the parts, for the body in use, on a see-through canvas.
function paintOf(design) {
  const { kind } = design;
  const plan = planOf(kind);
  const [w, h] = sizeOf(plan);
  const [canvas, ctx] = makeCanvas(w, h);
  const { changed } = design;
  design.compose();
  design.changed ||= changed; // what was still to be shown on the avatar still is
  const sheets = [design.flatCtx, design.artCtx].map((c) => c.getImageData(0, 0, SIZE, SIZE));
  const picture = ctx.createImageData(w, h);
  const { data } = picture;
  const covered = new Uint8Array(w * h);
  const paint = [0, 0, 0, 0];
  for (const zone of seen(kind)) {
    const sheet = sheets[zone.on.part === 'Pelvis' ? 1 : 0];
    const [dx, dy] = plan.places.get(zone.on);
    const boxes = zone.shapes.map(boxOf);
    for (const { flat, uv } of zone.tiles) {
      const three = flat.map(([x, y]) => [(x + dx) * SCALE, (y + dy) * SCALE]);
      const [u, v] = mix(uv, [1 / 3, 1 / 3, 1 / 3]);
      const { left, top, right, bottom } = boxes.find((b) => u > b.left && u < b.right && v > b.top && v < b.bottom) ?? boxes[0];
      const range = boxOf(three);
      for (let y = Math.floor(range.top); y <= range.bottom; y++) {
        for (let x = Math.floor(range.left); x <= range.right; x++) {
          const on = weights(three, x + 0.5, y + 0.5);
          if (on[0] < -1e-6 || on[1] < -1e-6 || on[2] < -1e-6) continue;
          const k = y * w + x;
          if (covered[k]) continue;
          covered[k] = 1;
          between(sheet, ...mix(uv, on), [left, top, right - 1, bottom - 1], paint);
          if (!paint[3]) continue;
          for (let c = 0; c < 3; c++) data[k * 4 + c] = paint[c] / paint[3];
          data[k * 4 + 3] = paint[3];
        }
      }
    }
  }
  // Past the edges the paint goes on as it is there.
  const pixels = new Uint32Array(data.buffer);
  let edge = [];
  for (let k = w; k < covered.length - w; k++) if (covered[k] && !(covered[k - 1] && covered[k + 1] && covered[k - w] && covered[k + w])) edge.push(k);
  for (let far = 0; far < Math.ceil(BLEED * SCALE) + 1; far++) {
    const next = [];
    for (const k of edge) {
      for (const to of [k - 1, k + 1, k - w, k + w]) {
        if (covered[to] !== 0) continue;
        covered[to] = 1;
        pixels[to] = pixels[k];
        next.push(to);
      }
    }
    edge = next;
  }
  ctx.putImageData(picture, 0, 0);
  return canvas;
}

// The whole template with a design on it, for the body in use, on a new canvas.
export function drawShape(design) {
  const { kind } = design;
  const plan = planOf(kind);
  const paint = paintOf(design);
  const [canvas, ctx] = makeCanvas(paint.width, paint.height);
  const font = (size, bold) => { ctx.font = `${bold ? 700 : 500} ${size}px "Segoe UI", system-ui, "Helvetica Neue", Arial, sans-serif`; };
  ctx.scale(SCALE, SCALE);
  const [w, h] = [canvas.width / SCALE, canvas.height / SCALE];
  ctx.fillStyle = BACK;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = BAR;
  ctx.fillRect(0, 0, w, BAR_HEIGHT);

  ctx.save();
  ctx.translate(14, 6);
  ctx.scale(1.4, 1.4);
  doodle(ctx);
  ctx.restore();
  ctx.fillStyle = INK;
  font(21, true);
  ctx.fillText(NAME, 74, 28);
  ctx.globalAlpha = 0.75;
  font(11);
  ctx.fillText(`${KINDS[kind].title} template in the real shape of the ${bodyNow()} avatar. Open it in the workshop again before you upload it.`, 75, 45, w - 75 - MARGIN);

  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.9;
  ctx.setLineDash([3.5, 3]);
  for (const { x0, x1, y } of plan.lines) {
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const { text, x, y, size, align = 'center', bold } of plan.labels) {
    ctx.globalAlpha = bold ? 1 : 0.85;
    ctx.textAlign = align;
    font(size, bold);
    ctx.fillText(text, x, y);
  }
  ctx.globalAlpha = 1;

  // The parts: a line around them, a hole inside, and the paint shows through that. Where
  // there is no paint it is white, as BrickPlanet shows the bare body.
  const parts = new Path2D();
  for (const zone of seen(kind)) {
    const [dx, dy] = plan.places.get(zone.on);
    for (const { flat } of zone.tiles) {
      flat.forEach(([x, y], i) => parts[i ? 'lineTo' : 'moveTo'](x + dx, y + dy));
      parts.closePath();
    }
  }
  ctx.lineJoin = 'round';
  ctx.strokeStyle = RIM;
  ctx.lineWidth = 2 * (BLEED + EDGE);
  ctx.stroke(parts);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.lineWidth = 2 * BLEED;
  ctx.stroke(parts);
  ctx.fill(parts);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'destination-over';
  ctx.drawImage(paint, 0, 0);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

// ---- reading it back -------------------------------------------------------------

// Whether a picture has our bar on top and our background beside the parts.
function isOurs(image) {
  const [, ctx] = makeCanvas(image.width, image.height, true);
  ctx.drawImage(image, 0, 0);
  const has = (x, y, colour) => {
    const { data } = ctx.getImageData(Math.floor(image.width * x), Math.floor(image.height * y), 1, 1);
    return [0, 1, 2].every((c) => Math.abs(data[c] - parseInt(colour.slice(1 + c * 2, 3 + c * 2), 16)) < 16);
  };
  const bar = [0.75, 0.86, 0.97].filter((x) => has(x, 0.012, BAR)).length;
  const back = [0.012, 0.988].flatMap((x) => [0.3, 0.5, 0.7, 0.9].filter((y) => has(x, y, BACK))).length;
  return bar + back > 8;
}

// Which template a picture is, as { kind, who }, or null. It may have been made bigger or smaller.
export function shapeIn(image) {
  const { width, height } = image;
  let best = null;
  for (const who of width ? BODIES : []) {
    for (const kind of Object.keys(KINDS)) {
      const [w, h] = asOn(who, () => sizeOf(planOf(kind)));
      const off = Math.abs(width / w / (height / h) - 1);
      if (off <= 0.6 / Math.min(width, height) + 0.0006 && width > w * 0.3 && (!best || off < best.off)) best = { who, kind, off };
    }
  }
  return best && isOurs(image) ? { kind: best.kind, who: best.who } : null;
}

// The design on a template picture, as the paint of one layer.
export function readShape(image, { kind, who }) {
  return asOn(who, () => {
    const plan = planOf(kind);
    const [, ctx] = makeCanvas(image.width, image.height, true);
    ctx.drawImage(image, 0, 0);
    const from = ctx.getImageData(0, 0, image.width, image.height);
    const [byX, byY] = [image.width / plan.w, image.height / plan.h];
    const whole = [0, 0, image.width - 1, image.height - 1];
    const paint = new ImageData(SIZE, SIZE);
    const { data } = paint;
    const one = [0, 0, 0, 0];
    let clear = false; // whether the picture has see-through parts
    const known = []; // what the pelvis shows, for the bits of it that are not on the template
    for (const zone of seen(kind)) {
      const [dx, dy] = plan.places.get(zone.on);
      const beside = new Set(); // pixels in the unused rim of its square
      let edge = [];
      for (const { face, index, flat, at, flatStep: [[ax, ay], [bx, by]] } of zone.patches) {
        for (let i = 0; i < index.length; i++) {
          if (weights(face.uv, (index[i] % SIZE) + 0.5, Math.floor(index[i] / SIZE) + 0.5).some((n) => n < 0)) {
            beside.add(index[i]);
            continue;
          }
          edge.push(index[i]);
          const sum = [0, 0, 0, 0];
          for (let k = 0; k < 4; k++) { // a few spots on every pixel, so that thin lines are not missed
            const [p, q] = [k & 1 ? 0.2 : -0.2, k & 2 ? 0.2 : -0.2];
            between(from, (flat[i * 2] + dx + ax * p + bx * q) * byX, (flat[i * 2 + 1] + dy + ay * p + by * q) * byY, whole, one);
            for (let c = 0; c < 4; c++) sum[c] += one[c];
          }
          const alpha = sum[3] / 4;
          if (alpha < 254) clear = true;
          const to = index[i] * 4;
          if (alpha >= 1) for (let c = 0; c < 3; c++) data[to + c] = sum[c] / sum[3];
          data[to + 3] = alpha;
          if (zone.on.part === 'Pelvis') known.push([to, at[i * 3], at[i * 3 + 1], at[i * 3 + 2]]);
        }
      }
      while (beside.size && edge.length) { // those take the paint next to them
        const next = [];
        for (const i of edge) {
          for (const to of [i - 1, i + 1, i - SIZE, i + SIZE]) {
            if (!beside.delete(to)) continue;
            for (let c = 0; c < 4; c++) data[to * 4 + c] = data[i * 4 + c];
            next.push(to);
          }
        }
        edge = next;
      }
    }
    if (known.length) {
      for (const zone of KINDS[kind].zones.filter((z) => z.on.hidden)) {
        for (const { index, at } of zone.patches) {
          for (let i = 0; i < index.length; i++) {
            let best = null;
            for (const [to, x, y, z] of known) {
              const off = (x - at[i * 3]) ** 2 + (y - at[i * 3 + 1]) ** 2 + (z - at[i * 3 + 2]) ** 2;
              if (!best || off < best.off) best = { off, to };
            }
            for (let c = 0; c < 4; c++) data[index[i] * 4 + c] = data[best.to + c];
          }
        }
      }
    }
    // A zone that is all white has no paint.
    if (!clear) {
      for (const { patches } of KINDS[kind].zones) {
        const all = patches.flatMap(({ index }) => [...index]);
        if (all.every((i) => data[i * 4] > 253 && data[i * 4 + 1] > 253 && data[i * 4 + 2] > 253)) for (const i of all) data[i * 4 + 3] = 0;
      }
    }
    return paint;
  });
}
