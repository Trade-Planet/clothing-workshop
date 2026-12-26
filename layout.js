// What each part of the shirt and pants templates belongs to, in template pixels.
//
// A side is one coloured square of the template: one side of the torso, an arm or a leg.
// A zone is the part of a side that is coloured on its own: an arm's side is a sleeve
// zone above a hand zone. Zones form groups ("Left sleeve"). "Left" and "right" are as
// the template has them: as you face the avatar. The model names its arms and legs from
// the avatar's own side, so its RightArm is the template's left one. A zone's piece is the
// bit of the avatar it is on, by the model's name or, below a cut, the name in CUTS.
//
// A zone's shapes are the pixels it colours: outlines, lists of [x, y], where one inside
// another is a hole. All corners are whole pixels, so that zones next to each other meet
// without a see-through seam. The avatar uses only the middle of each square. net.js
// knows which pixel goes where on it, and how it looks unfolded on the flat view.

export const SIZE = 887;

// How far down the template the hands and shoes start.
const WRIST = 682;
const ANKLE = 701;

// The model has whole arms and legs. They are cut there, and the ends get these names.
export const CUTS = {
  RightArm: ['RightHand', WRIST], LeftArm: ['LeftHand', WRIST],
  RightLeg: ['RightShoe', ANKLE], LeftLeg: ['LeftShoe', ANKLE],
};

export const BEND = 2; // degrees between two triangles from which the body bends there, for the body lines

// The template guide's own colours: one for each way a side faces, and darker on hands and shoes.
const GUIDE = { front: '#72bdb5', back: '#8f9cd3', left: '#e39d8f', right: '#dcc27c', top: '#a8d08d', bottom: '#b995be' };
const GUIDE_ENDS = { front: '#52978f', back: '#6c79b1', left: '#bd7769', right: '#b79c58', top: '#83ab69', bottom: '#94709a' };
function facing({ part, side }) {
  if (side === 'left side' || side === 'right side') return side.split(' ')[0];
  if (side === 'underneath') return 'bottom';
  if (side !== 'inner' && side !== 'outer') return side;
  return (side === 'outer') === part.startsWith('Right') ? 'left' : 'right'; // as you face the avatar
}

const SIDE_NAMES = { inner: 'inside', outer: 'outside' };

const corners = ([x, y, w, h]) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const opposite = (part) => (part.startsWith('Left') ? part.replace('Left', 'Right') : part.replace('Right', 'Left'));
const flip = (points) => points.map(([x, y]) => [866 - x, y]); // onto the other arm or leg

// shapes: for sides of the upper part that are not whole rectangles.
function limb({ part, x, topY, upper, lower, shapes = {} }) {
  const [end, split] = CUTS[part];
  const sides = ['inner', 'back', 'outer', 'front'].map((side) => ({
    part,
    side,
    zones: [
      { group: upper, shapes: shapes[side] ?? [corners([x[side], 571, 82, split - 571])], until: split },
      { group: lower, piece: end, shapes: [corners([x[side], split, 82, 739 - split])] },
    ],
  }));
  sides.push({ part, side: 'top', zones: [{ group: upper, shapes: shapes.top ?? [corners([x.front, topY, 82, 557 - topY])] }] });
  sides.push({ part, side: 'bottom', zones: [{ group: lower, piece: end, shapes: [corners([x.front, 753, 82, 82])] }] });
  return sides;
}

// The pelvis. On the model its front and back are the tabs beside the legs plus a
// slanted corner of the leg, its underside is a patch in the pink leg tops, and its
// top a patch the template does not mark. The legs leave those bits out.
const slant = (fromX, toX) => Array.from({ length: 19 }, (_, row) => {
  const px = Math.round(fromX + ((toX - fromX) * (row + 0.5)) / 19);
  return [[px, 571 + row], [px, 572 + row]];
}).flat();
const [frontEdge, backEdge] = [slant(399, 413), slant(153, 139)];
const under = corners([380, 500, 30, 31]);
const leftLeg = {
  front: [[[331, 571], ...frontEdge, [413, 590], [413, ANKLE], [331, ANKLE]]],
  back: [[[221, 571], ...backEdge, [139, 590], [139, ANKLE], [221, ANKLE]]],
  top: [corners([331, 474, 82, 83]), under],
};
const rightLeg = Object.fromEntries(Object.entries(leftLeg).map(([side, shapes]) => [side, shapes.map(flip)]));
const pelvis = {
  front: [...frontEdge, [426, 590], [426, 571]],
  back: [...backEdge, [126, 590], [126, 571]],
  underneath: under,
};
const leftCovers = [
  { on: 'RightLeg front', shape: [...frontEdge, [413, 590], [413, 571]], shift: -13 },
  { on: 'RightLeg back', shape: [...backEdge, [139, 590], [139, 571]], shift: 12 },
  { on: 'RightLeg top', shape: under, shift: -28 },
];

export const KINDS = {
  shirt: {
    title: 'Shirt',
    main: ['Torso', 'Left sleeve', 'Right sleeve'], // what "Whole shirt" fills
    words: [['FRONT', 223.5, 303], ['BACK', 500.5, 303]], // written on the flat view: text, x, y
    start: ['Torso front', 100], // where a new picture or text goes, and how wide
    sides: [
      ...Object.entries({
        front: [138, 167, 170, 158], back: [417, 167, 171, 158], 'left side': [43, 167, 81, 158], 'right side': [322, 167, 81, 158],
        top: [138, 71, 170, 82], bottom: [138, 339, 170, 78],
      }).map(([side, box]) => ({ part: 'Torso', side, zones: [{ group: 'Torso', shapes: [corners(box)] }] })),
      ...limb({ part: 'RightArm', x: { inner: 43, back: 139, outer: 235, front: 331 }, topY: 475, upper: 'Left sleeve', lower: 'Left hand' }),
      ...limb({ part: 'LeftArm', x: { front: 453, outer: 549, back: 645, inner: 741 }, topY: 475, upper: 'Right sleeve', lower: 'Right hand' }),
    ],
    // Avatar parts that wear it, by the name of their button.
    parts: {
      Torso: ['Torso'], 'Left arm': ['RightArm', 'RightHand'], 'Right arm': ['LeftArm', 'LeftHand'],
      'Left hand': ['RightHand'], 'Right hand': ['LeftHand'],
    },
  },
  pants: {
    title: 'Pants',
    main: ['Left leg', 'Right leg', 'Pelvis'],
    start: ['RightLeg front', 34],
    sides: [
      ...limb({ part: 'RightLeg', x: { inner: 30, back: 139, outer: 235, front: 331 }, topY: 474, upper: 'Left leg', lower: 'Left shoe', shapes: leftLeg }),
      ...limb({ part: 'LeftLeg', x: { front: 453, outer: 549, back: 645, inner: 754 }, topY: 474, upper: 'Right leg', lower: 'Right shoe', shapes: rightLeg }),
      // Only the front and back are on the flat view. The rest is coloured on the avatar, or with the whole pelvis.
      ...Object.entries(pelvis).map(([side, shape]) => (
        { part: 'Pelvis', side, hidden: side === 'underneath', zones: [{ group: 'Pelvis', shapes: [shape, flip(shape)] }] })),
      { part: 'Pelvis', side: 'top', hidden: true, zones: [{ group: 'Pelvis', shapes: [corners([204, 346, 36, 70])] }] },
    ],
    // Parts that touch: paint near the edge of one carries on over the other.
    touching: [['Pelvis', 'RightLeg'], ['Pelvis', 'LeftLeg']],
    // Bits of the legs that show the pelvis's pixels. The flat view covers them with
    // what is beside them there, this far to the side.
    covers: [...leftCovers, ...leftCovers.map(({ on, shape, shift }) => ({ on: opposite(on), shape: flip(shape), shift: -shift }))],
    parts: {
      Pelvis: ['Pelvis'], 'Left leg': ['RightLeg', 'RightShoe'], 'Right leg': ['LeftLeg', 'LeftShoe'],
      'Left shoe': ['RightShoe'], 'Right shoe': ['LeftShoe'],
    },
  },
};

const OPPOSITE = { 'left side': 'right side', 'right side': 'left side' };

for (const kind of Object.values(KINDS)) {
  for (const side of kind.sides) {
    side.id = `${side.part} ${side.side}`;
    side.mirror = kind.sides.find((s) => s.part === opposite(side.part) && s.side === (OPPOSITE[side.side] ?? side.side));
    side.zones.forEach((zone, i) => {
      zone.on = side;
      zone.piece ??= side.part;
      zone.guide = (zone.piece === side.part ? GUIDE : GUIDE_ENDS)[facing(side)];
      zone.name = `${zone.group}, ${SIDE_NAMES[side.side] ?? side.side}`;
      zone.mirror = side.mirror.zones[i]; // the same on the other half of the body, or itself
    });
  }
  kind.zones = kind.sides.flatMap((s) => s.zones);
}

// Makes shapes the current path, to fill or clip with 'evenodd'.
export function trace(ctx, shapes) {
  ctx.beginPath();
  for (const points of shapes) {
    points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y));
    ctx.closePath();
  }
}
