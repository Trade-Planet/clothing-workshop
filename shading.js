// Ready-made shading to lay over a design, see Design.shade(). Each style has a see-through
// picture on the template for both garments, and a small one that shows what it looks like.

const STYLES = ['Long Sweep', 'Zigzag Folds', 'Soft Drape', 'Sharp Creases', 'Smooth Shade', 'Baggy Folds', 'Crumpled Cloth',
  'Tight Stretch', 'Scrunched Ends', 'Diagonal Twist', 'Long Pleats', 'Comic Shade', 'Silk Waves', 'Puffy Quilt',
  'Crystal Facets'];

// The styles for a garment, as { name, picture, small }.
export const shadesFor = (kind) => STYLES.map((name) => {
  const file = `shading/${name.toLowerCase().replaceAll(' ', '-')}-${kind}`;
  return { name, picture: `${file}.png`, small: `${file}.jpg` };
});
