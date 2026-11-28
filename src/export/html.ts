import type { PolyphonyDocument, Project, Source } from '../model/types';
import { renderMarkers, styleToCss, type RenderMode } from '../render/markers';
import {
  buildBibliography,
  formatCitations,
  NOTE_STYLES,
  shortAuthor,
  type CitationRequest,
} from '../apparatus/engine';
import { collectFragments } from '../editor/extensions';

export type ExportTarget = 'pdf' | 'html';

interface J {
  type?: string;
  text?: string;
  attrs?: Record<string, any>;
  marks?: { type: string; attrs?: Record<string, any> }[];
  content?: J[];
}

const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const voiceKeyOf = (m?: { attrs?: Record<string, any> }) =>
  m ? `${m.attrs?.sourceId}|${m.attrs?.quoteId ?? ''}|${m.attrs?.locator ?? ''}` : '';

/** Everything that isn't the voice mark: bold, italic, etc. */
function wrapPlainMarks(html: string, marks: J['marks'] = []): string {
  let out = html;
  for (const m of marks) {
    if (m.type === 'bold') out = `<strong>${out}</strong>`;
    else if (m.type === 'italic') out = `<em>${out}</em>`;
    else if (m.type === 'underline') out = `<u>${out}</u>`;
    else if (m.type === 'strike') out = `<s>${out}</s>`;
    else if (m.type === 'code') out = `<code>${out}</code>`;
    else if (m.type === 'link') out = `<a href="${esc(m.attrs?.href)}">${out}</a>`;
  }
  return out;
}

export interface BuildOptions {
  doc: PolyphonyDocument;
  project: Project;
  mode: RenderMode; // 'color' | 'bw' for exports
  target: ExportTarget;
}

export function buildDocumentHtml({ doc, project, mode, target }: BuildOptions): string {
  const { recipe, apparatus } = doc;
  const srcById = new Map(project.sources.map((s) => [s.id, s]));
  const noteStyle = NOTE_STYLES.includes(apparatus.style);
  const content = doc.content as J;
  const pdf = target === 'pdf';

  // --- pre-pass: gather conventional citations in document order ---
  const requests: CitationRequest[] = [];
  const scan = (n: J) => {
    if (n.type === 'citation' && n.attrs?.sourceId && srcById.has(n.attrs.sourceId)) {
      requests.push({
        sourceId: n.attrs.sourceId,
        locator: n.attrs.locator,
        prefix: n.attrs.prefix,
        suffix: n.attrs.suffix,
      });
    }
    n.content?.forEach(scan);
  };
  scan(content);
  const citationText = formatCitations(requests, project.sources, apparatus);

  // --- render pass ---
  const notes: string[] = []; // note bodies, numbered in order
  let citeIdx = 0;
  let fragNo = 0;
  const usedSources: Source[] = [];
  const markUsed = (id: string) => {
    const s = srcById.get(id);
    if (s && !usedSources.includes(s)) usedSources.push(s);
  };

  const noteRef = (bodyHtml: string): string => {
    notes.push(bodyHtml);
    const n = notes.length;
    if (apparatus.notePosition === 'footnote' && pdf) {
      return `<span class="fn">${bodyHtml}</span>`;
    }
    return `<sup class="noteref"><a id="ref${n}" href="#note${n}">${n}</a></sup>`;
  };

  const renderInlineRun = (kids: J[]): string => {
    let html = '';
    let i = 0;
    while (i < kids.length) {
      const k = kids[i];
      const vm = k.marks?.find((m) => m.type === 'voice');

      if (k.type === 'text' && vm) {
        // gather the whole fragment (same voice attrs, adjacent text nodes)
        const key = voiceKeyOf(vm);
        let inner = '';
        while (i < kids.length && kids[i].type === 'text' && voiceKeyOf(kids[i].marks?.find((m) => m.type === 'voice')) === key) {
          inner += wrapPlainMarks(esc(kids[i].text), kids[i].marks?.filter((m) => m.type !== 'voice'));
          i++;
        }
        const src = srcById.get(vm.attrs?.sourceId);
        if (!src) {
          html += inner;
          continue;
        }
        markUsed(src.id);
        fragNo++;
        const out = renderMarkers(src.voice, recipe, mode);
        const markerColor = mode === 'bw' ? '#000' : src.voice.color;
        let marker = '';
        if (out.symbol) marker += esc(out.symbol);
        if (out.siglum) marker += `<sup class="siglum">${esc(out.siglum)}</sup>`;
        const markerHtml = marker ? `<span class="marker" style="color:${markerColor}">${marker}</span>` : '';
        const margin = out.margin
          ? `<span class="mm" style="color:${markerColor}">${esc(out.margin)}</span>`
          : '';
        const tip = `${shortAuthor(src.csl)}${vm.attrs?.locator ? ', ' + vm.attrs.locator : ''}`;
        html += `<span class="frag${!pdf && recipe.hoverReveal ? ' hov' : ''}" id="f${fragNo}" data-tip="${esc(tip)}" style="${esc(styleToCss(out.style))}">${inner}</span>${markerHtml}${margin}`;
        continue;
      }

      if (k.type === 'text') html += wrapPlainMarks(esc(k.text), k.marks);
      else if (k.type === 'hardBreak') html += '<br>';
      else if (k.type === 'note') html += noteRef(esc(k.attrs?.text));
      else if (k.type === 'citation') {
        const text = citationText[citeIdx++];
        if (text === undefined) html += '';
        else if (noteStyle) html += noteRef(text);
        else html += `<span class="cite">${text}</span>`;
      }
      i++;
    }
    return html;
  };

  const renderNode = (n: J): string => {
    const kids = n.content ?? [];
    switch (n.type) {
      case 'doc':
        return kids.map(renderNode).join('');
      case 'paragraph':
        return `<p>${renderInlineRun(kids)}</p>`;
      case 'heading':
        return `<h${n.attrs?.level ?? 2}>${renderInlineRun(kids)}</h${n.attrs?.level ?? 2}>`;
      case 'blockquote':
        return `<blockquote>${kids.map(renderNode).join('')}</blockquote>`;
      case 'bulletList':
        return `<ul>${kids.map(renderNode).join('')}</ul>`;
      case 'orderedList':
        return `<ol>${kids.map(renderNode).join('')}</ol>`;
      case 'listItem':
        return `<li>${kids.map(renderNode).join('')}</li>`;
      case 'horizontalRule':
        return '<hr>';
      case 'chorus':
        return `<div class="chorus" style="grid-template-columns:repeat(${kids.length},1fr)">${kids.map(renderNode).join('')}</div>`;
      case 'chorusLane':
        return `<div class="lane">${kids.map(renderNode).join('')}</div>`;
      default:
        return kids.length ? kids.map(renderNode).join('') : '';
    }
  };

  const body = renderNode(content);

  // --- apparatus ---
  const parts: string[] = [];

  if (apparatus.notePosition === 'endnote' || !pdf) {
    if (notes.length) {
      parts.push(
        `<section class="apparatus notes"><h2>Notes</h2><ol class="endnotes">${notes
          .map((t, i) => `<li id="note${i + 1}" value="${i + 1}">${t} <a class="back" href="#ref${i + 1}">↩</a></li>`)
          .join('')}</ol></section>`,
      );
    }
  }

  if (apparatus.showVoiceKey && usedSources.length) {
    const rows = usedSources
      .map((s) => {
        const out = renderMarkers(s.voice, recipe, mode);
        const sample = `<span class="frag" style="${esc(styleToCss(out.style))}">${esc(shortAuthor(s.csl))}</span>`;
        const color = mode === 'bw' ? '#000' : s.voice.color;
        const glyph = `<span class="marker" style="color:${color}">${esc(out.symbol)}${out.siglum ? `<sup class="siglum">${esc(out.siglum)}</sup>` : ''}</span>`;
        const bib = buildBibliography([s], apparatus)[0]?.html ?? '';
        return `<tr><td class="k-sample">${sample}${glyph}</td><td class="k-ref">${bib}</td></tr>`;
      })
      .join('');
    parts.push(`<section class="apparatus key"><h2>Voices</h2><table>${rows}</table></section>`);
  }

  if (apparatus.showFragmentIndex && fragNo > 0) {
    const frags = collectFragments(doc.content).filter((f) => srcById.has(f.sourceId));
    const rows = frags
      .map((f, i) => {
        const s = srcById.get(f.sourceId)!;
        const out = renderMarkers(s.voice, recipe, mode);
        const color = mode === 'bw' ? '#000' : s.voice.color;
        const words = f.text.split(/\s+/);
        const snippet = words.slice(0, 8).join(' ') + (words.length > 8 ? '…' : '');
        const loc = f.locator ? `, ${esc(f.locator)}` : '';
        const where = pdf
          ? `<a class="pageref" href="#f${i + 1}"></a>`
          : `¶${f.paragraph}`;
        return `<tr><td class="fi-mark" style="color:${color}">${esc(out.symbol || out.siglum || '·')}</td><td class="fi-text">“${esc(snippet)}”</td><td class="fi-src">${esc(shortAuthor(s.csl))}${loc}</td><td class="fi-where">${where}</td></tr>`;
      })
      .join('');
    parts.push(
      `<section class="apparatus index"><h2>Fragment index</h2><table><thead><tr><th></th><th>Fragment</th><th>Source</th><th>${pdf ? 'Page' : 'Para.'}</th></tr></thead><tbody>${rows}</tbody></table></section>`,
    );
  }

  if (apparatus.showBibliography && usedSources.length) {
    const entries = buildBibliography(usedSources, apparatus)
      .map((e) => e.html)
      .join('');
    parts.push(`<section class="apparatus bib"><h2>Bibliography</h2>${entries}</section>`);
  }

  return wrapPage(doc.title, `<h1 class="title">${esc(doc.title)}</h1>${body}${parts.join('')}`, target);
}

function wrapPage(title: string, inner: string, target: ExportTarget): string {
  const pdf = target === 'pdf';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<link rel="stylesheet" href="/fonts/fonts.css">
<style>${PAGE_CSS}${pdf ? PDF_CSS : WEB_CSS}</style>
${pdf ? `<script>window.PagedConfig={auto:true,after:()=>{window.__pagedDone=true}};</script><script src="/paged.polyfill.min.js"></script>` : ''}
</head><body>${inner}</body></html>`;
}

const PAGE_CSS = `
:root{--ink:#1a1a1a}
*{box-sizing:border-box}
body{font-family:'EB Garamond',Georgia,serif;color:var(--ink);line-height:1.45;font-size:11.5pt;margin:0}
h1.title{font-size:22pt;font-weight:400;margin:0 0 1.2em;text-align:center}
h1,h2,h3{font-weight:500;line-height:1.2}
p{margin:0 0 .7em;text-align:justify;hyphens:auto;position:relative}
blockquote{margin:1em 2em;font-size:.95em}
.marker{font-size:.8em;margin-left:.12em;white-space:nowrap}
.siglum{font-size:.65em;margin-left:.05em;font-variant-caps:all-small-caps;letter-spacing:.03em}
.chorus{display:grid;gap:1.2em;margin:1em 0;padding:.6em 0;border-top:.5pt solid #999;border-bottom:.5pt solid #999}
.chorus p{text-align:left;margin:0 0 .5em}
.apparatus{margin-top:2.2em}
.apparatus h2{font-size:14pt;font-weight:500;margin:0 0 .6em;break-after:avoid}
.key table,.index table{width:100%;border-collapse:collapse;font-size:.9em}
.key td,.index td,.index th{padding:.25em .5em .25em 0;vertical-align:top;text-align:left}
.index th{font-weight:500;border-bottom:.5pt solid #999;font-size:.85em}
.fi-mark{width:1.4em}.fi-where{text-align:right;white-space:nowrap}
.k-sample{white-space:nowrap;width:9em}
.csl-entry{margin:0 0 .5em;padding-left:1.5em;text-indent:-1.5em;text-align:left}
.k-ref .csl-entry{margin:0;padding:0;text-indent:0}
.endnotes{font-size:.9em;padding-left:1.4em}
.endnotes .back{text-decoration:none;color:#888}
.mm{position:absolute;left:calc(100% + .35in);width:.8in;font-size:.7em;line-height:1.2;text-align:left;font-style:italic}
`;

const PDF_CSS = `
@page{size:6in 9in;margin:.85in .8in .95in .85in;
  @bottom-center{content:counter(page);font-family:'EB Garamond',serif;font-size:9.5pt}}
@page :first{@bottom-center{content:none}}
.fn{float:footnote;font-size:9pt;line-height:1.3;text-align:left}
::footnote-call{font-size:.7em;vertical-align:super;line-height:0}
::footnote-marker{font-size:.85em;font-weight:400}
@page{@footnote{border-top:.5pt solid #777;padding-top:.3em;margin-top:.6em}}
.pageref{color:inherit;text-decoration:none}
.pageref::after{content:target-counter(attr(href),page)}
.apparatus{break-before:auto}
.apparatus.key,.apparatus.notes{break-before:page}
tr{break-inside:avoid}
`;

const WEB_CSS = `
body{max-width:38em;margin:3em auto;padding:0 1.2em;font-size:18px}
.pageref{display:none}
.hov{position:relative;cursor:help}
.hov:hover::after{content:attr(data-tip);position:absolute;left:0;top:-1.9em;white-space:nowrap;background:#222;color:#fff;font:12px/1 system-ui,sans-serif;padding:.4em .6em;border-radius:4px;z-index:5}
.mm{position:absolute;left:calc(100% + 1.2em)}
@media print{.hov:hover::after{display:none}}
`;
