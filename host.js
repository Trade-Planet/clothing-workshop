// What the page needs from outside: its files and a place to save to. On the web there
// is no server to ask, so saved designs and added pictures are kept in this browser, and
// Save also downloads the picture.

import { download, dropFile, filesOf, keepFile } from './design.js';

const AVATARS = {
  male: { normal: ['MaleAvatar.obj', 'Face.png'], accessory: ['MaleAccessoryAvatar.obj'] },
  female: { normal: ['FemaleAvatar.obj'], accessory: ['FemaleAccessoryAvatar.obj'] },
};
const VERSION = '3d069d34'; // of those, filled in by build.mjs
const NAMES = { shirt: 'Your shirts', pants: 'Your pants', picture: 'Pictures' };

let changed = () => {};

// { avatars: 'male' or 'female' -> pose -> its files, shelves: 'shirt', 'pants' and 'picture' -> { name, pictures } }
export async function manifest() {
  const shelves = Object.fromEntries(await Promise.all(Object.entries(NAMES).map(async ([kind, name]) => [kind, { name, pictures: await filesOf(kind) }])));
  const avatars = Object.fromEntries(Object.entries(AVATARS).map(([who, poses]) => [who, Object.fromEntries(Object.entries(poses).map(([pose, files]) => (
    [pose, { base: `avatar/${pose}/`, file: files[0], files: Object.fromEntries(files.map((file) => [file, VERSION])) }])))]));
  return { avatars, shelves };
}
export const pictureUrl = (p) => p.url;

// Resolves to { file, stamp }, see keepFile.
export async function save(kind, name, picture, last) {
  const saved = await keepFile(kind, name, picture, last);
  if (kind !== 'picture') download(picture, saved.file);
  changed();
  return saved;
}
export const openFolder = null;
export async function remove(kind, file) {
  await dropFile(kind, file);
  changed();
}

export const folderOf = () => 'Downloads';
export const savedAs = (file) => `Downloaded “${file}”.`;

export function watch(onChange, live) {
  changed = onChange;
  live('on', '');
  changed();
}
