// The lights of BrickPlanet's own preview. They are strong: a dark orange comes out
// yellow. The avatar is lit by them, and so is the flat view, so both show the same.

export const AMBIENT = 0.65;
export const LAMPS = [{ power: 1.1, from: [2.5, 6, 6] }, { power: 0.5, from: [-4, 2, -3] }];
export const SHINE = 8; // of the avatar's material, with three.js's usual dark grey highlight
const HIGHLIGHT = 0x11 / 255;

const lamps = LAMPS.map(({ power, from }) => ({ power, to: from.map((n) => n / Math.hypot(...from)) }));

// What the light does to a surface: colour * by + plus. As three.js has it for a Phong
// material, looking straight at the surface.
export function lightOn(normal) {
  let [by, plus] = [AMBIENT, 0];
  for (const { power, to } of lamps) {
    const facing = Math.max(0, to.reduce((sum, n, i) => sum + n * normal[i], 0));
    by += power * facing;
    plus += power * facing * HIGHLIGHT * (SHINE / 2 + 1) * 0.25 * ((1 + facing) / 2) ** (SHINE / 2);
  }
  return { by, plus };
}

// How a colour like #2a74c7 looks on a side of the avatar that faces that way.
export function seenAs(colour, normal) {
  const { by, plus } = lightOn(normal);
  return `rgb(${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(colour.slice(i, i + 2), 16) * by + plus * 255))).join(' ')})`;
}
