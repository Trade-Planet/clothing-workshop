// Draws the garment unfolded, as pieces in the avatar's real shape and size. Lit like the
// avatar if wanted, every spot by the way it faces there, so both show the same colours.

import * as THREE from 'three';
import { KINDS, SIZE, trace } from './layout.js';
import { AMBIENT, LAMPS, SHINE } from './light.js';
import { mix, weights } from './net.js';

const number = (n) => n.toFixed(5);
// Paint over what is under it. Paint has its colours multiplied by how solid it is.
const LOOK = {
  vertexShader: `varying vec2 at; varying vec3 faces;
    void main() {
      at = uv;
      faces = normal;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `uniform sampler2D paint; uniform sampler2D under; uniform bool lit; uniform bool underLit;
    varying vec2 at; varying vec3 faces;
    void main() {
      vec4 over = texture2D(paint, at);
      vec3 below = texture2D(under, at).rgb;
      if (lit) { // the same sums as lightOn in light.js
        vec3 n = normalize(faces);
        float by = ${number(AMBIENT)}, plus = 0.0, on;
        ${LAMPS.map(({ power, from }) => `
        on = ${number(power)} * max(0.0, dot(n, normalize(vec3(${from.map(number).join(', ')}))));
        by += on;
        plus += on * ${number((0x11 / 255) * (SHINE / 2 + 1) * 0.25)} * pow((1.0 + on / ${number(power)}) / 2.0, ${number(SHINE / 2)});`).join('')}
        over.rgb = min(over.rgb * by + plus * over.a, vec3(over.a));
        if (underLit) below = min(below * by + plus, vec3(1.0));
      }
      gl_FragColor = vec4(over.rgb + below * (1.0 - over.a), 1.0);
    }`,
};

export function createFlat(canvas, skin) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  const camera = new THREE.OrthographicCamera();
  camera.position.z = 1;

  // The pelvis and the legs share a few pixels, so the pelvis has a picture of its own.
  const SHEETS = { flat: (z) => !z.on.hidden && z.on.part !== 'Pelvis', art: (z) => !z.on.hidden && z.on.part === 'Pelvis' };
  const garments = Object.fromEntries(Object.entries(KINDS).map(([name, kind]) => {
    const materials = {};
    for (const [sheet, wants] of Object.entries(SHEETS)) {
      if (!kind.zones.some(wants)) continue;
      const [paint, under] = [0, 1].map(() => {
        const picture = document.createElement('canvas');
        picture.width = picture.height = SIZE;
        const map = new THREE.CanvasTexture(picture);
        map.anisotropy = 8;
        map.premultiplyAlpha = true;
        return map;
      });
      materials[sheet] = new THREE.ShaderMaterial({
        ...LOOK, side: THREE.DoubleSide,
        uniforms: { paint: { value: paint }, under: { value: under }, lit: { value: false }, underLit: { value: false } },
      });
    }
    return [name, { scene: new THREE.Scene(), materials }];
  }));

  // Lays the pieces out in the shape of the body in use.
  function shape() {
    for (const [name, { scene, materials }] of Object.entries(garments)) {
      for (const mesh of scene.children) mesh.geometry.dispose();
      scene.clear();
      for (const [sheet, material] of Object.entries(materials)) {
        const zones = KINDS[name].zones.filter(SHEETS[sheet]);
        for (const piece of new Set(zones.map((z) => z.piece))) {
          const tiles = zones.filter((z) => z.piece === piece).flatMap((z) => z.tiles);
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(tiles.flatMap((t) => t.flat.flatMap(([x, y]) => [x, y, 0])), 3));
          geometry.setAttribute('uv', new THREE.Float32BufferAttribute(tiles.flatMap((t) => t.uv.flatMap(([u, v]) => [u / SIZE, 1 - v / SIZE])), 2));
          geometry.setAttribute('normal', new THREE.Float32BufferAttribute(tiles.flatMap((t) => [...t.face.normal, ...t.face.normal, ...t.face.normal]), 3));
          const mesh = new THREE.Mesh(geometry, material);
          mesh.userData = { tiles, part: zones.find((z) => z.piece === piece).on.part };
          mesh.name = piece;
          mesh.frustumCulled = false;
          scene.add(mesh);
        }
      }
    }
  }
  shape();

  // Every zone in its guide colour, and the words that say which side is the front.
  function drawGuide(ctx, { zones, words = [] }) {
    ctx.save();
    for (const { shapes, guide } of zones) {
      trace(ctx, shapes);
      ctx.fillStyle = guide;
      ctx.fill('evenodd');
    }
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 26px "Segoe UI", sans-serif';
    for (const [text, x, y] of words) ctx.fillText(text, x, y);
    ctx.restore();
  }

  return {
    shape,
    // Puts a design on the pieces, over the guide's colours if guide is on. Without
    // it, parts with no paint are black as on the avatar, or skin if there is no paint at all.
    // lit: whether to show it in the light the avatar is in. The guide stays as it is.
    wear(design, guide, lit) {
      for (const [sheet, { uniforms }] of Object.entries(garments[design.kind].materials)) {
        const { paint, under } = uniforms;
        const ctx = under.value.image.getContext('2d');
        ctx.fillStyle = guide || design.isEmpty() ? skin : '#000';
        ctx.fillRect(0, 0, SIZE, SIZE);
        if (guide) drawGuide(ctx, KINDS[design.kind]);
        const top = paint.value.image.getContext('2d');
        top.clearRect(0, 0, SIZE, SIZE);
        top.drawImage(design[sheet], 0, 0);
        paint.value.needsUpdate = under.value.needsUpdate = true;
        uniforms.lit.value = lit;
        uniforms.underLit.value = !guide;
      }
    },
    // Takes over which way every spot faces from the avatar. trianglesOf: see body.js.
    face(trianglesOf) {
      for (const mesh of Object.values(garments).flatMap(({ scene }) => scene.children)) {
        const { tiles, part } = mesh.userData;
        const triangles = trianglesOf(part);
        const found = new Map(); // triangle of the net -> the normals at its corners
        for (const { face } of tiles) {
          if (found.has(face)) continue;
          let best = { off: 1 }; // the same triangle has its corners on the same template pixels
          for (const { uv, normals } of triangles) {
            for (let turn = 0; turn < 3; turn++) {
              const off = face.uv.reduce((sum, [x, y], i) => sum + Math.hypot(x - uv[(i + turn) % 3][0], y - uv[(i + turn) % 3][1]), 0);
              if (off < best.off) best = { off, normals: [0, 1, 2].map((i) => normals[(i + turn) % 3]) };
            }
          }
          found.set(face, best.normals ?? [face.normal, face.normal, face.normal]);
        }
        const { normal } = mesh.geometry.attributes;
        normal.array.set(tiles.flatMap(({ face, uv }) => uv.flatMap(([u, v]) => mix(found.get(face), weights(face.uv, u, v)))));
        normal.needsUpdate = true;
      }
    },
    // view: { scale, x, y }, where the pieces are in the canvas, which is w by h. zones: those to show.
    draw(kind, view, w, h, zones) {
      const ratio = window.devicePixelRatio || 1;
      if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
      const size = renderer.getSize(new THREE.Vector2());
      if (size.x !== w || size.y !== h) renderer.setSize(w, h);
      // The flat view counts down the screen, so top and bottom are the other way round.
      Object.assign(camera, { left: -view.x / view.scale, right: (w - view.x) / view.scale, top: -view.y / view.scale, bottom: (h - view.y) / view.scale });
      camera.updateProjectionMatrix();
      const { scene } = garments[kind];
      for (const mesh of scene.children) mesh.visible = zones.some((z) => z.piece === mesh.name);
      renderer.render(scene, camera);
    },
  };
}
