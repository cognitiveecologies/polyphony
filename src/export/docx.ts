import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  FootnoteReferenceRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  AlignmentType,
  UnderlineType,
  ShadingType,
} from 'docx';
import type { PolyphonyDocument, Project, VoiceProfile } from '../model/types';
import { renderMarkers, type RenderMode } from '../render/markers';
import { buildBibliography, formatCitations, NOTE_STYLES, shortAuthor, type CitationRequest } from '../apparatus/engine';
import { collectFragments } from '../editor/extensions';

interface J {
  type?: string;
  text?: string;
  attrs?: Record<string, any>;
  marks?: { type: string; attrs?: Record<string, any> }[];
  content?: J[];
}

const UNDERLINES: Record<VoiceProfile['underline'], (typeof UnderlineType)[keyof typeof UnderlineType] | undefined> = {
  none: undefined,
  solid: UnderlineType.SINGLE,
  dotted: UnderlineType.DOTTED,
  dashed: UnderlineType.DASH,
  wavy: UnderlineType.WAVE,
  double: UnderlineType.DOUBLE,
};

const hex = (c: string) => c.replace('#', '').slice(0, 6);
const FONT_BODY = 'EB Garamond';

/** citeproc returns small HTML (<i>, <b>, spans); turn it into runs. */
function htmlToRuns(html: string, base: { size?: number } = {}): TextRun[] {
  const runs: TextRun[] = [];
  let italics = 0;
  let bold = 0;
  const tokens = html.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#38;/g, '&').split(/(<\/?[a-z][^>]*>)/i);
  for (const t of tokens) {
    if (/^<(i|em)\b/i.test(t)) italics++;
    else if (/^<\/(i|em)>/i.test(t)) italics--;
    else if (/^<(b|strong)\b/i.test(t)) bold++;
    else if (/^<\/(b|strong)>/i.test(t)) bold--;
    else if (t.startsWith('<')) continue;
    else if (t) runs.push(new TextRun({ text: t, italics: italics > 0, bold: bold > 0, font: FONT_BODY, ...base }));
  }
  return runs;
}

export async function buildDocx(doc: PolyphonyDocument, project: Project, mode: RenderMode): Promise<Blob> {
  const { recipe, apparatus } = doc;
  const srcById = new Map(project.sources.map((s) => [s.id, s]));
  const noteStyle = NOTE_STYLES.includes(apparatus.style);
  const content = doc.content as J;
  const useFootnotes = apparatus.notePosition === 'footnote';

  const requests: CitationRequest[] = [];
  const scan = (n: J) => {
    if (n.type === 'citation' && srcById.has(n.attrs?.sourceId)) {
      requests.push({ sourceId: n.attrs!.sourceId, locator: n.attrs!.locator, prefix: n.attrs!.prefix, suffix: n.attrs!.suffix });
    }
    n.content?.forEach(scan);
  };
  scan(content);
  const citationText = formatCitations(requests, project.sources, apparatus);
  let citeIdx = 0;

  const footnotes: Record<number, { children: Paragraph[] }> = {};
  const endnoteTexts: string[] = [];
  const usedIds: string[] = [];
  let noteCount = 0;

  const noteRun = (body: string, isHtml: boolean): TextRun | FootnoteReferenceRun => {
    noteCount++;
    if (useFootnotes) {
      footnotes[noteCount] = {
        children: [new Paragraph({ children: isHtml ? htmlToRuns(body, { size: 20 }) : [new TextRun({ text: body, size: 20, font: FONT_BODY })] })],
      };
      return new FootnoteReferenceRun(noteCount);
    }
    endnoteTexts.push(body);
    return new TextRun({ text: String(noteCount), superScript: true, font: FONT_BODY });
  };

  const fragKey = (k: J) => {
    const m = k.marks?.find((x) => x.type === 'voice');
    return m ? `${m.attrs?.sourceId}|${m.attrs?.quoteId ?? ''}|${m.attrs?.locator ?? ''}` : '';
  };

  const inline = (kids: J[]): (TextRun | FootnoteReferenceRun)[] => {
    const out: (TextRun | FootnoteReferenceRun)[] = [];
    kids.forEach((k, idx) => {
      if (k.type === 'text') {
        const vm = k.marks?.find((m) => m.type === 'voice');
        const italic = k.marks?.some((m) => m.type === 'italic');
        const bold = k.marks?.some((m) => m.type === 'bold');
        const src = vm ? srcById.get(vm.attrs?.sourceId) : undefined;
        if (!src) {
          out.push(new TextRun({ text: k.text ?? '', italics: italic, bold, font: FONT_BODY }));
          return;
        }
        if (!usedIds.includes(src.id)) usedIds.push(src.id);
        const o = renderMarkers(src.voice, recipe, mode);
        const font = o.style.fontFamily?.match(/'([^']+)'/)?.[1];
        out.push(
          new TextRun({
            text: k.text ?? '',
            font: font ?? FONT_BODY,
            color: o.style.color ? hex(o.style.color) : undefined,
            italics: italic || o.style.fontStyle === 'italic',
            bold: bold || o.style.fontWeight === '700',
            smallCaps: o.style.fontVariantCaps === 'small-caps',
            underline: o.style.textDecorationStyle ? { type: UNDERLINES[src.voice.underline] } : undefined,
            shading: o.style.backgroundColor ? { type: ShadingType.CLEAR, fill: hex(o.style.backgroundColor), color: 'auto' } : undefined,
          }),
        );
        // symbol / siglum go after the last text node of a fragment
        const next = kids[idx + 1];
        if (!(next && next.type === 'text' && fragKey(next) === fragKey(k))) {
          const color = mode === 'bw' ? '000000' : hex(src.voice.color);
          if (o.symbol) out.push(new TextRun({ text: o.symbol, color, size: 18, font: 'Arial Unicode MS' }));
          if (o.siglum) out.push(new TextRun({ text: o.siglum, color, superScript: true, size: 16, font: FONT_BODY }));
        }
      } else if (k.type === 'hardBreak') out.push(new TextRun({ break: 1 }));
      else if (k.type === 'note') out.push(noteRun(String(k.attrs?.text ?? ''), false));
      else if (k.type === 'citation') {
        const t = citationText[citeIdx++];
        if (t === undefined) return;
        if (noteStyle) out.push(noteRun(t, true));
        else out.push(...htmlToRuns(t));
      }
    });
    return out;
  };

  const block = (n: J): (Paragraph | Table)[] => {
    const kids = n.content ?? [];
    switch (n.type) {
      case 'doc':
        return kids.flatMap(block);
      case 'paragraph':
        return [new Paragraph({ children: inline(kids), spacing: { after: 140 }, alignment: AlignmentType.JUSTIFIED })];
      case 'heading':
        return [new Paragraph({ children: inline(kids), heading: n.attrs?.level === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2 })];
      case 'blockquote':
        return kids.flatMap(block).map((b) => b);
      case 'bulletList':
      case 'orderedList':
        return kids.flatMap((li) => (li.content ?? []).flatMap(block));
      case 'chorus': {
        const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
        const cells = kids.map(
          (lane) =>
            new TableCell({
              width: { size: Math.floor(100 / kids.length), type: WidthType.PERCENTAGE },
              borders: { top: none, bottom: none, left: none, right: none },
              children: (lane.content ?? []).flatMap(block) as Paragraph[],
            }),
        );
        return [new Table({ rows: [new TableRow({ children: cells })], width: { size: 100, type: WidthType.PERCENTAGE } })];
      }
      default:
        return kids.flatMap(block);
    }
  };

  const children: (Paragraph | Table)[] = [
    new Paragraph({ text: doc.title, heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER }),
    ...block(content),
  ];

  // --- apparatus ---
  const usedSources = usedIds.map((id) => srcById.get(id)!).filter(Boolean);
  const h2 = (t: string) => new Paragraph({ text: t, heading: HeadingLevel.HEADING_2, spacing: { before: 400, after: 160 } });

  if (!useFootnotes && endnoteTexts.length) {
    children.push(h2('Notes'));
    endnoteTexts.forEach((t, i) =>
      children.push(new Paragraph({ children: [new TextRun({ text: `${i + 1}. `, font: FONT_BODY }), ...htmlToRuns(t)] })),
    );
  }

  if (apparatus.showVoiceKey && usedSources.length) {
    children.push(h2('Voices'));
    for (const s of usedSources) {
      const o = renderMarkers(s.voice, recipe, mode);
      const bib = buildBibliography([s], apparatus)[0]?.html ?? '';
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `${o.symbol}${o.siglum ? ' ' + o.siglum : ''}  `, color: mode === 'bw' ? '000000' : hex(s.voice.color), font: 'Arial Unicode MS' }),
            ...htmlToRuns(bib),
          ],
        }),
      );
    }
  }

  if (apparatus.showFragmentIndex) {
    const frags = collectFragments(doc.content).filter((f) => srcById.has(f.sourceId));
    if (frags.length) {
      children.push(h2('Fragment index'));
      for (const f of frags) {
        const s = srcById.get(f.sourceId)!;
        const o = renderMarkers(s.voice, recipe, mode);
        const words = f.text.split(/\s+/);
        children.push(
          new Paragraph({
            children: [
              new TextRun({ text: `${o.symbol || o.siglum || '·'}  `, color: mode === 'bw' ? '000000' : hex(s.voice.color), font: 'Arial Unicode MS' }),
              new TextRun({ text: `“${words.slice(0, 8).join(' ')}${words.length > 8 ? '…' : ''}” — ${shortAuthor(s.csl)}${f.locator ? ', ' + f.locator : ''} (¶${f.paragraph})`, font: FONT_BODY, size: 20 }),
            ],
          }),
        );
      }
    }
  }

  if (apparatus.showBibliography && usedSources.length) {
    children.push(h2('Bibliography'));
    for (const e of buildBibliography(usedSources, apparatus)) {
      children.push(new Paragraph({ children: htmlToRuns(e.html), indent: { left: 540, hanging: 540 }, spacing: { after: 100 } }));
    }
  }

  const document = new Document({
    creator: 'Polyphony',
    title: doc.title,
    styles: { default: { document: { run: { font: FONT_BODY, size: 24 } } } },
    footnotes,
    sections: [{ children }],
  });
  return Packer.toBlob(document);
}
