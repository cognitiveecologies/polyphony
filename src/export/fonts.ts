/**
 * Makes an exported HTML file self-contained: inlines only the @font-face rules for
 * families the page actually uses, with the font files embedded as data URIs.
 */
export async function embedFonts(html: string): Promise<string> {
  const css = await (await fetch('/fonts/fonts.css')).text();
  const faces = css.split('\n').filter((l) => l.startsWith('@font-face'));
  const used = faces.filter((f) => {
    const fam = f.match(/font-family:'([^']+)'/)?.[1];
    return fam && (fam === 'EB Garamond' || html.includes(fam));
  });

  const inlined: string[] = [];
  for (const face of used) {
    const url = face.match(/url\('([^']+)'\)/)?.[1];
    if (!url) continue;
    const buf = await (await fetch(url)).arrayBuffer();
    let bin = '';
    new Uint8Array(buf).forEach((b) => (bin += String.fromCharCode(b)));
    inlined.push(face.replace(url, `data:font/woff2;base64,${btoa(bin)}`));
  }
  return html.replace('<link rel="stylesheet" href="/fonts/fonts.css">', `<style>${inlined.join('\n')}</style>`);
}
