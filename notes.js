// The patch notes, newest first. A new version goes on top: the Updates button then gets a
// dot, until people have looked. A version can have the lists added, better and fixed.
// Name the report a change came from by its number on GitHub, and it becomes a link to it:
//   fixed: ['Text no longer disappears when you turn it (#12).'],
export const NOTES = [
  {
    version: '1.6',
    date: '31 December 2026',
    fixed: [
      'Half see-through colours turned white in the saved picture. They now stay see-through, so the body colour of the avatar shows through them.',
      'Save template, “To draw on”, was filled with white. Parts without paint are now see-through there, and half see-through colours stay as they are.',
      'Pictures with half see-through colours keep those when you open them.',
    ],
  },
  {
    version: '1.5',
    date: '30 December 2026',
    better: [
      'Save puts your design on our own template, with the background and the name of every part. You upload it to BrickPlanet as before.',
      'Very thin lines on a part without paint show up better on avatars with a darker body colour.',
    ],
    fixed: [
      'Shading on a part without colour was saved with holes, where the body colour of the avatar showed. It now covers the whole part, as white cloth.',
      'Lines and text on a part without paint had a thin light edge, which showed on avatars with a darker body colour.',
    ],
  },
  {
    version: '1.4',
    date: '29 December 2026',
    added: [
      'Save template, below the template: a picture of our own template with your design on it and the name of every part, for any drawing program.',
      'Choose “To draw on” for the real shape of the male or the female avatar. A circle stays a circle there, and lines meet at the seams. Drop it back on the page when you are done.',
      'Choose “To upload to BrickPlanet” for a template that you can upload there as it is.',
    ],
    better: [
      'You can drop a picture anywhere on the page, also one you saved, to go on with it.',
    ],
    fixed: [
      'Ten of the shading styles left a thin line on top of the right leg, and a grey square in the saved picture.',
    ],
  },
  {
    version: '1.3',
    date: '26 December 2026',
    added: [
      'Shading: fifteen ready-made styles to put over your colours, from soft folds to crystal. Click one to try it, and another one to change it. It gets a layer of its own, so you can make it softer or take it off.',
    ],
    better: [
      'Parts with no paint now show the bare white body instead of black. Leave the hands without paint if you want no gloves.',
      'Saving again after a change makes a new file, such as “My shirt (2)”, so your earlier ones stay.',
      'The avatar looks sharper from the side.',
    ],
  },
  {
    version: '1.2',
    date: '26 December 2026',
    added: [
      'Female avatar: Male and Female, below the avatar, switch between the two. The template changes along, so a circle you put on her is round on her.',
    ],
  },
  {
    version: '1.1',
    date: '26 December 2026',
    added: [
      'Updates: this list, so you can see what changed.',
      'Feedback: a button to report a bug or share an idea.',
      'Your browser asks before the page closes if you changed something since your last Save.',
      'The tour and Help explain how saving works, and how not to lose your work. A short reminder shows once an hour.',
    ],
  },
  {
    version: '1.0',
    date: '26 December 2026',
    added: ['The first version. Make shirts and pants, see them on the avatar, and save them for BrickPlanet.'],
  },
];
