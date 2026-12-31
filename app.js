// Clothing Workshop page: the tools, the flat template and everything that links
// them to the avatar.

import { KINDS, SIZE } from './layout.js';
import { BODIES, SCALE, around, asOn, boxOf, sideOf, spotAt, spotOn, useBody, zonesNear } from './net.js';
import { Design, asCloth, dropLayers, drawText, keep, keepLayers, layersOf, makeCanvas, pack, pixelsOf, recall } from './design.js';
import { SKIN, createBody } from './body.js';
import { createFlat } from './flat.js';
import { seenAs } from './light.js';
import { createPicker } from './picker.js';
import { createGuide } from './guide.js';
import { shadesFor } from './shading.js';
import { drawShape, readShape, shapeIn } from './shape.js';
import { drawSheet, readSheet, sheetIn } from './sheet.js';
import * as host from './host.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const stem = (name) => name.replace(/\.[^.]+$/, '');
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

// ---- settings --------------------------------------------------------------

const STORE = 'brickplanet-clothing-workshop';
const settings = {
  kind: 'shirt', avatar: 'male', tool: 'fill', colour: '#2a74c7', second: '#ffffff', recent: [],
  target: 'side', pattern: 'solid', patternSize: 20, brush: 16, oneSide: false, mirror: false,
  guide: true, bends: false, lit: true, autosave: true, history: true, welcomed: false, news: null, warned: 0, parts: 'all', apart: '', pose: 'normal',
  ...JSON.parse(localStorage.getItem(STORE) ?? '{}'),
};
const saveSettings = () => localStorage.setItem(STORE, JSON.stringify(settings));
if (!BODIES.includes(settings.avatar)) [settings.avatar] = BODIES;
useBody(settings.avatar);

const designs = { shirt: new Design('shirt'), pants: new Design('pants') };
const design = () => designs[settings.kind];
const layout = () => KINDS[settings.kind];

// Which parts of the body to show, on the avatar and the flat view: [its button, what it says, the avatar's pieces or null for all]
function partList() {
  const { parts, title } = layout();
  return [['all', 'Whole body', null], ['mine', `${title} only`, Object.values(parts).flat()], ...Object.entries(parts).map(([name, list]) => [name, name, list])];
}
const partShown = () => partList().find(([key]) => key === settings.parts) ?? partList()[0];
const partial = () => !['all', 'mine'].includes(partShown()[0]); // not the whole garment
const onShow = (zone) => partShown()[2]?.includes(zone.piece) ?? true;
const flatZones = () => layout().zones.filter((z) => !z.on.hidden && onShow(z)); // those on the flat view
const flatLabels = () => layout().net.labels.filter(([text]) => !partial() || layout().parts[text.split(',')[0]].every((piece) => partShown()[2].includes(piece)));

// Where BrickPlanet takes new clothing.
const UPLOAD = { shirt: 'https://www.brickplanet.com/shop/new/6', pants: 'https://www.brickplanet.com/shop/new/7' };

let toastTimer;
// upload: 'shirt' or 'pants', to offer a link to where BrickPlanet takes those.
function toast(text, ms = 2600, upload = null) {
  const box = $('#toast');
  box.textContent = text;
  if (upload) box.append(' ', Object.assign(document.createElement('a'), { textContent: 'Upload it to BrickPlanet', href: UPLOAD[upload] }));
  box.classList.add('show');
  const hide = () => {
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (box.matches(':hover, :focus-within')) hide(); // still being used
      else box.classList.remove('show');
    }, ms);
  };
  hide();
}

// The upload pages only show to people who are logged in, so say that first.
window.addEventListener('click', (e) => {
  const kind = Object.keys(UPLOAD).find((k) => UPLOAD[k] === e.target.closest?.('a')?.href);
  if (!kind) return;
  e.preventDefault();
  $('#leaving-folder').textContent = host.folderOf();
  $('#leaving-go').value = kind;
  $('#leaving').showModal();
});
$('#leaving-go').onclick = () => {
  window.open(UPLOAD[$('#leaving-go').value], '_blank', 'noopener,noreferrer');
  $('#leaving').close();
};
$('#leaving-stay').onclick = () => $('#leaving').close();
$('#leaving').addEventListener('close', () => $('#toast a')?.blur()); // or the message would stay

// ---- every frame: put changed designs on the avatar and the flat view --------

let flatDirty = true; // the flat view has to be drawn again
let piecesDirty = true; // and what is on its pieces has changed
const keepTimers = {};
const unkept = new Map(); // garment -> the number of its latest change that is not kept yet
const unsaved = new Map(); // garment -> the number of its latest change since Save
let changes = 0;
const ready = Promise.all(Object.values(designs).map((d) => recall(d).catch((err) => console.warn(err))));
let recalled = false;

function onFrame() {
  for (const d of Object.values(designs)) {
    if (!d.changed) continue;
    const art = d.compose();
    body.wear(d.kind, d.isEmpty() ? null : art);
    piecesDirty = flatDirty = true;
    thumbsSoon();
    if (!recalled) continue; // never store an empty page over kept work
    unkept.set(d.kind, ++changes);
    if (d.isEmpty()) unsaved.delete(d.kind);
    else unsaved.set(d.kind, changes);
    clearTimeout(keepTimers[d.kind]);
    if (settings.autosave) keepTimers[d.kind] = setTimeout(() => keepNow(d, 'Autosaved'), 600);
    drawKept();
  }
  if (flatDirty) {
    flatDirty = false;
    drawFlat();
  }
}
const body = createBody($('#body'), { onFrame });

// ---- autosave: keeps designs in this browser, so closing the page loses nothing ---

const drawKept = (done = '') => { $('#kept').textContent = !unkept.size ? done : settings.autosave ? 'Saving…' : 'Not saved'; };

async function keepNow(d, done) {
  clearTimeout(keepTimers[d.kind]);
  const change = unkept.get(d.kind);
  try {
    await keep(d);
    if (unkept.get(d.kind) === change) unkept.delete(d.kind); // nothing changed in the meantime
    drawKept(done);
  } catch (err) {
    console.warn(err);
    $('#kept').textContent = 'Autosave failed';
  }
}

$('#autosave').checked = settings.autosave;
$('#autosave').addEventListener('change', (e) => {
  settings.autosave = e.target.checked;
  saveSettings();
  for (const d of Object.values(designs)) {
    clearTimeout(keepTimers[d.kind]);
    if (settings.autosave && unkept.has(d.kind)) keepNow(d, 'Autosaved');
  }
  drawKept();
});
// The browser asks in its own words whether to leave, also after Ctrl+W. Autosave has the work
// by then, but not the history, and closing a design by accident is a nuisance anyway.
window.addEventListener('beforeunload', (e) => {
  if (!unsaved.size && (settings.autosave || !unkept.size)) return;
  e.preventDefault();
  e.returnValue = true; // for older browsers
});

// ---- flat view -------------------------------------------------------------

const flat = $('#marks'); // outlines, brush and handles, over the pieces
const flatCtx = flat.getContext('2d');
const pieces = createFlat($('#pieces'), SKIN);
const view = { scale: 1, x: 0, y: 0, touched: false };
let pointer = null; // the spot under the mouse, on either view

function fit() {
  const { clientWidth: w, clientHeight: h } = $('#flat');
  const [width, height] = layout().net.size;
  const { left, right, top, bottom } = boxOf(!partial() ? [[0, 0], [width, height]] : [
    ...flatZones().flatMap(({ bounds: b }) => [[b.left, b.top], [b.right, b.bottom]]),
    ...flatLabels().flatMap(([, x, y]) => [[x, y - 5], [x, y + 5]])]);
  const above = $('#flat .stack').offsetHeight + 22; // room for the buttons
  const free = h - above - $('#flat .float.bottom').offsetHeight - 26;
  view.scale = clamp(Math.min((w - 40) / (right - left), free / (bottom - top)), 0.1, 8);
  view.x = w / 2 - ((left + right) / 2) * view.scale;
  view.y = above + free / 2 - ((top + bottom) / 2) * view.scale;
  view.touched = false;
  flatDirty = true;
}
new ResizeObserver(() => {
  const ratio = window.devicePixelRatio || 1;
  flat.width = Math.max(1, $('#flat').clientWidth * ratio);
  flat.height = Math.max(1, $('#flat').clientHeight * ratio);
  flat.style.width = `${$('#flat').clientWidth}px`;
  flat.style.height = `${$('#flat').clientHeight}px`;
  if (!view.touched) fit();
  drawFlat();
}).observe($('#flat'));

function stroke(path, colour, width) {
  flatCtx.strokeStyle = colour;
  flatCtx.lineWidth = width / view.scale;
  flatCtx.lineCap = 'round';
  flatCtx.stroke(path);
}
const outline = (zone, colour, width) => stroke(zone.edge, colour, width);

// Corner and turn handles of the selected sticker, on the flat view.
function handles(s) {
  const w = (s.image.width * s.scale) / 2;
  const h = (s.image.height * s.scale) / 2;
  const at = (x, y) => ({ x: s.x + x * Math.cos(s.turn) - y * Math.sin(s.turn), y: s.y + x * Math.sin(s.turn) + y * Math.cos(s.turn) });
  return { corners: [at(-w, -h), at(w, -h), at(w, h), at(-w, h)], top: at(0, -h), turn: at(0, -h - 26 / view.scale) };
}

// The selected sticker as it lies here, if its handles are there to be used.
function held() {
  const s = design().sticker;
  return s && settings.tool === 'move' && flatZones().some((z) => z.on.id === s.on) ? design().here(s) : null;
}

const CLOSE = 5; // this far beside a side still counts as on it, as there are gaps between them

function drawFlat() {
  const ratio = window.devicePixelRatio || 1;
  const ctx = flatCtx;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, flat.width, flat.height);
  ctx.setTransform(ratio * view.scale, 0, 0, ratio * view.scale, ratio * view.x, ratio * view.y);
  if (piecesDirty) {
    piecesDirty = false;
    pieces.wear(design(), settings.guide, settings.lit);
  }
  const zones = flatZones();
  pieces.draw(settings.kind, view, flat.clientWidth, flat.clientHeight, zones);
  if (settings.bends) { // dark and light, to show on any colour
    for (const { bends } of zones) stroke(bends, 'rgb(0 0 0 / .4)', 2.4);
    for (const { bends } of zones) stroke(bends, 'rgb(255 255 255 / .6)', 0.9);
  }
  for (const zone of zones) outline(zone, 'rgb(255 255 255 / .35)', 1);
  ctx.fillStyle = 'rgb(255 255 255 / .55)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${13 / view.scale}px "Segoe UI", sans-serif`;
  for (const [text, x, y] of flatLabels()) ctx.fillText(text, x, y);

  if (pointer && pointer.off <= CLOSE && (settings.tool === 'fill' || (settings.oneSide && ['brush', 'eraser'].includes(settings.tool)))) {
    for (const zone of settings.tool === 'fill' ? fillZones(pointer.zone).filter(onShow) : [pointer.zone]) outline(zone, '#6db1f7', 2);
  }
  if (pointer && ['brush', 'eraser'].includes(settings.tool)) {
    for (const [colour, width] of [['#000', 3], ['#fff', 1.2]]) {
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, settings.brush / 2, 0, Math.PI * 2);
      ctx.strokeStyle = colour;
      ctx.lineWidth = width / view.scale;
      ctx.stroke();
    }
  }
  const s = held();
  if (s) {
    const { corners, top, turn } = handles(s);
    ctx.strokeStyle = '#6db1f7';
    ctx.lineWidth = 1.5 / view.scale;
    ctx.beginPath();
    corners.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p.x, p.y));
    ctx.closePath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(turn.x, turn.y);
    ctx.stroke();
    for (const p of [...corners, turn]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6 / view.scale, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.stroke();
    }
  }
}

// The spot of the garment under the mouse, on the flat view. Beside it, the nearest one.
function flatSpot(e) {
  const rect = flat.getBoundingClientRect();
  return { ...spotAt(flatZones(), (e.clientX - rect.left - view.x) / view.scale, (e.clientY - rect.top - view.y) / view.scale), onFlat: true };
}

flat.addEventListener('wheel', (e) => {
  e.preventDefault();
  const rect = flat.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;
  const next = clamp(view.scale * Math.exp(-clamp(e.deltaY * (e.deltaMode === 1 ? 33 : 1), -240, 240) * 0.0016), 0.15, 16);
  view.x = mx - (mx - view.x) * (next / view.scale);
  view.y = my - (my - view.y) * (next / view.scale);
  view.scale = next;
  view.touched = true;
  flatDirty = true;
}, { passive: false });

// ---- using the tools, on the flat view or the avatar -------------------------

function fillZones(zone) {
  const { zones, main } = layout();
  let picked = [zone];
  if (settings.target === 'all') return zones.filter(partial() ? onShow : (z) => main.includes(z.group));
  if (settings.target === 'part') {
    picked = zones.filter((z) => z.group === zone.group);
  }
  if (settings.mirror) picked = [...picked, ...picked.map((z) => z.mirror)];
  return [...new Set(picked)];
}

function useColour(colour) {
  settings.recent = [colour, ...settings.recent.filter((c) => c !== colour)].slice(0, 12);
  saveSettings();
  drawSwatches();
}

const patternName = () => (settings.pattern === 'solid' ? 'Fill' : $(`[data-set=pattern] [value=${settings.pattern}]`).textContent);
const noun = (s) => (s.type === 'text' ? 'text' : 'picture');

let drag = null; // what the pressed pointer is doing

// Goes on with a stroke, to a spot or, off the garment, to null.
function strokeTo(spot) {
  const { last } = drag;
  drag.last = spot;
  if (!spot) return;
  // Joined up, unless the mouse jumped to another part, or to a side that lies next to
  // this one on the flat view but not on the avatar.
  const near = zonesNear(settings.kind, spot.side.part);
  const joined = last && near.includes(last.zone)
    && Math.hypot(...last.at.map((n, i) => n - spot.at[i])) * SCALE <= (drag.solid ? 30 : Math.hypot(last.x - spot.x, last.y - spot.y) * 3 + 6);
  const from = joined ? last : spot;
  const zones = settings.oneSide ? [...new Set(drag.solid ? [from.zone, spot.zone] : [drag.zone])] : near.filter(onShow);
  design().line(from, spot, { size: settings.brush, colour: settings.colour, erase: settings.tool === 'eraser', mirror: settings.mirror, zones });
}

// Starts a tool at a spot. Returns false if there is nothing to do there.
function press(spot, solid) {
  const d = design();
  const { tool } = settings;
  const on = spot.off <= CLOSE;
  if (['fill', 'brush', 'eraser'].includes(tool) && !d.layer.visible) {
    toast(`“${d.layer.name}” is hidden. Tick its box under Layers to paint on it.`);
    return false;
  }

  if (tool === 'fill') {
    if (!on) return false;
    d.remember(`${patternName()}: ${{ side: spot.zone.name, part: spot.zone.group }[settings.target] ?? $('#target-all').textContent}`);
    d.fill(fillZones(spot.zone), { pattern: settings.pattern, colour: settings.colour, second: settings.second, size: settings.patternSize });
    if (settings.pattern !== 'bare') useColour(settings.colour);
    drag = { type: 'done' };
  } else if (tool === 'brush' || tool === 'eraser') {
    if (!on && (settings.oneSide || spot.off > settings.brush / 2)) return false;
    d.remember(`${tool === 'brush' ? 'Brush' : 'Eraser'}: ${spot.zone.name}`);
    drag = { type: 'stroke', last: null, zone: spot.zone, solid };
    strokeTo(spot);
    if (tool === 'brush') useColour(settings.colour);
  } else if (tool === 'picker') {
    const colour = on && d.colourAt(spot);
    if (!colour) toast('Nothing is painted there yet.');
    else setColour(`#${colour.map((n) => n.toString(16).padStart(2, '0')).join('')}`);
    drag = { type: 'done' };
  } else {
    const s = d.select(spot);
    drawSticker();
    drawLayers();
    flatDirty = true;
    if (!s) return false;
    // Held where it was taken, on whichever side the mouse goes.
    const { x, y } = d.here(s);
    drag = { type: 'move', s, from: onSideOf(s, spot), x, y, fresh: true };
  }
  return true;
}

// Where a spot is as seen from the side a sticker is on, going round corners.
function onSideOf(s, spot) {
  if (spot.side.id === s.on || spot.onFlat) return spot;
  const [fold] = around(settings.kind, sideOf(settings.kind, s.on)).get(spot.side) ?? [];
  const [x, y] = fold ? fold.map(spot.x, spot.y) : [s.x, s.y];
  return { x, y };
}

// Goes on with the pressed tool, all the way from the mouse's last place to its new one.
function dragTo(e, spotUnder, step) {
  if (!drag) return;
  if (drag.type === 'stroke') {
    const { clientX: x0, clientY: y0 } = drag.mouse ?? e;
    const n = Math.max(1, Math.ceil(Math.hypot(e.clientX - x0, e.clientY - y0) / step));
    for (let i = 1; i <= n; i++) strokeTo(spotUnder({ clientX: x0 + ((e.clientX - x0) * i) / n, clientY: y0 + ((e.clientY - y0) * i) / n }));
    drag.mouse = { clientX: e.clientX, clientY: e.clientY };
    return;
  }
  if (!['move', 'size', 'turn'].includes(drag.type)) return;
  const spot = spotUnder(e);
  if (!spot) return;
  const d = design();
  if (drag.fresh) { d.remember(`${{ move: 'Move', size: 'Resize', turn: 'Turn' }[drag.type]} ${noun(drag.s)}`); drag.fresh = false; drag.s = d.settle(d.sticker); }
  const { s } = drag;
  if (drag.type === 'move') {
    s.x = drag.x + spot.x - drag.from.x;
    s.y = drag.y + spot.y - drag.from.y;
    s.on = (spot.onFlat ? spotAt(flatZones(), s.x, s.y) : spot).side.id;
  } else if (drag.type === 'size') {
    s.scale = clamp(drag.scale * (Math.hypot(spot.x - s.x, spot.y - s.y) / drag.reach), 0.002, 40);
    drawSticker();
  } else {
    let turn = Math.atan2(spot.y - s.y, spot.x - s.x) + Math.PI / 2;
    const quarter = Math.round(turn / (Math.PI / 4)) * (Math.PI / 4);
    if (Math.abs(turn - quarter) < 0.06) turn = quarter; // settles on straight and diagonal
    s.turn = turn;
    drawSticker();
  }
  d.changed = true;
}

function setPointer(spot) {
  pointer = spot;
  $('#where').textContent = spot && spot.off <= CLOSE ? spot.zone.name : '';
  flatDirty = true;
}

flat.addEventListener('pointerdown', (e) => {
  flat.setPointerCapture(e.pointerId);
  const spot = flatSpot(e);
  const s = held();
  if (e.button === 0 && s) {
    const near = (p) => Math.hypot(p.x - spot.x, p.y - spot.y) * view.scale < 14;
    const { corners, turn } = handles(s);
    if (near(turn)) drag = { type: 'turn', s, fresh: true };
    else if (corners.some(near)) drag = { type: 'size', s, scale: s.scale, reach: Math.hypot(spot.x - s.x, spot.y - s.y), fresh: true };
    if (drag) return;
  }
  if (e.button === 0 && press(spot, false)) {
    drag.mouse = { clientX: e.clientX, clientY: e.clientY };
    return;
  }
  if (e.button !== 0 || settings.tool === 'move') drag = { type: 'pan', x: e.clientX - view.x, y: e.clientY - view.y };
});
flat.addEventListener('pointermove', (e) => {
  if (drag?.type === 'pan') {
    Object.assign(view, { x: e.clientX - drag.x, y: e.clientY - drag.y, touched: true });
    flatDirty = true;
    return;
  }
  const steps = e.getCoalescedEvents?.() ?? [];
  for (const step of steps.length ? steps : [e]) dragTo(step, flatSpot, Math.max(1, 2 * view.scale));
  setPointer(flatSpot(e));
});
flat.addEventListener('pointerleave', () => setPointer(null));
flat.addEventListener('contextmenu', (e) => e.preventDefault());

// On the avatar: a press on the garment uses the tool, a press beside it turns the view.
const bodySpot = (e) => {
  const hit = body.pick(e);
  return hit?.slot === settings.kind ? spotOn(settings.kind, hit.part, hit.u, hit.v) : null;
};
$('#body').addEventListener('pointerdown', (e) => {
  if (e.target !== body.canvas || e.button !== 0) return;
  const spot = bodySpot(e);
  if (!spot || !press(spot, true)) return;
  drag.mouse = { clientX: e.clientX, clientY: e.clientY };
  body.controls.enabled = false;
  body.canvas.setPointerCapture(e.pointerId);
}, { capture: true });
$('#body').addEventListener('pointermove', (e) => {
  if (e.target !== body.canvas || (e.buttons && !drag)) return;
  dragTo(e, bodySpot, 3);
  const spot = bodySpot(e);
  setPointer(spot);
  body.canvas.style.cursor = spot && settings.tool !== 'move' ? 'crosshair' : 'grab';
});
body.canvas.addEventListener('pointerleave', () => setPointer(null));

function release() {
  if (!drag) return;
  drag = null;
  body.controls.enabled = true;
  drawButtons();
}
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', release);

// ---- pictures and text -----------------------------------------------------

// Where a new picture or text goes, if it was not dropped somewhere: { on, x, y } and how wide.
function startPlace() {
  const [on, wide] = layout().start;
  const usual = flatZones().find((z) => z.on.id === on && z.piece === z.on.part);
  const zone = usual ?? flatZones().find((z) => z.on.side === 'front');
  const { left, right, top, bottom } = usual ? zone.on.bounds : zone.bounds;
  return [{ on: zone.on.id, x: (left + right) / 2, y: (top + bottom) / 2 }, usual ? wide : (right - left) * 0.7];
}

async function place(file, spot) {
  const [start, width] = startPlace();
  const at = spot && spot.off < 30 ? { on: spot.side.id, x: spot.x, y: spot.y } : start;
  const image = await createImageBitmap(file);
  design().remember('Add picture');
  design().add({ type: 'picture', file, image, ...at, scale: width / Math.max(image.width, image.height) });
  set('tool', 'move');
}

async function placeFromFolder(picture, spot) {
  try {
    const res = await fetch(host.pictureUrl(picture));
    if (!res.ok) throw new Error();
    await place(await res.blob(), spot);
  } catch {
    toast(`“${picture.file}” can't be opened as a picture.`);
  }
}

async function uploadPictures(files, spot) {
  for (const file of files) {
    try {
      if (templateIn(await createImageBitmap(file).catch(() => ({})))) {
        await openDesign(file, stem(file.name));
        continue;
      }
      await host.save('picture', file.name, file);
      await place(file, spot);
    } catch (err) {
      toast(`“${file.name}” was not added. ${err.message}`, 6000);
    }
  }
}

const FONTS = ['Impact', 'Arial Black', 'Segoe UI', 'Georgia', 'Comic Sans MS', 'Courier New'];

function redrawText(s) {
  s.image = drawText(s);
  design().changed = true;
}

// Makes a control undoable as one step, however long it is dragged or typed in.
function undoable(did, input, apply, of = () => design().sticker) {
  let fresh = true;
  input.addEventListener('input', () => {
    const first = fresh;
    if (first) { design().remember(did); fresh = false; }
    const s = of();
    if (s) apply(s, input);
    design().changed = true;
    if (first) drawButtons();
  });
  input.addEventListener('change', () => { fresh = true; });
  return input;
}

let stickerDrawn = null;
function drawSticker() {
  const s = design().sticker;
  const panel = $('#sticker');
  panel.hidden = !s || settings.tool !== 'move';
  if (panel.hidden) { stickerDrawn = null; return; }

  const sizeOf = () => (s.type === 'text' ? 160 : s.image.width) * design().here(s).scale;
  const degrees = () => Math.round(((s.turn * 180) / Math.PI + 540) % 360 - 180);
  if (stickerDrawn === s.id) { // only the numbers moved: leave what is being typed alone
    if (document.activeElement !== $('#s-size')) $('#s-size').value = Math.sqrt(sizeOf());
    if (document.activeElement !== $('#s-turn')) $('#s-turn').value = degrees();
    return;
  }
  stickerDrawn = s.id;

  const act = (text, run, title = '') => el('button', {
    textContent: text, title,
    onclick: () => { design().remember(text === 'Remove' ? `Remove ${noun(s)}` : text); run(design().sticker); redraw(); },
  });
  const range = (did, id, min, max, value, apply) => undoable(`${did} ${noun(s)}`, el('input', { id, type: 'range', min, max, step: 'any', value }), (t, i) => apply(design().settle(t), i));
  const parts = [el('div', { className: 'head' }, el('h2', { textContent: s.type === 'text' ? 'Text' : 'Picture' }))];

  if (s.type === 'text') {
    const words = undoable('Edit text', el('textarea', { rows: 2, value: s.text, ariaLabel: 'Text' }), (t, i) => { t.text = i.value; redrawText(t); });
    const font = undoable('Font', el('select', { ariaLabel: 'Font' }, ...FONTS.map((f) => el('option', { value: f, textContent: f }))), (t, i) => { t.font = i.value; redrawText(t); });
    font.value = s.font;
    const edge = undoable('Text outline', el('input', { type: 'checkbox', checked: !!s.outline }), (t, i) => { t.outline = i.checked ? settings.second : null; redrawText(t); });
    parts.push(el('div', { className: 'field' }, words), el('div', { className: 'field' }, font),
      el('label', { className: 'check field' }, edge, ' Outline in the second colour'));
  }
  parts.push(
    // Square root, so small sizes get as much of the slider as big ones.
    el('label', { className: 'field' }, 'Size', range('Resize', 's-size', 2, 30, Math.sqrt(sizeOf()), (t, i) => { t.scale = i.value ** 2 / (t.type === 'text' ? 160 : t.image.width); })),
    el('label', { className: 'field' }, 'Turn', range('Turn', 's-turn', -180, 180, degrees(), (t, i) => { t.turn = (i.value * Math.PI) / 180; })),
    el('label', { className: 'check' }, undoable('Stay inside one side', el('input', { type: 'checkbox', checked: !s.loose }), (t, i) => { t.loose = !i.checked; }), ' Stay inside one side'),
    el('div', { className: 'row' },
      ...(s.type === 'picture' ? [
        act('Cover this side', (t) => design().cover(t)),
        act('Flip', (t) => { t.flip = !t.flip; })] : []),
      act('Copy to other side', (t) => {
        const side = sideOf(settings.kind, t.on);
        const { mirror } = side;
        const from = design().here(t);
        const copy = { ...from, id: crypto.randomUUID(), on: mirror.id };
        if (mirror === side) { copy.x += 20; copy.y += 20; } else {
          copy.x = mirror.bounds.right - (from.x - side.bounds.left);
          copy.y = from.y + mirror.bounds.top - side.bounds.top;
        }
        design().add(copy);
        if (flatZones().some((z) => z.on === mirror)) return;
        design().selected = t.id; // the copy is out of sight, so stay with this one
        toast(`The copy is on the ${settings.parts.replace(/Left|Right/, (at) => (at === 'Left' ? 'right' : 'left'))}.`);
      }, 'Puts a copy on the opposite arm, leg or side'),
      act('Make it paint', (t) => design().flatten(t), 'Merges it into its layer, so you can paint over it'),
      act('Remove', (t) => design().remove(t), 'Delete')));
  panel.replaceChildren(...parts);
}

$('#add-text').onclick = () => {
  const [at, width] = startPlace();
  design().remember('Add text');
  const s = { type: 'text', text: 'TEXT', font: 'Impact', colour: settings.colour, outline: null, ...at };
  const image = drawText(s);
  design().add({ ...s, image, scale: width / image.width });
  set('tool', 'move');
  $('#sticker textarea').select();
};
$('#add-picture').onclick = () => $('#picture-file').click();
$('#picture-file').onchange = (e) => { const files = [...e.target.files]; e.target.value = ''; uploadPictures(files); };
$('#open-pictures').hidden = !host.openFolder;
for (const [button, kind] of [['#open-pictures', () => 'picture'], ['#opener-folder', () => settings.kind]]) {
  $(button).onclick = () => host.openFolder(kind()).catch((err) => toast(err.message));
}

let carried = null; // the picture tile being dragged
for (const box of [$('#flat'), $('#body')]) {
  box.addEventListener('dragover', () => { if (!layerDragged) box.classList.add('drop'); });
  box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) box.classList.remove('drop'); });
  box.addEventListener('drop', (e) => {
    box.classList.remove('drop');
    const spot = box.id === 'flat' ? flatSpot(e) : bodySpot(e);
    if (carried) placeFromFolder(carried, spot);
    else uploadPictures([...e.dataTransfer.files], spot);
  });
}
for (const type of ['dragover', 'drop']) window.addEventListener(type, (e) => e.preventDefault()); // a stray drop must not leave the page
window.addEventListener('drop', (e) => { // anywhere else on the page
  const files = [...e.dataTransfer.files];
  if (!files.length || carried || layerDragged || e.target.closest?.('#flat, #body')) return;
  if ($('#opener').open) openDesign(files[0], stem(files[0].name));
  else if (!document.querySelector('dialog[open]')) uploadPictures(files);
});

// ---- layers ----------------------------------------------------------------

const THUMB = 92;
const [thumbSheet, thumbSheetCtx] = makeCanvas(SIZE, SIZE, true);
let rows = new Map(); // layer id -> { node, thumb, name, shown, key: the version its little picture shows }
let layerDragged = null; // layer id

function changeLayers(did, run) {
  design().remember(did);
  run(design());
  redraw();
  rows.get(design().active).node.scrollIntoView({ block: 'nearest' });
}

function makeRow(id) {
  const [canvas, thumb] = makeCanvas(THUMB, THUMB);
  thumb.imageSmoothingQuality = 'high';
  const name = el('span');
  const pick = el('button', {
    onclick: () => { design().activate(id); flatDirty = true; redraw(); },
    ondblclick: () => { showLayerOptions(true); $('#layer-name').select(); },
  }, canvas, name);
  const shown = el('input', {
    type: 'checkbox', title: 'Show this layer',
    onchange: () => changeLayers(shown.checked ? 'Show layer' : 'Hide layer', (d) => {
      const layer = d.layers.find((l) => l.id === id);
      layer.visible = !layer.visible;
      if (layer === d.layer) d.selected = null;
      d.changed = true;
    }),
  });
  const node = el('div', { className: 'layer', draggable: true }, pick, shown);
  node.dataset.id = id;
  return { node, thumb, name, shown };
}

function drawLayers() {
  const { layers, layer: active, canMerge } = design();
  rows = new Map(layers.map(({ id }) => [id, rows.get(id) ?? makeRow(id)]));
  const list = $('#layer-list');
  const nodes = layers.map(({ id }) => rows.get(id).node).reverse(); // the top one first
  // Only when they differ: a button replaced while it is being pressed never gets its click.
  if (nodes.length !== list.children.length || nodes.some((n, i) => n !== list.children[i])) list.replaceChildren(...nodes);
  for (const layer of layers) {
    const { node, name, shown } = rows.get(layer.id);
    node.ariaCurrent = String(layer === active);
    node.classList.toggle('off', !layer.visible);
    name.textContent = layer.name || 'Layer';
    shown.checked = layer.visible;
    shown.ariaLabel = `Show ${name.textContent}`;
  }
  const at = layers.indexOf(active);
  $('#layer-delete').disabled = layers.length === 1;
  $('#layer-merge').disabled = !canMerge;
  $('#layer-up').disabled = at === layers.length - 1;
  $('#layer-down').disabled = at === 0;
  if (document.activeElement !== $('#layer-name')) $('#layer-name').value = active.name;
  $('#layer-opacity').value = Math.round(active.opacity * 100);
  $('#layer-percent').textContent = `${$('#layer-opacity').value}%`;
  thumbsSoon();
}

// The little pictures, a moment after a change, so painting stays quick.
let thumbTimer = null;
function thumbsSoon() {
  thumbTimer ??= setTimeout(() => {
    thumbTimer = null;
    const d = design();
    for (const layer of d.layers) {
      const row = rows.get(layer.id);
      const key = layer === d.layer ? null : layer.version; // the one being worked on is always drawn again
      if (!row || (key && row.key === key)) continue;
      row.key = key;
      thumbSheetCtx.putImageData(d.whole(layer), 0, 0);
      row.thumb.clearRect(0, 0, THUMB, THUMB);
      row.thumb.drawImage(thumbSheet, 0, 0, THUMB, THUMB);
    }
  }, 120);
}

function showLayerOptions(show) {
  $('#layer-options').hidden = !show;
  $('#layer-more').ariaExpanded = String(show);
}
$('#layer-add').onclick = () => changeLayers('New layer', (d) => d.addLayer());
$('#layer-delete').onclick = () => changeLayers('Delete layer', (d) => d.removeLayer());
$('#layer-copy').onclick = () => changeLayers('Duplicate layer', (d) => d.copyLayer());
$('#layer-merge').onclick = () => changeLayers('Merge layer down', (d) => d.mergeDown());
$('#layer-up').onclick = () => changeLayers('Move layer up', (d) => d.moveLayer(1));
$('#layer-down').onclick = () => changeLayers('Move layer down', (d) => d.moveLayer(-1));
$('#layer-more').onclick = () => showLayerOptions($('#layer-options').hidden);
undoable('Rename layer', $('#layer-name'), (layer, i) => { layer.name = i.value; drawLayers(); }, () => design().layer);
undoable('Layer opacity', $('#layer-opacity'), (layer, i) => { layer.opacity = i.value / 100; drawLayers(); }, () => design().layer);

// ---- ready-made shading ----------------------------------------------------

const shadePaint = new Map(); // picture -> a promise of its paint
async function shade({ name, picture }) {
  const d = design();
  try {
    if (!shadePaint.has(picture)) {
      shadePaint.set(picture, fetch(picture).then((res) => {
        if (!res.ok) throw new Error(res.status);
        return res.blob();
      }).then(createImageBitmap).then((image) => asCloth(d.kind, pixelsOf(image))));
    }
    const paint = await shadePaint.get(picture);
    d.remember(`Shading: ${name}`);
    d.shade(name, paint);
    redraw();
  } catch (err) {
    console.warn(err);
    shadePaint.delete(picture); // to try again next time
    toast(`“${name}” didn't load. Try again.`);
  }
}
const shadeTiles = () => shadesFor(settings.kind).map((style) => el('button', { title: style.name, onclick: () => shade(style) },
  el('img', { src: style.small, alt: '' }), el('span', { className: 'label', textContent: style.name })));

// Dragging a layer to another place in the list.
function layerDrop(e) {
  const node = e.target.closest('.layer');
  for (const { node: other } of rows.values()) other.classList.remove('above', 'below');
  if (!layerDragged || !node) return null;
  const { top, height } = node.getBoundingClientRect();
  return { node, above: e.clientY < top + height / 2 };
}
$('#layer-list').addEventListener('dragstart', (e) => { layerDragged = e.target.closest('.layer')?.dataset.id ?? null; });
$('#layer-list').addEventListener('dragover', (e) => {
  const to = layerDrop(e);
  to?.node.classList.add(to.above ? 'above' : 'below');
});
$('#layer-list').addEventListener('drop', (e) => {
  const to = layerDrop(e);
  if (!to || to.node.dataset.id === layerDragged) return;
  const ids = design().layers.map((l) => l.id);
  const from = ids.indexOf(layerDragged);
  const others = ids.filter((id) => id !== layerDragged);
  const by = others.indexOf(to.node.dataset.id) + (to.above ? 1 : 0) - from;
  if (by) changeLayers(by > 0 ? 'Move layer up' : 'Move layer down', (d) => { d.activate(layerDragged); d.moveLayer(by); });
});
window.addEventListener('dragend', (e) => { layerDrop(e); layerDragged = null; });

// ---- history ---------------------------------------------------------------

function drawHistory() {
  const { history, past } = design();
  const list = $('#history-list');
  while (list.children.length > history.length) list.lastChild.remove();
  while (list.children.length < history.length) {
    const n = list.children.length;
    list.append(el('button', { onclick: () => { design().jump(n); redraw(); } }));
  }
  history.forEach((did, n) => {
    const row = list.children[n];
    row.textContent = row.title = did;
    row.ariaCurrent = String(n === past.length);
    row.classList.toggle('undone', n > past.length);
  });
  $('#history-toggle').ariaExpanded = String(settings.history);
  list.hidden = !settings.history;
  const now = list.children[past.length]; // kept in sight, without moving the page itself
  const top = now.offsetTop - list.offsetTop;
  list.scrollTop = clamp(list.scrollTop, top + now.offsetHeight - list.clientHeight, top);
}
$('#history-toggle').onclick = () => set('history', !settings.history);

// ---- colours ---------------------------------------------------------------

const BASIC = ['#ffffff', '#c9ced4', '#7d8791', '#3b4249', '#111417', '#5b3a24', '#a8693a', '#e8c39a', '#c62828', '#f0592b', '#f7a81b', '#fbe04a',
  '#8bc34a', '#2e8b3d', '#0f5132', '#19b5a5', '#4fc3f7', '#2a74c7', '#1a3a7a', '#5e35b1', '#a653d6', '#f062a4', '#ffc1d9', '#7a1f3d'];

const INKS = ['colour', 'second'];
let mixing = null; // which of them the colour picker is open for
let inkHeld = false; // one undo step, however long a colour is dragged around

// done: false while it is still being dragged.
function setInk(which, colour, done = true) {
  settings[which] = colour;
  saveSettings();
  drawSwatches();
  const s = settings.tool === 'move' ? design().sticker : null;
  const part = which === 'colour' ? 'colour' : 'outline';
  if (s?.type === 'text' && s[part] && s[part] !== colour) {
    if (!inkHeld) { design().remember(part === 'colour' ? 'Text colour' : 'Outline colour'); inkHeld = true; }
    design().sticker[part] = colour;
    redrawText(design().sticker);
    drawButtons();
  }
  if (done) inkHeld = false;
}
const setColour = (colour) => setInk('colour', colour);

function drawSwatches() {
  for (const [side, ...normal] of [['front', 0, 0, 1], ['top', 0, 1, 0], ['back', 0, 0, -1]]) $(`#seen-${side}`).style.background = seenAs(settings.colour, normal);
  for (const which of INKS) {
    const [chip, code] = $(`#${which}`).children;
    chip.style.background = settings[which];
    code.textContent = settings[which].toUpperCase();
    $(`#${which}`).ariaExpanded = String(mixing === which);
  }
  if (mixing) picker.show(settings[mixing]);
  const box = $('#swatches');
  const colours = [...BASIC, ...settings.recent.filter((c) => !BASIC.includes(c))];
  while (box.children.length > colours.length) box.lastChild.remove();
  while (box.children.length < colours.length) box.append(el('button', { onclick: (e) => setInk(mixing ?? 'colour', e.target.value) }));
  colours.forEach((c, i) => {
    const on = c === settings[mixing ?? 'colour'];
    const b = Object.assign(box.children[i], { value: c, title: c.toUpperCase(), ariaLabel: `Colour ${c.toUpperCase()}`, ariaPressed: String(on) });
    b.style.background = c;
    b.style.outline = on ? '2px solid #fff' : '';
  });
}

const picker = createPicker($('#mixer'), {
  onPick: (colour, done) => { if (mixing) setInk(mixing, colour, done); },
  onClose: () => mixFor(null),
});

// Beside the tools if there is room, and else below its button.
function placeMixer() {
  if (!mixing) return;
  const { offsetWidth: w, offsetHeight: h } = $('#mixer');
  const button = $(`#${mixing}`).getBoundingClientRect();
  const x = $('#tools').getBoundingClientRect().right + 8;
  const beside = x + w + 8 <= window.innerWidth;
  $('#mixer').style.left = `${beside ? x : clamp(button.left, 8, window.innerWidth - w - 8)}px`;
  $('#mixer').style.top = `${clamp(beside ? button.top - 24 : button.bottom + 6, 8, window.innerHeight - h - 8)}px`;
}

// Opens the picker for one of the two colours, or closes it with null.
function mixFor(which) {
  const before = mixing;
  if (before) picker.settle();
  mixing = which;
  inkHeld = false;
  $('#mixer').hidden = !which;
  drawSwatches();
  placeMixer();
  if (which && matchMedia('(hover: hover)').matches) picker.focus(); // not on a phone, where the keyboard would cover it
  if (!which && $('#mixer').contains(document.activeElement)) $(`#${before}`).focus();
}
for (const which of INKS) $(`#${which}`).onclick = () => mixFor(mixing === which ? null : which);
window.addEventListener('pointerdown', (e) => { if (mixing && !e.target.closest('#colours')) mixFor(null); }, true);
window.addEventListener('keydown', (e) => {
  if (!mixing || e.key !== 'Escape') return;
  e.preventDefault();
  mixFor(null);
});
window.addEventListener('scroll', placeMixer, true);
window.addEventListener('resize', placeMixer);
$('#swap').onclick = () => {
  const { colour, second } = settings;
  setInk('second', colour, false);
  setInk('colour', second);
};

// ---- buttons and settings --------------------------------------------------

const HINTS = {
  fill: 'Click a side, on the template or on the avatar.',
  brush: 'Paint on the template or on the avatar. Drag beside the avatar to turn it.',
  eraser: 'Takes paint off the layer you picked. Parts with no paint on any layer show the bare body.',
  picker: 'Click a painted spot to take its colour.',
  move: 'Click a picture or text, then drag it. Drag its corners to resize and the top dot to turn it.',
};

const showLines = () => body.showLines(settings.bends ? settings.kind : null);
function showBody(viewName) {
  const [id, , parts] = partShown();
  settings.parts = id;
  body.show({ pose: settings.pose, apart: !!settings.apart, parts }, viewName);
  pieces.face(body.trianglesOf);
  showLines();
}

function drawButtons() {
  // Only when switching garment: a button replaced while it is being pressed never gets its click.
  if ($('#parts').dataset.kind !== settings.kind) {
    $('#parts').dataset.kind = settings.kind;
    const [all, mine, ...rest] = partList().map(([value, textContent]) => ({ value, textContent }));
    $('#parts').replaceChildren(...[all, mine, ...rest].map((b) => el('button', b)));
    $('#flat-parts').replaceChildren(...[{ textContent: `Whole ${layout().title.toLowerCase()}` }, ...rest].map((b) => el('button', b)));
    $('#shades').replaceChildren(...shadeTiles());
  }
  $('#flat-parts').firstChild.value = partial() ? 'mine' : settings.parts; // both show the whole garment here
  for (const group of document.querySelectorAll('[data-set]')) {
    for (const b of group.querySelectorAll('button')) b.ariaPressed = String(String(settings[group.dataset.set]) === b.value);
  }
  $('#target-all').textContent = partial() ? 'All shown' : `Whole ${layout().title.toLowerCase()}`;
  $('#guide').ariaPressed = String(settings.guide);
  $('#bends').ariaPressed = String(settings.bends);
  $('#lit').ariaPressed = String(settings.lit);
  $('#hint').textContent = HINTS[settings.tool];
  $('#fill-options').hidden = settings.tool !== 'fill';
  $('#brush-options').hidden = !['brush', 'eraser'].includes(settings.tool);
  $('#mirror-options').hidden = !['fill', 'brush', 'eraser'].includes(settings.tool);
  $('#pattern-size-field').hidden = ['solid', 'fade', 'bare'].includes(settings.pattern);
  $('#undo').disabled = !design().past.length;
  $('#redo').disabled = !design().future.length;
  if (document.activeElement !== $('#name')) $('#name').value = design().sheet.name;
  $('#name').placeholder = `My ${layout().title.toLowerCase()}`;
  drawLayers();
  drawHistory();
}

function redraw() {
  stickerDrawn = null;
  drawSticker();
  drawButtons();
}

function set(name, value) {
  const wasPartial = partial();
  settings[name] = value;
  if (name === 'kind' && wasPartial) settings.parts = 'mine';
  if (['kind', 'parts'].includes(name)) {
    setPointer(null);
    const s = design().sticker;
    if (s && partial() && !flatZones().some((z) => z.on.id === s.on)) design().selected = null; // it is out of sight
  }
  saveSettings();
  if (name === 'avatar') refresh(); // which gets it, and then puts it on
  if (['kind', 'parts', 'apart', 'pose'].includes(name)) showBody();
  redraw();
  if (name === 'kind' || (name === 'parts' && (wasPartial || partial()))) fit();
  piecesDirty = flatDirty = true;
}
for (const group of document.querySelectorAll('[data-set]')) {
  group.addEventListener('click', (e) => { if (e.target.matches('button')) set(group.dataset.set, e.target.value); });
}
for (const [id, name] of [['one-side', 'oneSide'], ['mirror', 'mirror']]) {
  $(`#${id}`).checked = settings[name];
  $(`#${id}`).addEventListener('change', (e) => set(name, e.target.checked));
}
for (const [id, name] of [['pattern-size', 'patternSize'], ['brush-size', 'brush']]) {
  $(`#${id}`).value = settings[name];
  $(`#${id}`).addEventListener('input', (e) => { settings[name] = Number(e.target.value); saveSettings(); flatDirty = true; });
}
$('#views').addEventListener('click', (e) => { if (e.target.value) body.frame(e.target.value); });
$('#fit').onclick = fit;
$('#guide').onclick = () => set('guide', !settings.guide);
$('#lit').onclick = () => set('lit', !settings.lit);
$('#bends').onclick = () => { set('bends', !settings.bends); showLines(); };

function travel(way) {
  if (design()[way]()) redraw();
}
$('#undo').onclick = () => travel('undo');
$('#redo').onclick = () => travel('redo');

let nudged = null; // the last move with the arrow keys: { step: its undo step, id: of what was moved }
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { // also while typing the name
    e.preventDefault();
    save();
    return;
  }
  if (e.target.matches('input:not([type=range]):not([type=checkbox]), textarea, select') || $('dialog[open]')) return;
  const pressed = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (pressed === 'z') travel(e.shiftKey ? 'redo' : 'undo');
    else if (pressed === 'y') travel('redo');
    else return;
    e.preventDefault();
    return;
  }
  const tool = { f: 'fill', b: 'brush', e: 'eraser', i: 'picker', v: 'move' }[pressed];
  const s = settings.tool === 'move' ? design().sticker : null;
  const nudge = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[pressed];
  if (tool) set('tool', tool);
  else if (pressed === '[' || pressed === ']') {
    settings.brush = clamp(Math.round(settings.brush * (pressed === ']' ? 1.2 : 0.83)) + (pressed === ']' ? 1 : 0), 1, 120);
    $('#brush-size').value = settings.brush;
    saveSettings();
    flatDirty = true;
  } else if (s && (pressed === 'delete' || pressed === 'backspace')) {
    design().remember(`Remove ${noun(s)}`);
    design().remove(design().sticker);
    drawSticker();
    drawButtons();
  } else if (s && nudge && !e.target.matches('input')) {
    const d = design();
    if (!nudged || nudged.step !== d.past.at(-1) || nudged.id !== s.id || d.future.length) { // one step for a row of them
      d.remember(`Move ${noun(s)}`);
      nudged = { step: d.past.at(-1), id: s.id };
      drawButtons();
    }
    const now = d.settle(d.sticker);
    now.x += nudge[0] * (e.shiftKey ? 10 : 1);
    now.y += nudge[1] * (e.shiftKey ? 10 : 1);
    if (held()) now.on = spotAt(flatZones(), now.x, now.y).side.id;
    design().changed = true;
    e.preventDefault();
  }
});

// ---- saving and opening ----------------------------------------------------

$('#name').addEventListener('input', (e) => { design().sheet.name = e.target.value; design().changed = true; });

let saving = false;
// Resolves to the file's name, or null if it did not work.
// To say when much of a saved picture is half see-through.
const HALF = 'BrickPlanet’s preview shows see-through paint solid. On players it is see-through.';

async function save() {
  const d = design();
  if (saving) return null;
  if (d.isEmpty()) { toast('There is nothing to save yet.'); return null; }
  saving = true;
  const change = unsaved.get(d.kind);
  try {
    const { sheet } = d;
    const name = sheet.name.trim() || `My ${d.title.toLowerCase()}`;
    const layers = pack(d);
    const { canvas, half } = drawSheet(d); // on our template, for BrickPlanet
    const picture = await new Promise((r) => canvas.toBlob(r));
    const last = sheet.file && stem(sheet.file) === name ? sheet.stamp : null;
    const { file, stamp } = await host.save(d.kind, `${name}.png`, picture, last);
    Object.assign(sheet, { name: stem(file), file, stamp });
    if (unsaved.get(d.kind) === change) unsaved.delete(d.kind); // nothing changed in the meantime
    await keepLayers(d.kind, file, stamp, await layers).catch((err) => console.warn(err)); // the picture itself is safe
    drawButtons();
    keepNow(d, 'Saved');
    toast(half ? `${host.savedAs(file)} ${HALF}` : host.savedAs(file), half ? 14_000 : 8000, d.kind);
    return file;
  } catch (err) {
    toast(`Not saved. ${err.message}`, 6000);
    return null;
  } finally {
    saving = false;
  }
}
$('#save').onclick = save;

// layers are the ones it was made of, if they are known. Resolves to whether it worked.
// Which of our own templates a picture is, as { kind }, with who if it has an avatar's real shape.
function templateIn(image) {
  const kind = sheetIn(image);
  return kind ? { kind } : shapeIn(image);
}

async function openDesign(source, name, layers) {
  try {
    let image = null;
    let own = null; // if it is our own template, which one
    if (source && !layers) {
      image = await createImageBitmap(source);
      own = templateIn(image);
      if (own) {
        name = name.replace(/( (fe)?male)? template( ?\(\d+\))?$/i, '');
        if (own.kind !== settings.kind) set('kind', own.kind);
        if (own.who && own.who !== settings.avatar) set('avatar', own.who);
      } else if (Math.abs(image.width / image.height - 1) > 0.01) toast(`That picture is ${image.width} × ${image.height}. The template is square, so it is stretched.`, 6000);
    }
    const d = design();
    const paint = own && (own.who ? readShape(image, own) : readSheet(image, own.kind));
    d.remember(source ? `Open ${name}` : 'Start new'); // Undo brings back what was there
    d.replace(layers ?? (own ? { paint } : { image }));
    d.sheet = { name, file: null, stamp: null }; // saving makes a new file, so the opened one stays as it was
    $('#opener').close();
    redraw();
    if (own) toast('Your template is on the avatar.');
    return true;
  } catch {
    toast(`“${name}” can't be opened as a picture.`);
    return false;
  }
}

function drawOpener() {
  const kind = settings.kind;
  $('#opener-title').textContent = shelves[kind].name;
  $('#opener-folder').hidden = !shelves[kind].pictures.some((p) => p.base);
  $('#opener-tiles').replaceChildren(
    el('button', { onclick: () => openDesign(null, '') }, el('span', { className: 'blank' }), el('span', { className: 'label', textContent: 'Start new' })),
    ...shelves[kind].pictures.map((p) => removable(kind, p, tile(p, () => openSaved(kind, p)))));
}
const openSaved = async (kind, p) => openDesign(
  await (await fetch(host.pictureUrl(p))).blob(), stem(p.file), await layersOf(kind, p.file, p.files[p.file]).catch(() => null));
$('#open').onclick = () => { drawOpener(); $('#opener').showModal(); };
$('#opener-close').onclick = () => $('#opener').close();
$('#opener').addEventListener('click', (e) => { if (e.target === $('#opener')) $('#opener').close(); });
$('#opener-file').onclick = () => $('#design-file').click();
$('#design-file').onchange = (e) => { const [file] = e.target.files; e.target.value = ''; if (file) openDesign(file, stem(file.name)); };

// ---- our own template as a picture -------------------------------------------

$('#sheet-save').onclick = () => { release(); $('#template').showModal(); };
$('#template-close').onclick = () => $('#template').close();
$('#template').addEventListener('click', (e) => { if (e.target === $('#template')) $('#template').close(); });

// who: the avatar whose real shape it gets, or '' for BrickPlanet's layout.
async function saveTemplate(who) {
  const d = design();
  const file = `${d.sheet.name.trim() || `My ${d.title.toLowerCase()}`}${who && ` ${who}`} template.png`;
  const { canvas, half } = who ? { canvas: asOn(who, () => drawShape(d)) } : drawSheet(d);
  if (who) d.changed = true; // the flat view goes back to the avatar in use
  const url = URL.createObjectURL(await new Promise((r) => canvas.toBlob(r)));
  el('a', { href: url, download: file }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  toast(who ? `Downloaded “${file}”. Draw on it in any program, then drop it back on this page.`
    : `Downloaded “${file}”. You can upload it to BrickPlanet as it is.${half ? ` ${HALF}` : ''}`, half ? 14_000 : 9000);
}
for (const button of document.querySelectorAll('#template .choice')) {
  button.onclick = () => { $('#template').close(); saveTemplate(button.value); };
}

// ---- folders, kept up to date ----------------------------------------------

let shelves = { shirt: { name: 'Shirts', pictures: [] }, pants: { name: 'Pants', pictures: [] }, picture: { name: 'Pictures', pictures: [] } };
const tile = (p, onclick) => el('button', { title: p.file, onclick },
  el('img', { src: host.pictureUrl(p), alt: '', loading: 'lazy' }), el('span', { className: 'label', textContent: stem(p.file) }));

// Where there is no folder to delete it from, the tile gets a button for that. It takes a second click.
function removable(kind, p, button) {
  if (p.base) return button; // it is in a folder
  const cross = el('button', { className: 'gone', title: `Remove “${stem(p.file)}”`, textContent: '×' });
  const calm = () => { cross.textContent = '×'; cross.classList.remove('sure'); };
  cross.ariaLabel = cross.title;
  cross.onblur = calm;
  cross.onclick = async () => {
    if (!cross.classList.contains('sure')) {
      cross.textContent = 'Remove?';
      cross.classList.add('sure');
      cross.focus(); // Safari doesn't by itself
      setTimeout(calm, 4000);
      return;
    }
    await host.remove(kind, p.file);
    await dropLayers(kind, p.file);
  };
  return el('div', { className: 'kept' }, button, cross);
}

async function loadImage(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

// Goes on with another avatar, once its files are here. The designs stay as they are.
function changeBody(who) {
  release();
  useBody(who);
  setPointer(null);
  for (const d of Object.values(designs)) if (!d.changed) d.compose(); // a few pixels look different on the flat view
  body.use(who);
  pieces.shape();
  showLines();
  stickerDrawn = null;
  drawSticker();
  if (!view.touched) fit();
}

let avatarStamp = '';
let picturesDrawn = '';
let shownOnce = false;
async function refreshOnce() {
  const next = await host.manifest();
  shelves = next.shelves;
  if ($('#opener').open) drawOpener();

  const drawing = JSON.stringify(shelves.picture.pictures);
  if (drawing !== picturesDrawn) {
    picturesDrawn = drawing;
    $('#pictures').replaceChildren(...shelves.picture.pictures.map((p) => {
      const b = tile(p, () => placeFromFolder(p));
      b.draggable = true;
      b.ondragstart = () => { carried = p; };
      b.ondragend = () => { carried = null; };
      return removable('picture', p, b);
    }));
  }

  const who = settings.avatar;
  const stamp = JSON.stringify([who, next.avatars]);
  if (stamp !== avatarStamp) {
    const poses = Object.entries(next.avatars[who] ?? {});
    const url = (e, name = e.file) => `${e.base}${encodeURIComponent(name)}?v=${e.files[name]}`;
    const faces = [who, ...BODIES].flatMap((name) => Object.values(next.avatars[name] ?? {})).filter((e) => e.files['Face.png']); // they share one, unless they have their own
    const [face] = await Promise.all([
      faces.length ? loadImage(url(faces[0], 'Face.png')).catch(() => null) : null,
      ...poses.map(([pose, e]) => body.loadPose(who, pose, url(e), e.files[e.file]))]);
    body.wear('face', face);
    changeBody(who);
    pieces.face(body.trianglesOf);
    if (!poses.length) toast('This avatar was not found. Check the avatar paths in config.json.', 8000);
    avatarStamp = stamp;
    piecesDirty = flatDirty = true;
  }
  if (!shownOnce) {
    shownOnce = true;
    showBody('angle');
  }
}

let refreshing = null;
let again = false;
function refresh() {
  again = true;
  refreshing ??= (async () => {
    while (again) {
      again = false;
      await refreshOnce().catch((err) => console.warn(err));
    }
    refreshing = null;
  })();
  return refreshing;
}

// What a helper outside the page can work with. The web version has none.
const workshop = {
  settings, body, pieces, set, redraw, save, openDesign, openSaved, useColour,
  design, layout, partList,
  shelves: () => shelves,
  piecesCanvas: $('#pieces'),
  // Puts what was done on the page now: a page that nobody looks at gets no frames.
  show() { piecesDirty = flatDirty = true; onFrame(); },
  // Resolves once the page is ready for work, and nobody is in the middle of drawing.
  async free() {
    await ready;
    if (!shownOnce || avatarStamp === '') await refresh();
    if (!recalled) { onFrame(); recalled = true; }
    for (let i = 0; drag; i++) {
      if (i > 100) throw new Error('The user is drawing right now. Try again in a moment.');
      await new Promise((r) => setTimeout(r, 100));
    }
  },
  refresh,
};
host.watch(refresh, (state, text) => { $('#live').dataset.state = state; $('#live').textContent = text; }, workshop);

drawSwatches();
drawButtons();
await ready;
requestAnimationFrame(() => { recalled = true; }); // once they are on the avatar, so that doesn't count as a change
drawSticker();
drawButtons();
createGuide({
  seen: settings.welcomed,
  onSeen: () => { settings.welcomed = true; saveSettings(); },
  news: settings.news,
  onNews: (version) => { settings.news = version; saveSettings(); },
  warned: settings.warned,
  onWarned: (time) => { settings.warned = time; saveSettings(); },
});
