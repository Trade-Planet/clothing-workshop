// The avatars in 3D: the one in use wears the designs live, shows all of its parts or only some,
// together or pulled apart, and says which template pixel is under the pointer.

import * as THREE from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import { OBJLoader } from './lib/OBJLoader.js';
import { BEND, CUTS, SIZE } from './layout.js';
import { AMBIENT, LAMPS, SHINE } from './light.js';

export const SKIN = '#c8c8c8';
const SLOTS = { Head: 'face', Pelvis: 'pants', LeftLeg: 'pants', RightLeg: 'pants' }; // the rest is shirt

// How far each part moves when they are pulled apart. Hands and shoes move with
// their arm or leg, and then END_GAP further along it.
const END_GAP = 0.3;
const APART = {
  Head: [0, 0.4, 0], Torso: [0, 0, 0],
  RightArm: [-0.55, 0, 0], LeftArm: [0.55, 0, 0],
  Pelvis: [0, -0.35, 0], RightLeg: [-0.28, -0.75, 0], LeftLeg: [0.28, -0.75, 0],
};
const VIEWS = {
  angle: [-Math.sin(0.4), 0.3, Math.cos(0.4)],
  front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0],
  top: [0, 1, 0.001], bottom: [0, -1, 0.001], 'angle back': [Math.sin(0.4), 0.3, -Math.cos(0.4)],
};

const cutEnd = new THREE.MeshPhongMaterial({ shininess: SHINE, color: '#82868a' }); // where a limb is cut through

// The lines where the body bends: a light one with dark ones a pixel beside and below it,
// to show on any colour. They lie just above the surface.
const pixel = { value: new THREE.Vector2() }; // the size of one, where the whole picture is 2 by 2
const lineLook = (colour, alpha, shift) => new THREE.ShaderMaterial({
  uniforms: { pixel, colour: { value: new THREE.Vector4(colour, colour, colour, alpha) }, shift: { value: new THREE.Vector2(...shift) } },
  vertexShader: `uniform vec2 pixel; uniform vec2 shift;
    void main() {
      vec4 seen = modelViewMatrix * vec4(position, 1.0);
      seen.xyz *= 0.998; // a little nearer
      gl_Position = projectionMatrix * seen;
      gl_Position.xy += pixel * shift * gl_Position.w;
    }`,
  fragmentShader: 'uniform vec4 colour; void main() { gl_FragColor = colour; }',
  transparent: true,
  depthWrite: false,
});
const LINE_LOOKS = [lineLook(0, 0.4, [1, 0]), lineLook(0, 0.4, [0, -1]), lineLook(1, 0.7, [0, 0])];
function bendLines(geometry) {
  const edges = new THREE.EdgesGeometry(geometry, BEND);
  return new THREE.Group().add(...LINE_LOOKS.map((look) => {
    const lines = new THREE.LineSegments(edges, look);
    lines.raycast = () => {}; // the mouse goes through them
    return lines;
  }));
}

// Cuts an arm or leg in two at a line across its template picture. Each half gets
// a lid, so you don't look into a hollow limb. Returns null if the line misses it.
function cutLimb({ attributes }, line) {
  const names = ['position', 'normal', 'uv'];
  const corner = (i) => names.flatMap((name) => {
    const { array, itemSize } = attributes[name];
    return [...array.slice(i * itemSize, (i + 1) * itemSize)];
  });
  const below = (v) => { // pixels under the line
    const d = (1 - v[7]) * SIZE - line;
    return Math.abs(d) < 0.001 ? 0 : d;
  };
  const halves = { upper: [], lower: [] };
  const rim = []; // edges [a, b] of the cut, running round it as the lower half's lid needs

  for (let i = 0; i < attributes.position.count; i += 3) {
    const triangle = [corner(i), corner(i + 1), corner(i + 2)];
    for (const [half, sign] of [['upper', -1], ['lower', 1]]) {
      if (!triangle.some((v) => below(v) * sign > 0)) continue;
      const kept = [];
      triangle.forEach((a, k) => {
        const b = triangle[(k + 1) % 3];
        const [da, db] = [below(a), below(b)];
        if (da * sign >= 0) kept.push(a);
        if (da * db < 0) kept.push(a.map((n, j) => n + ((b[j] - n) * da) / (da - db)));
      });
      for (let k = 2; k < kept.length; k++) halves[half].push(kept[0], kept[k - 1], kept[k]);
      if (half === 'upper') continue;
      kept.forEach((a, k) => {
        const b = kept[(k + 1) % kept.length];
        if (!below(a) && !below(b)) rim.push([b, a].map((v) => new THREE.Vector3(...v)));
      });
    }
  }
  if (!rim.length) return null;

  const middle = new THREE.Vector3();
  for (const [a] of rim) middle.addScaledVector(a, 1 / rim.length);
  const up = new THREE.Vector3(); // from the hand to the arm
  for (const [a, b] of rim) up.add(a.clone().sub(middle).cross(b.clone().sub(middle)));
  up.normalize();

  const build = (corners) => {
    const geometry = new THREE.BufferGeometry();
    for (const [name, from, to] of [['position', 0, 3], ['normal', 3, 6], ['uv', 6, 8]]) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(corners.flatMap((v) => v.slice(from, to)), to - from));
    }
    geometry.computeBoundingBox();
    return geometry;
  };
  // The rim's points in order round the middle, so the lid's slices share their edges and leave no cracks.
  const across = rim[0][0].clone().sub(middle).projectOnPlane(up).normalize();
  const along = up.clone().cross(across);
  const round = rim.map(([a]) => {
    const spoke = a.clone().sub(middle);
    return { a, turn: Math.atan2(spoke.dot(along), spoke.dot(across)) };
  }).sort((p, q) => p.turn - q.turn).map((p) => p.a);
  const lid = (normal, order) => new THREE.Mesh(
    build(round.flatMap((a, i) => [middle, ...order([a, round[(i + 1) % round.length]])].map((p) => [...p, ...normal, 0, 0]))), cutEnd);
  return {
    up,
    upper: build(halves.upper),
    lower: build(halves.lower),
    upperLid: lid(up.clone().negate(), ([a, b]) => [b, a]),
    lowerLid: lid(up, (edge) => edge),
  };
}

export function createBody(mount, { onFrame }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 200);
  scene.add(camera);

  scene.add(new THREE.AmbientLight(0xffffff, AMBIENT));
  for (const { power, from } of LAMPS) {
    const lamp = new THREE.DirectionalLight(0xffffff, power);
    lamp.position.set(...from);
    scene.add(lamp);
  }

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  mount.prepend(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.minDistance = 0.4;
  controls.maxDistance = 30;
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };

  let dirty = true;
  const view = { who: null, pose: 'normal', parts: null, apart: false, lines: null };
  const avatars = {}; // who -> pose -> { stamp, group, meshes: { Torso: mesh, ... } }

  // ---- textures: one canvas per garment --------------------------------------

  const textures = {};
  for (const slot of ['shirt', 'pants', 'face']) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = slot === 'face' ? 512 : SIZE;
    textures[slot] = new THREE.CanvasTexture(canvas);
    textures[slot].anisotropy = renderer.capabilities.getMaxAnisotropy(); // sharp on sides seen almost edge-on too
    wear(slot, null);
  }
  // Without a picture that part of the body is bare. In clothes, see-through pixels
  // are left as they are: the avatar shows their own colour, like BrickPlanet's.
  function wear(slot, picture) {
    const { image } = textures[slot];
    const ctx = image.getContext('2d');
    ctx.clearRect(0, 0, image.width, image.height);
    if (!picture || slot === 'face') {
      ctx.fillStyle = SKIN;
      ctx.fillRect(0, 0, image.width, image.height);
    }
    if (picture) ctx.drawImage(picture, 0, 0, image.width, image.height);
    textures[slot].needsUpdate = true;
    dirty = true;
  }

  // ---- avatar ----------------------------------------------------------------

  async function loadPose(who, pose, url, stamp) {
    const poses = avatars[who] ??= {};
    if (poses[pose]?.stamp === stamp) return;
    const res = await fetch(url);
    if (!res.ok) throw new Error('its file could not be read');
    const group = new OBJLoader().parse(await res.text());
    const meshes = {};
    for (const mesh of [...group.children]) {
      const part = [mesh.material].flat()[0].name.replace(/\.\d+$/, ''); // the arm-out file ends names in .003
      if (!(part in APART)) continue;
      const slot = SLOTS[part] ?? 'shirt';
      const apart = new THREE.Vector3(...APART[part]);
      mesh.material = new THREE.MeshPhongMaterial({ shininess: SHINE, map: textures[slot] });
      mesh.geometry.computeBoundingBox();
      mesh.userData = { slot, part, apart };
      const cut = part in CUTS ? cutLimb(mesh.geometry, CUTS[part][1]) : null;
      if (!cut) {
        meshes[part] = mesh;
        continue;
      }
      // Shown as the whole limb while its halves are together, so there is no seam.
      const [upper, lower] = [[cut.upper, cut.upperLid], [cut.lower, cut.lowerLid]].map(([geometry, lid]) => (
        new THREE.Mesh(geometry, mesh.material).add(lid)));
      upper.userData = { slot, part, apart, other: lower, whole: mesh };
      lower.userData = { slot, part, apart: apart.clone().addScaledVector(cut.up, -END_GAP), other: upper, whole: mesh };
      group.add(upper, lower);
      meshes[part] = upper;
      meshes[CUTS[part][0]] = lower;
    }
    if (poses[pose]) {
      scene.remove(poses[pose].group);
      poses[pose].group.traverse((o) => { o.geometry?.dispose(); if (o.material?.map) o.material.dispose(); });
    }
    const lines = [];
    for (const mesh of group.children) {
      if (!mesh.userData.slot) continue;
      lines.push(bendLines(mesh.geometry));
      mesh.add(lines.at(-1));
    }
    poses[pose] = { stamp, group, meshes, lines };
    scene.add(group);
    settle();
  }

  const goalOf = (mesh) => (view.apart ? mesh.userData.apart : new THREE.Vector3());
  const shown = (part) => !view.parts || view.parts.includes(part);
  const current = () => avatars[view.who]?.[view.pose] ?? Object.values(avatars[view.who] ?? {})[0];

  // Shows the right pose and parts. Parts slide to their places in the frame loop.
  function settle() {
    for (const pose of Object.values(avatars).flatMap((poses) => Object.values(poses))) {
      pose.group.visible = pose === current();
      for (const [part, mesh] of Object.entries(pose.meshes)) mesh.userData.shown = shown(part);
      for (const lines of pose.lines) lines.visible = lines.parent.userData.slot === view.lines;
    }
    dirty = true;
  }

  // ---- camera ----------------------------------------------------------------

  let glide = null; // { target, distance, dir } the camera is easing to

  // Centres the picture between the button bars. Returns how much of the height is free.
  function centre() {
    const { clientWidth: w, clientHeight: h } = mount;
    const top = mount.querySelector('.float.top').offsetHeight + 14;
    const bottom = mount.querySelector('.float.bottom').offsetHeight + 14;
    camera.setViewOffset(w, h, 0, (bottom - top) / 2, w, h);
    return Math.max(0.3, (h - top - bottom) / h);
  }

  // The boxes round the parts on show, where they belong.
  const boxes = () => Object.entries(current()?.meshes ?? {}).filter(([part]) => shown(part))
    .map(([, mesh]) => mesh.geometry.boundingBox.clone().translate(goalOf(mesh)));

  function frame(name) {
    const box = new THREE.Box3();
    for (const one of boxes()) box.union(one);
    if (box.isEmpty()) return;
    const ball = box.getBoundingSphere(new THREE.Sphere());
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const tightest = Math.atan(half * Math.min(centre(), camera.aspect));
    const dir = name ? new THREE.Vector3(...VIEWS[name]) : camera.position.clone().sub(controls.target);
    glide = { target: ball.center, distance: (ball.radius / Math.sin(tightest)) * 1.02, dir: dir.normalize() };
    dirty = true;
  }

  function ease(seconds) {
    const step = 1 - Math.exp(-seconds * 10);
    let moving = false;

    const meshes = Object.values(current()?.meshes ?? {});
    for (const mesh of meshes) {
      const goal = goalOf(mesh);
      if (mesh.position.distanceTo(goal) < 0.001) mesh.position.copy(goal);
      else { mesh.position.lerp(goal, step); moving = true; }
    }
    for (const mesh of meshes) {
      const { shown: wanted, other, whole } = mesh.userData;
      const joined = !!other && wanted && other.userData.shown && mesh.position.distanceTo(other.position) < 0.001;
      mesh.visible = wanted && !joined;
      if (!whole) continue;
      whole.visible = joined;
      whole.position.copy(mesh.position);
    }
    if (glide) {
      const offset = camera.position.clone().sub(controls.target);
      const distance = offset.length();
      const dir = offset.normalize();
      const left = dir.distanceTo(glide.dir) + controls.target.distanceTo(glide.target) + Math.abs(distance - glide.distance);
      const by = left < 0.003 ? 1 : step;
      // Going to the opposite side has no direct way through: swing round instead.
      if (dir.dot(glide.dir) < -0.98) dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.2);
      dir.lerp(glide.dir, by).normalize();
      controls.target.lerp(glide.target, by);
      camera.position.copy(controls.target).addScaledVector(dir, distance + (glide.distance - distance) * by);
      if (by === 1) glide = null;
      moving = true;
    }
    if (moving) dirty = true;
  }

  // The wheel glides instead of jumping, and leaves the angle alone.
  mount.addEventListener('wheel', (e) => {
    if (e.target !== renderer.domElement) return;
    e.preventDefault();
    e.stopPropagation();
    const pixels = e.deltaY * (e.deltaMode === 1 ? 33 : 1) * (e.ctrlKey ? 5 : 1);
    const offset = camera.position.clone().sub(controls.target);
    const from = glide?.distance ?? offset.length();
    glide = {
      target: glide?.target ?? controls.target.clone(),
      dir: glide?.dir ?? offset.clone().normalize(),
      distance: THREE.MathUtils.clamp(from * Math.exp(THREE.MathUtils.clamp(pixels, -240, 240) * 0.0015), controls.minDistance, controls.maxDistance),
    };
  }, { capture: true, passive: false });
  controls.addEventListener('start', () => { glide = null; });

  let framed = false;
  new ResizeObserver(() => {
    const w = Math.max(1, mount.clientWidth);
    const h = Math.max(1, mount.clientHeight);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(w, h);
    pixel.value.set(2 / renderer.domElement.width, 2 / renderer.domElement.height);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (framed) frame();
    renderer.render(scene, camera);
  }).observe(mount);

  // Draws the avatar from one of VIEWS on a canvas, and leaves the page's own view as it is.
  // parts: a list of names, or null for all.
  function picture(name, ctx, x, y, w, h, { parts = null, apart = false } = {}) {
    const before = [{ ...view }, glide, Object.values(current()?.meshes ?? {}).map((mesh) => [mesh, mesh.position.clone()])];
    Object.assign(view, { parts, apart, lines: null });
    glide = null;
    settle();
    ease(Infinity);
    const corners = boxes().flatMap(({ min, max }) => [min.x, max.x].flatMap((a) => [min.y, max.y].flatMap((b) => [min.z, max.z].map((c) => new THREE.Vector3(a, b, c)))));
    if (corners.length) {
      const eye = new THREE.PerspectiveCamera(30, w / h, 0.05, 200);
      const middle = new THREE.Box3().setFromPoints(corners).getCenter(new THREE.Vector3());
      eye.position.set(...VIEWS[name]).normalize();
      eye.lookAt(0, 0, 0);
      // As close as it can be with every corner in the picture.
      const up = Math.tan(THREE.MathUtils.degToRad(15)) * 0.96;
      const turned = eye.quaternion.clone().invert();
      const far = Math.max(...corners.map((c) => {
        const p = c.sub(middle).applyQuaternion(turned);
        return p.z + Math.max(Math.abs(p.x) / (up * eye.aspect), Math.abs(p.y) / up);
      }));
      eye.position.multiplyScalar(far).add(middle);
      const size = renderer.getSize(new THREE.Vector2());
      const ratio = renderer.getPixelRatio();
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.render(scene, eye);
      ctx.drawImage(renderer.domElement, x, y);
      renderer.setPixelRatio(ratio);
      renderer.setSize(size.x, size.y);
    }
    Object.assign(view, before[0]);
    glide = before[1];
    for (const [mesh, at] of before[2]) mesh.position.copy(at);
    settle();
    ease(0);
    renderer.render(scene, camera);
  }

  let last = 0;
  renderer.setAnimationLoop((time) => {
    onFrame();
    ease(Math.min(0.05, (time - last) / 1000));
    last = time;
    if (controls.update() || dirty) {
      dirty = false;
      renderer.render(scene, camera);
    }
  });

  // ---- pointing --------------------------------------------------------------

  const ray = new THREE.Raycaster();
  // The template pixel at a point of the window: { slot, part, u, v }, or null beside the avatar.
  function pick({ clientX, clientY }) {
    const rect = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera({
      x: ((clientX - rect.left) / rect.width) * 2 - 1,
      y: 1 - ((clientY - rect.top) / rect.height) * 2,
    }, camera);
    const meshes = (current()?.group.children ?? []).filter((m) => m.visible);
    const hit = ray.intersectObjects(meshes)[0];
    if (!hit || hit.object.material === cutEnd) return null;
    const { slot, part } = hit.object.userData;
    return { slot, part, u: hit.uv.x * SIZE, v: (1 - hit.uv.y) * SIZE };
  }

  return {
    canvas: renderer.domElement,
    controls,
    wear,
    pick,
    picture,
    loadPose,
    frame,
    // The triangles of a part as it is posed now: { uv: corners on the template, normals: the way it faces there }.
    trianglesOf(part) {
      const mesh = current()?.meshes[part];
      if (!mesh) return [];
      const { uv, normal } = (mesh.userData.whole ?? mesh).geometry.attributes;
      return Array.from({ length: uv.count / 3 }, (_, i) => {
        const corners = [i * 3, i * 3 + 1, i * 3 + 2];
        return {
          uv: corners.map((c) => [uv.getX(c) * SIZE, (1 - uv.getY(c)) * SIZE]),
          normals: corners.map((c) => [normal.getX(c), normal.getY(c), normal.getZ(c)]),
        };
      });
    },
    // Which avatar to show, one of those that loadPose() has got.
    use(who) {
      view.who = who;
      settle();
    },
    // Shows where the body bends on the parts that wear a garment, or null for none.
    showLines(slot) {
      view.lines = slot;
      settle();
    },
    // changes: any of { pose, parts, apart }. parts is a list of names, or null for all.
    show(changes, viewName) {
      Object.assign(view, changes);
      settle();
      frame(viewName);
      if (!framed) { // first time: start there, don't fly in
        framed = true;
        if (glide) {
          controls.target.copy(glide.target);
          camera.position.copy(glide.target).addScaledVector(glide.dir, glide.distance);
        }
      }
    },
  };
}
