// Our own template as a picture: the parts in the avatar's real shapes, on a background with
// their names. Every part is exactly where BrickPlanet has it, so the picture can be uploaded
// there as it is. It can also be edited in another program and opened here again.
//
// Nothing may be written inside a part, as that would show on the avatar.

import { KINDS, SIZE } from './layout.js';
import { boxOf, sideOf } from './net.js';
import { edgeOf, makeCanvas, pixelsOf, templateOf, unfade } from './design.js';

// How far the paint goes on past the edge of a part. With less, BrickPlanet's small preview, which
// blends pixels, shows the line and the background along the seams.
const BLEED = 5;
const EDGE = 1; // the line around it

// The colours of the page: its bar, the space behind the template, and its text.
export const [BAR, BACK, INK] = ['#1b1f23', '#32383f', '#ffffff'];
export const LINE = '#8d98a5'; // around the parts: not white, as that would shine through on dark clothes
const BAR_HEIGHT = 47;
export const NAME = 'BrickPlanet Clothing Workshop';

export const SIDES = { front: 'Front', back: 'Back', 'left side': 'Left side', 'right side': 'Right side', inner: 'Inside', outer: 'Outside', top: 'Top', bottom: 'Bottom' };
export const ENDS = { Arm: { top: 'Shoulder', bottom: 'Hand, bottom', end: 'Hand' }, Leg: { top: 'Leg, top', bottom: 'Shoe, bottom', end: 'Shoe' } };
const TITLES = { shirt: [['TORSO', 43, 108], ['LEFT ARM', 43, 520], ['RIGHT ARM', 824, 520, 'right']], pants: [['LEFT LEG', 43, 520], ['RIGHT LEG', 824, 520, 'right']] };

// BrickPlanet squeezes the template onto the avatar, not equally on every part. This is how much
// wider than high a circle has to be drawn to come out round there: the mean of the two avatars,
// who differ by a few percent, over the middle of the part.
const WIDTHS = {
  shirt: [['Torso', 1.15], ['Arm, front and back', 1.8], ['Arm, outside', 2.15], ['Arm, inside', 1.3]],
  pants: [['Leg, front and back', 2.15], ['Leg, outside and inside', 0.85], ['Shoe, bottom', 1.65]],
};

// The bit of the template the avatar shows, as outlines. The hidden sides of the pelvis are left
// out: its underside is in the tops of the legs, and the torso always covers its top.
function outline(kind) {
  const path = new Path2D();
  for (const side of KINDS[kind].sides.filter((s) => !s.hidden)) {
    for (const { uv } of sideOf(kind, side.id).faces) {
      uv.forEach(([x, y], i) => path[i ? 'lineTo' : 'moveTo'](x, y));
      path.closePath();
    }
  }
  return path;
}

// ---- making the picture --------------------------------------------------------

// Our own little drawing: a shirt with a smile, and a brush that paints it. 32 by 32.
export function doodle(ctx) {
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  const shirt = new Path2D('M10.600 4.600C8 5.300 5.200 6.900 3 9.200c.8 2.500 2 4.600 3.400 6.500 1.200-.3 2.300-.8 3.300-1.400-.2 4.500-.1 9 .3 13.300 4 .7 8.200.7 12.200-.1.3-4.400.4-8.800.1-13.200 1.100.6 2.200 1 3.400 1.300 1.400-2 2.500-4.200 3.200-6.600-2.300-2.200-5-3.700-7.800-4.400-1 2.200-2.800 3.300-5.200 3.300s-4.300-1.100-5.300-3.300z');
  ctx.fillStyle = '#2f8fe0';
  ctx.fill(shirt);
  ctx.stroke(shirt);
  ctx.fillStyle = '#fff';
  for (const x of [13.2, 18.8]) {
    ctx.beginPath();
    ctx.ellipse(x, 16.2, 1.05, 1.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#fff';
  ctx.stroke(new Path2D('M11.800 20.300c1.200 2 2.600 2.900 4.300 2.900s3.100-.9 4.200-3'));
  // The brush, with a gap around it so that it stands off the shirt.
  const [stick, tip] = [new Path2D('M36 8.500 28.500 20.800'), new Path2D('M28.900 20.200c-1.900-.4-3.300.6-3.600 2.400-.2 1.200-.8 2-1.900 2.500 2.600 1.100 5.700.3 6.700-2 .5-1.200.1-2.300-1.200-2.900z')];
  ctx.strokeStyle = BAR;
  ctx.lineWidth = 5;
  ctx.stroke(stick);
  ctx.stroke(tip);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.stroke(stick);
  ctx.fillStyle = '#f7a81b';
  ctx.fill(tip);
  ctx.lineWidth = 1.3;
  ctx.stroke(tip);
}

// What is written on it: { text, x, y, size, align, bold }.
function labelsOf(kind) {
  const labels = TITLES[kind].map(([text, x, y, align = 'left']) => ({ text, x, y, align, size: 21, bold: true }));
  for (const side of KINDS[kind].sides) {
    if (side.part === 'Pelvis') continue;
    const { left, right, top, bottom } = boxOf(sideOf(kind, side.id).faces.flatMap(({ uv }) => uv));
    const main = side.side === 'front' || side.side === 'back';
    const x = (left + right) / 2;
    const text = ENDS[side.part.slice(-3)]?.[side.side] ?? SIDES[side.side];
    const y = side.side === 'bottom' ? bottom + BLEED + EDGE + 12 : top - BLEED - EDGE - (text.includes('p') ? 5 : 2.5); // a p hangs down
    if (side.part !== 'Torso') labels.push({ text, x, y, bold: main });
    else if (side.side === 'back') labels.push({ text: 'BACK', x, y: y - 2, size: 25, bold: true });
    else if (side.side === 'front') labels.push({ text: 'FRONT', x: 327, y: 124, size: 25, align: 'left', bold: true }); // there is no room right above it
    else labels.push({ text, x, y });
  }
  if (kind === 'pants') for (const x of [132, 433, 734]) labels.push({ text: 'Pelvis', x, y: 564 });
  return labels;
}

// The whole template with a design on it, on a new canvas.
export function drawSheet(design) {
  const { kind } = design;
  const { changed } = design;
  const paint = design.compose();
  design.changed ||= changed; // what was still to be shown on the avatar still is
  const [canvas, ctx] = makeCanvas(SIZE, SIZE);
  const font = (size, bold) => { ctx.font = `${bold ? 700 : 500} ${size}px "Segoe UI", system-ui, "Helvetica Neue", Arial, sans-serif`; };
  ctx.fillStyle = BACK;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = BAR;
  ctx.fillRect(0, 0, SIZE, BAR_HEIGHT);

  ctx.save();
  ctx.translate(12, 3);
  ctx.scale(1.25, 1.25);
  doodle(ctx);
  ctx.restore();
  ctx.fillStyle = INK;
  font(22, true);
  ctx.fillText(NAME, 66, 26);
  ctx.globalAlpha = 0.75;
  font(12);
  ctx.fillText(`${KINDS[kind].title} template`, 67, 41);

  for (const { text, x, y, size = 12.5, align = 'center', bold } of labelsOf(kind)) {
    ctx.globalAlpha = bold ? 1 : 0.85;
    ctx.textAlign = align;
    font(size, bold);
    ctx.fillText(text, x, y);
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = INK;
  ctx.lineCap = ctx.lineJoin = 'round';
  if (kind === 'shirt') { // from the word to the front
    ctx.lineWidth = 2;
    ctx.stroke(new Path2D('M321 115C312 117 309 130 309 146 309 156 308 163 305 170M303.500 161.500 304.500 171 313 167'));
  }

  // How wide to draw things, in the empty space on the right.
  ctx.textAlign = 'left';
  font(16, true);
  ctx.fillText('To look right on the avatar', 622, 86);
  font(12.5);
  ctx.globalAlpha = 0.85;
  ctx.fillText('It squeezes what you draw, so make', 622, 107);
  ctx.fillText('circles, pictures and text this wide:', 622, 123);
  WIDTHS[kind].forEach(([text, wide], i) => {
    const y = 166 + i * 62;
    ctx.globalAlpha = 1;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(666, y, 20 * wide, 20, 0, 0, 2 * Math.PI);
    ctx.stroke();
    font(13, true);
    ctx.fillText(text, 724, y - 3);
    font(12.5);
    ctx.globalAlpha = 0.85;
    ctx.fillText(`${Math.round(wide * 100)}% wide`, 724, y + 14);
  });

  // Where the hands or shoes start. The line only shows between the parts.
  const [limb, ends] = kind === 'shirt' ? ['Arm', 57] : ['Leg', 45];
  const start = KINDS[kind].sides.find(({ part }) => part.endsWith(limb)).zones[0].until;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(18, start);
  ctx.lineTo(SIZE - 37, start);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.85;
  ctx.textAlign = 'right';
  font(12.5);
  ctx.fillText(ENDS[limb].end, ends, start - 4);
  ctx.globalAlpha = 1;

  // The parts: a line around them, a hole inside, and the paint shows through that. Where
  // there is no paint it stays see-through, so that BrickPlanet shows the player's own body
  // colour there. White would be gloves on bare hands.
  const parts = outline(kind);
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2 * (BLEED + EDGE);
  ctx.stroke(parts);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.lineWidth = 2 * BLEED;
  ctx.stroke(parts);
  ctx.fill(parts);
  ctx.globalCompositeOperation = 'destination-over';
  ctx.drawImage(paint, 0, 0);
  return canvas;
}

// ---- reading it back -------------------------------------------------------------

const isAt = ({ data }, colour) => ([x, y]) => [0, 1, 2].every((c) => Math.abs(data[(y * SIZE + x) * 4 + c] - parseInt(colour.slice(1 + c * 2, 3 + c * 2), 16)) < 16);

// Whether a picture is our template, by its bar and background: 'shirt', 'pants' or null.
export function sheetIn(image) {
  if (!image.width || Math.abs(image.width / image.height - 1) > 0.01) return null;
  const pixels = pixelsOf(image);
  const bar = [[800, 12], [700, 38], [870, 25]].filter(isAt(pixels, BAR)).length;
  const back = [[604, 110], [604, 300], [620, 440], [20, 440], [600, 800], [860, 860], [20, 860]].filter(isAt(pixels, BACK)).length;
  if (bar + back < 8) return null;
  // Where a shirt has its torso, pants have nothing.
  return [[223, 245], [500, 245], [83, 245], [362, 245], [223, 112]].every(isAt(pixels, BACK)) ? 'pants' : 'shirt';
}

// The design on a template picture, as the paint of one layer, without what is around the parts.
export function readSheet(image, kind) {
  const { data: from } = pixelsOf(image);
  const [, ctx] = makeCanvas(SIZE, SIZE, true);
  const parts = outline(kind);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2 * BLEED - 1;
  ctx.fill(parts);
  ctx.stroke(parts);
  const { data: inside } = ctx.getImageData(0, 0, SIZE, SIZE);
  const paint = new ImageData(SIZE, SIZE);
  const to = new Uint32Array(paint.data.buffer);
  const colours = new Uint32Array(from.buffer);
  const bare = (i) => from[i * 4 + 3] < 3; // as we save parts without paint
  const alphas = Uint8Array.from({ length: SIZE * SIZE }, (_, i) => from[i * 4 + 3]);
  // Some programs fill what is see-through with white. Then white is no paint, on a side with nothing else.
  const filled = !alphas.some((alpha, i) => alpha < 3 && inside[i * 4 + 3] > 250);
  const isWhite = (i) => from[i * 4] > 252 && from[i * 4 + 1] > 252 && from[i * 4 + 2] > 252;
  const { worn } = templateOf(kind);
  for (let i = 0; i < alphas.length; i++) if (worn[i] && alphas[i] > 2 && alphas[i] < 255 && edgeOf(alphas, worn, i)) unfade(from, alphas, worn, i);
  for (const { on, patches } of KINDS[kind].zones) {
    const all = patches.flatMap(({ index }) => [...index]);
    if (on.hidden && on.side === 'top') { // it is not on the template, so it takes the colour of the pelvis's front
      const [{ index }] = KINDS[kind].zones.find((z) => z.on.part === on.part && z.on.side === 'front').patches;
      const one = [...index].find((i) => inside[i * 4 + 3] > 250);
      for (const i of all) to[i] = bare(one) ? 0 : colours[one];
      continue;
    }
    let edge = all.filter((i) => inside[i * 4 + 3] > 250);
    if (edge.every((i) => bare(i) || (filled && isWhite(i)))) continue; // no paint
    const beside = new Set(all);
    for (const i of edge) {
      to[i] = bare(i) ? 0 : colours[i];
      beside.delete(i);
    }
    while (beside.size && edge.length) { // the rest of its square takes the paint next to it
      const next = [];
      for (const i of edge) {
        for (const other of [i - 1, i + 1, i - SIZE, i + SIZE]) {
          if (!beside.delete(other)) continue;
          to[other] = to[i];
          next.push(other);
        }
      }
      edge = next;
    }
  }
  return paint;
}
