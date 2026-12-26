// The welcome screen, the tour that points at the parts of the page, and the help beside it.

const $ = (sel) => document.querySelector(sel);
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

// [what to point at, title, text]
const STEPS = [
  ['[data-set=kind]', 'Shirt or pants?', 'Pick what you want to make. You can switch any time, and both are kept.'],
  ['#tools section', 'Pick a tool', 'Fill colours a whole side in one click. Brush paints freely, and Eraser takes paint off.'],
  ['#colours', 'Pick a colour', 'Use a swatch, or click the big colour to mix your own or type a hex code.'],
  ['#flat', 'Paint on the template', 'This is your design laid flat. Try it now: click one of the pieces. Scroll to zoom in.'],
  ['#body', 'See it on the avatar', 'Your design shows up here right away, and you can paint on the avatar too. Drag beside it to turn it around.'],
  ['#add', 'Add pictures and text', 'Put your own logo or some words on it. With the Move tool you can drag, resize and turn them.'],
  ['#layers', 'Work in layers', 'A new layer is see-through, so you can try things on top without ruining what is below.'],
  ['#history', 'Go back in time', 'Every step is listed here. Click one to go back to it. Ctrl+Z works too.'],
  ['#save', 'Save and upload', 'Give it a name and press Save. You then get a link to upload the picture to BrickPlanet. The links are in Help too.'],
  ['#help-open', 'Need help?', 'Everything is explained here, and you can take this tour again.'],
];

export function createGuide({ seen, onSeen }) {
  const [spot, card] = [$('#spot'), $('#tour')];
  let step = -1; // of the tour, or -1

  function place() {
    if (step < 0) return;
    const { left, right, top, bottom } = $(STEPS[step][0]).getBoundingClientRect();
    const [width, height] = [window.innerWidth, window.innerHeight];
    const box = { left: Math.max(4, left - 5), top: Math.max(4, top - 5), right: Math.min(width - 4, right + 5), bottom: Math.min(height - 4, bottom + 5) };
    Object.assign(spot.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.right - box.left}px`, height: `${box.bottom - box.top}px` });
    const { offsetWidth: w, offsetHeight: h } = card;
    const middle = (box.left + box.right - w) / 2;
    let at = [middle, box.bottom - h - 70]; // on top of it, if there is no room beside it
    if (box.right + 12 + w < width) at = [box.right + 12, box.top];
    else if (box.left - 12 - w > 0) at = [box.left - 12 - w, box.top];
    else if (box.bottom + 12 + h < height) at = [middle, box.bottom + 12];
    else if (box.top - 12 - h > 0) at = [middle, box.top - 12 - h];
    card.style.left = `${clamp(at[0], 8, width - w - 8)}px`;
    card.style.top = `${clamp(at[1], 8, height - h - 8)}px`;
  }

  function go(to) {
    step = to < STEPS.length ? to : -1;
    spot.hidden = card.hidden = step < 0;
    if (step < 0) return;
    const [target, title, text] = STEPS[step];
    $('#tour-title').textContent = title;
    $('#tour-text').textContent = text;
    $('#tour-count').textContent = `${step + 1} of ${STEPS.length}`;
    $('#tour-back').disabled = step === 0;
    $('#tour-next').textContent = step === STEPS.length - 1 ? 'Done' : 'Next';
    $(target).scrollIntoView({ block: 'nearest' });
    place();
    $('#tour-next').focus({ preventScroll: true });
  }
  function tour() {
    help(false);
    go(0);
  }
  $('#tour-next').onclick = () => go(step + 1);
  $('#tour-back').onclick = () => go(step - 1);
  $('#tour-end').onclick = () => go(-1);
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true);

  function help(open) {
    $('#help').hidden = !open;
    $('#help-open').ariaExpanded = String(open);
  }
  $('#help-open').onclick = () => { go(-1); help($('#help').hidden); };
  $('#help-close').onclick = () => { help(false); $('#help-open').focus(); };
  $('#help-tour').onclick = tour;
  $('#help-welcome').onclick = () => { help(false); $('#welcome').showModal(); };

  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (step >= 0) go(-1);
      else help(false);
    } else if (e.key === '?' && !e.target.matches('input, textarea')) help($('#help').hidden);
  });

  $('#welcome').addEventListener('close', onSeen);
  $('#welcome-start').onclick = () => $('#welcome').close();
  $('#welcome-tour').onclick = () => { $('#welcome').close(); tour(); };
  if (!seen) $('#welcome').showModal();
}
