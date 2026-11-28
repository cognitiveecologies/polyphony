// Copies the open-licence fonts used by the typeface channel into public/fonts
// and writes public/fonts/fonts.css. Run once after `npm install`.
import fs from 'node:fs';
import path from 'node:path';

const fams = [
  ['EB Garamond', 'eb-garamond'],
  ['Source Serif 4', 'source-serif-4'],
  ['IBM Plex Sans', 'ibm-plex-sans'],
  ['IBM Plex Mono', 'ibm-plex-mono'],
  ['Cormorant', 'cormorant'],
  ['Libre Franklin', 'libre-franklin'],
  ['Inter', 'inter'],
];
const out = 'public/fonts';
let css = '';
for (const [name, pkg] of fams) {
  const dir = `node_modules/@fontsource/${pkg}/files`;
  for (const weight of [400, 700]) {
    for (const style of ['normal', 'italic']) {
      const file = `${pkg}-latin-${weight}-${style}.woff2`;
      const src = path.join(dir, file);
      if (!fs.existsSync(src)) continue;
      fs.copyFileSync(src, path.join(out, file));
      css += `@font-face{font-family:'${name}';font-style:${style};font-weight:${weight};font-display:swap;src:url('/fonts/${file}') format('woff2');}\n`;
    }
  }
}
fs.writeFileSync(path.join(out, 'fonts.css'), css);
console.log('fonts written:', fs.readdirSync(out).length);
