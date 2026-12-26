// The welcome screen, the tour that points at the parts of the page, the help beside it,
// the patch notes, the feedback, and now and then a reminder of how not to lose work.

import { NOTES } from './notes.js';

const $ = (sel) => document.querySelector(sel);
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

// [what to point at, title, text]
const STEPS = [
  ['[data-set=kind]', 'Shirt or pants?', 'Pick what you want to make. You can switch any time, and both are kept.'],
  ['#tools section', 'Pick a tool', 'Fill colours a whole side in one click. Brush paints freely, and Eraser takes paint off.'],
  ['#colours', 'Pick a colour', 'Use a swatch, or click the big colour to mix your own or type a hex code.'],
  ['#flat', 'Paint on the template', 'This is your design laid flat. Try it now: click one of the pieces. Scroll to zoom in.'],
  ['#body', 'See it on the avatar', 'Your design shows up here right away, and you can paint on the avatar too. Drag beside it to turn it around. Male and Female switch the avatar, and both wear the same picture.'],
  ['#add', 'Add pictures and text', 'Put your own logo or some words on it. With the Move tool you can drag, resize and turn them.'],
  ['#layers', 'Work in layers', 'A new layer is see-through, so you can try things on top without ruining what is below.'],
  ['#history', 'Go back in time', 'Every step is listed here. Click one to go back to it. Ctrl+Z works too.'],
  ['label:has(#autosave)', 'Your work is kept for you', 'Autosave keeps your shirt and pants in this browser as you go, so you can close the page and carry on later. They are not online, so another browser or device won’t have them.'],
  ['#save', 'Save and upload', 'Give it a name and press Save when you like it. You get the finished picture, and a link to upload it to BrickPlanet. The links are in Help too.'],
  ['#open', 'Don’t lose your work', 'Press Save before you open or start another design, because it takes the place of this one. Don’t clear your browser data, don’t use a private window, and keep the workshop open in one tab only.'],
  ['#help-open', 'Need help?', 'Everything is explained here, and you can take this tour again. Feedback is for bugs and ideas, and Updates shows what is new.'],
];

// Where feedback goes: what people see there first, to fill in.
const REPORTS = 'https://github.com/Trade-Planet/clothing-workshop/issues';
const FORMS = {
  bug: ['Bug: ', '**What went wrong?**\n\n\n**What were you doing when it happened?**\n\n\n**Which browser and device?** For example Chrome on Windows.\n\n'],
  idea: ['Idea: ', '**What would you like?**\n\n\n**What would it help with?**\n\n'],
};

const REMIND = 60 * 60_000; // how long until the next reminder, in milliseconds

// seen: whether they have seen the welcome screen. news: the last version whose notes they have seen.
// warned: when they were last told how not to lose their work.
export function createGuide({ seen, onSeen, news, onNews, warned, onWarned }) {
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
    if (target === '#open') tellNow(); // this step says it too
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

  // The reminder sits in the corner and leaves the page usable, as people may be in the middle
  // of something. Who skips the tour gets the first one after a minute.
  function tellNow() {
    warned = Date.now();
    onWarned(warned);
  }
  setInterval(() => {
    if (Date.now() - warned < REMIND || document.hidden || step >= 0 || document.querySelector('dialog[open]')) return;
    tellNow();
    $('#reminder').hidden = false;
  }, 60_000);
  $('#reminder-close').onclick = () => { $('#reminder').hidden = true; };
  $('#reminder-more').onclick = () => {
    $('#reminder').hidden = true;
    help(true);
    $('#help-saving').open = true;
    $('#help-saving').scrollIntoView();
  };

  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (step >= 0) go(-1);
      else if (!$('#reminder').hidden) $('#reminder').hidden = true;
      else help(false);
    } else if (e.key === '?' && !e.target.matches('input, textarea')) help($('#help').hidden);
  });

  for (const [kind, [title, body]] of Object.entries(FORMS)) {
    $(`#feedback-${kind}`).onclick = () => {
      window.open(`${REPORTS}/new?${new URLSearchParams({ title, body })}`, '_blank', 'noopener,noreferrer');
      $('#feedback').close();
    };
  }
  $('#feedback-open').onclick = $('#help-feedback').onclick = () => $('#feedback').showModal();
  $('#feedback-close').onclick = () => $('#feedback').close();

  const el = (tag, textContent, ...inside) => {
    const element = Object.assign(document.createElement(tag), { textContent });
    element.append(...inside);
    return element;
  };
  const line = (text) => el('li', '', ...text.split(/(#\d+\b)/).map((bit, i) => ( // every second one is a report's number
    i % 2 ? Object.assign(el('a', bit), { href: `${REPORTS}/${bit.slice(1)}`, target: '_blank', rel: 'noopener noreferrer', title: `Report ${bit} on GitHub` }) : bit)));
  $('#news-list').replaceChildren(...NOTES.map(({ version, date, ...lists }) => el('section', '',
    el('h3', `Version ${version}`, el('span', date)),
    ...[['added', 'New'], ['better', 'Better'], ['fixed', 'Fixed']].filter(([key]) => lists[key]).flatMap(([key, name]) => [
      el('h4', name), el('ul', '', ...lists[key].map(line))]))));
  const read = () => {
    $('#news-open').classList.remove('fresh');
    onNews(NOTES[0].version);
  };
  $('#news-open').onclick = () => { read(); $('#news').showModal(); };
  $('#news-close').onclick = () => $('#news').close();
  if (!seen) read(); // it is all new to them
  else $('#news-open').classList.toggle('fresh', news !== NOTES[0].version);

  $('#welcome').addEventListener('close', onSeen);
  $('#welcome-start').onclick = () => $('#welcome').close();
  $('#welcome-tour').onclick = () => { $('#welcome').close(); tour(); };
  if (!seen) $('#welcome').showModal();
}
