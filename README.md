# Polyphony

A word processor for texts woven from many voices: essays, chapters and collages
that braid quotations from many sources with your own sentences.

Every source is a **voice** with its own visual identity (ink colour, typeface,
symbol, underline style, siglum or margin label). Every quoted fragment stays visibly
attached to the voice it came from, so you can see the weave at a glance, hover to
reveal the source and page, and still export a clean, properly cited document.

![The editor](docs/screenshots/editor.jpg)

![Export](docs/screenshots/export.jpg)

## What it does

- **A library of sources and quotes.** Add sources by hand (CSL-JSON underneath) or
  import them, with their PDF annotations, from a running
  [Zotero](https://www.zotero.org/) through its local API. Paste quotes one at a time
  or in bulk, with locators and tags.
- **Voices you can see.** Pick which marker channels a document uses: colour,
  highlight, typeface, underline, symbol, siglum or margin label. Each has a separate
  black-and-white mapping, so a printed copy still tells the voices apart.
- **Paint with a voice.** Select text and mark it as belonging to a source, or insert a
  saved quote directly. Each quote shows how many times it's been used.
- **Citations and apparatus.** Citations, footnotes and endnotes go through
  [citeproc-js](https://github.com/Juris-M/citeproc-js), with Chicago (notes and
  author-date), MLA and MHRA styles. Optional voice key, fragment index (with page
  references) and bibliography.
- **Chorus blocks.** A score-like layout where several voices run side by side in
  lanes.
- **Export.** PDF (paged with Paged.js and printed by headless Chrome), Word
  (`.docx`) and a standalone web page, in colour or black and white.

## How it works

- **Stack.** Vite + React 19 + TypeScript, with a [TipTap](https://tiptap.dev) /
  ProseMirror editor. A small Express server (`server/index.mjs`) saves projects to
  disk, proxies Zotero's local API (avoiding CORS) and renders PDFs.
- **`src/model/types.ts`** holds the data model: a project is a shared library of
  sources and quotes plus one or more documents that weave from it. Sources carry
  CSL-JSON, the format Zotero and citeproc both speak.
- **`src/editor/extensions.ts`** defines the custom TipTap pieces: the `voice` mark
  (source, quote and locator on a span of text), and `citation`, `note` and `chorus`
  nodes.
- **`src/render/markers.ts`** turns a voice profile and the chosen channels into the
  on-screen and print styling. **`src/apparatus/`** builds citations and the
  bibliography. **`src/export/`** writes HTML, DOCX and print-ready pages.
- Projects are plain JSON on disk: `data/projects/<id>/project.json` plus one file per
  document.

## Run it

Requires **Node 24+**.

```bash
npm install
npm run seed      # a sample project quoting Thoreau and Darwin (both public domain)
npm start         # builds, then serves everything at http://localhost:4747
```

For development, run `npm run server` in one terminal and `npm run dev` in another
(Vite on :5173 proxies `/api` and `/zotero` to the server).

Settings, all optional, as environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4747` | Server port |
| `POLYPHONY_DATA` | `./data/projects` | Where projects are saved |
| `CHROME_PATH` | macOS Chrome location | Chrome or Chromium binary used for PDF export |

Zotero import needs the Zotero desktop app running, with its local API enabled. When
Zotero isn't running, the rest of the app works normally.

## Tests

```bash
npm run typecheck
npm test
```

## License

MIT. See [LICENSE](LICENSE). The bundled fonts in `public/fonts/` are under their own
open licences (SIL Open Font License).
