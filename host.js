// What the page needs from outside: its files and a place to save to. On the web there
// is no server to ask, so saved designs and added pictures are kept in this browser, and
// Save also downloads the picture.

export const FOLDERS = false;

const AVATARS = {
  male: { normal: ['MaleAvatar.obj', 'Face.png'], accessory: ['MaleAccessoryAvatar.obj'] },
  female: { normal: ['FemaleAvatar.obj'], accessory: ['FemaleAccessoryAvatar.obj'] },
};
const VERSION = '3d069d34'; // of those, filled in by build.mjs
const NAMES = { shirt: 'Your shirts', pants: 'Your pants', picture: 'Pictures' };

const db = new Promise((resolve, reject) => {
  const open = indexedDB.open('clothing-workshop-files', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('files'); // [kind, file] -> { picture, stamp }
  open.onsuccess = () => resolve(open.result);
  open.onerror = () => reject(open.error);
});
async function store(mode, run) {
  const box = (await db).transaction('files', mode).objectStore('files');
  return new Promise((resolve, reject) => {
    const request = run(box);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

let changed = () => {};
const urls = new Map(); // "kind/file" -> { stamp, url }
function urlOf(id, { picture, stamp }) {
  if (urls.get(id)?.stamp !== stamp) {
    if (urls.has(id)) URL.revokeObjectURL(urls.get(id).url);
    urls.set(id, { stamp, url: URL.createObjectURL(picture) });
  }
  return urls.get(id).url;
}

// { avatars: 'male' or 'female' -> pose -> its files, shelves: 'shirt', 'pants' and 'picture' -> { name, pictures } }
export async function manifest() {
  const shelves = Object.fromEntries(Object.entries(NAMES).map(([kind, name]) => [kind, { name, pictures: [] }]));
  const [keys, files] = await Promise.all([store('readonly', (box) => box.getAllKeys()), store('readonly', (box) => box.getAll())]);
  keys.forEach(([kind, file], i) => {
    const id = `${kind}/${file}`;
    shelves[kind]?.pictures.push({ id, file, files: { [file]: files[i].stamp }, url: urlOf(id, files[i]) });
  });
  const avatars = Object.fromEntries(Object.entries(AVATARS).map(([who, poses]) => [who, Object.fromEntries(Object.entries(poses).map(([pose, files]) => (
    [pose, { base: `avatar/${pose}/`, file: files[0], files: Object.fromEntries(files.map((file) => [file, VERSION])) }])))]));
  return { avatars, shelves };
}
export const pictureUrl = (p) => p.url;

function download(picture, file) {
  const url = URL.createObjectURL(picture);
  const a = Object.assign(document.createElement('a'), { href: url, download: file });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// Resolves to { file, stamp }. last: the stamp of the file with this name that may be replaced.
export async function save(kind, name, picture, last) {
  try {
    (await createImageBitmap(picture)).close();
  } catch {
    throw new Error('Only pictures work, such as PNG, JPG and WebP.');
  }
  const ending = kind === 'picture' ? name.match(/\.[a-z0-9]+$/i)?.[0].toLowerCase() ?? '.png' : '.png';
  const clean = name.replace(/\.(png|jpe?g|webp|gif|bmp|avif)$/i, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/^[. ]+|[. ]+$/g, '').slice(0, 100) || 'Picture';
  let file = `${clean}${ending}`;
  for (let n = 2; ; n++) { // nothing that is already there gets replaced
    const there = await store('readonly', (box) => box.get([kind, file]));
    if (!there || (last && n === 2 && there.stamp === last)) break;
    file = `${clean} (${n})${ending}`;
  }
  const stamp = `${Date.now()}-${picture.size}`;
  await store('readwrite', (box) => box.put({ picture: new Blob([picture], { type: picture.type }), stamp }, [kind, file]));
  if (kind !== 'picture') download(picture, file);
  changed();
  return { file, stamp };
}
export const openFolder = null;
export async function remove(kind, file) {
  await store('readwrite', (box) => box.delete([kind, file]));
  changed();
}

export const folderOf = () => 'Downloads';
export const savedAs = (file) => `Downloaded “${file}”.`;

export function watch(onChange, live) {
  changed = onChange;
  live('on', '');
  changed();
}
