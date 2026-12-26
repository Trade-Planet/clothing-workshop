// The colour picker: a square for how strong and how bright, a bar for the hue, and a hex code.
// Colours go in and out as #rrggbb, in small letters.

const clamp = (n) => Math.min(1, Math.max(0, n));

// hue: 0 to 360, the others 0 to 1.
function toHex([hue, strong, bright]) {
  const part = (n) => {
    const k = (n + hue / 60) % 6;
    return bright - bright * strong * clamp(Math.min(k, 4 - k));
  };
  return `#${[5, 3, 1].map((n) => Math.round(part(n) * 255).toString(16).padStart(2, '0')).join('')}`;
}

function fromHex(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const bright = Math.max(r, g, b);
  const span = bright - Math.min(r, g, b);
  if (!span) return [0, 0, bright];
  const sixth = bright === r ? ((g - b) / span + 6) % 6 : bright === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return [sixth * 60, span / bright, bright];
}

// What was typed or pasted as a colour, or null. The # may be left out, and it may be the
// short kind, or the long kind that ends in how see-through it is, which is ignored.
export function readHex(text) {
  const code = text.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(code)) return `#${[...code].map((c) => c + c).join('')}`;
  return /^[0-9a-f]{6}([0-9a-f]{2})?$/.test(code) ? `#${code.slice(0, 6)}` : null;
}

// onPick(colour, done): done is false while it is still being dragged or typed.
export function createPicker(box, { onPick, onClose }) {
  const [square, hue, code] = ['.square', '.hue', '.code'].map((sel) => box.querySelector(sel));
  let mix = [0, 0, 0];
  let shown = '#000000';

  function draw() {
    const [h, s, v] = mix;
    square.style.setProperty('--hue', h);
    square.style.setProperty('--colour', shown);
    square.firstElementChild.style.left = `${s * 100}%`;
    square.firstElementChild.style.top = `${(1 - v) * 100}%`;
    square.ariaValueNow = Math.round(v * 100);
    square.ariaValueText = `Strength ${Math.round(s * 100)}%, brightness ${Math.round(v * 100)}%`;
    hue.value = h;
  }
  function pick(next, done) {
    mix = next;
    shown = toHex(mix);
    code.value = shown.toUpperCase();
    draw();
    onPick(shown, done);
  }

  const at = (e) => {
    const { left, top, width, height } = square.getBoundingClientRect();
    return [mix[0], clamp((e.clientX - left) / width), 1 - clamp((e.clientY - top) / height)];
  };
  square.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    square.setPointerCapture(e.pointerId);
    pick(at(e), false);
  });
  square.addEventListener('pointermove', (e) => { if (square.hasPointerCapture(e.pointerId)) pick(at(e), false); });
  square.addEventListener('lostpointercapture', () => onPick(shown, true));
  square.addEventListener('keydown', (e) => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!way) return;
    e.preventDefault();
    e.stopPropagation();
    const step = e.shiftKey ? 0.1 : 0.01;
    pick([mix[0], clamp(mix[1] + way[0] * step), clamp(mix[2] + way[1] * step)], true);
  });

  hue.addEventListener('input', () => pick([Number(hue.value) % 360, mix[1], mix[2]], false));
  hue.addEventListener('change', () => onPick(shown, true));

  let typed = false;
  code.addEventListener('input', () => {
    typed = true;
    const colour = readHex(code.value);
    if (!colour || code.value.trim().length < 6) return; // a short one may be a long one half typed
    show(colour);
    onPick(colour, false);
  });
  function settle() { // takes what was typed, or puts the old code back
    if (!typed) return;
    typed = false;
    show(readHex(code.value) ?? shown);
    onPick(shown, true);
  }
  code.addEventListener('blur', settle);
  code.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    onClose();
  });

  // Shows a colour. One that is the same as before keeps its hue, which greys don't have.
  function show(colour) {
    if (colour !== shown) {
      const [h, s, v] = fromHex(colour);
      mix = [s ? h : mix[0], s, v];
      shown = colour;
    }
    if (!typed) code.value = colour.toUpperCase();
    draw();
  }
  return { show, settle, focus: () => { code.focus(); code.select(); } };
}
