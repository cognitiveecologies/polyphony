// Writes one sample project into ./data/projects so the editor has something
// to show: two public-domain sources (Thoreau's Walden, Darwin's Origin of
// Species) as two voices, a few quotes, and a short essay that weaves them
// with the writer's own sentences.
//
//   npm run seed
//
// Leaves an existing sample project alone.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = process.env.POLYPHONY_DATA || path.join(ROOT, 'data', 'projects');
const dir = path.join(DATA, 'sample-entangled-bank');

try {
  await fs.access(path.join(dir, 'project.json'));
  console.log('The sample project already exists — leaving it alone.');
  process.exit(0);
} catch {
  // not there yet
}

const now = new Date().toISOString();
const voice = (color, symbol, fontFamily, underline, siglum, lane) => ({
  color, highlightColor: color + '33', fontFamily, fontStyle: 'normal', symbol, siglum,
  marginLabel: siglum, underline, lane,
});

const sources = [
  {
    id: 'src-thoreau',
    csl: {
      id: 'src-thoreau', type: 'book', title: 'Walden; or, Life in the Woods',
      author: [{ family: 'Thoreau', given: 'Henry David' }],
      publisher: 'Ticknor and Fields', 'publisher-place': 'Boston', issued: { 'date-parts': [[1854]] },
    },
    voice: voice('#1f6f8b', '★', 'EB Garamond', 'dotted', 'Thoreau', 0),
    createdAt: now, updatedAt: now,
  },
  {
    id: 'src-darwin',
    csl: {
      id: 'src-darwin', type: 'book', title: 'On the Origin of Species by Means of Natural Selection',
      author: [{ family: 'Darwin', given: 'Charles' }],
      publisher: 'John Murray', 'publisher-place': 'London', issued: { 'date-parts': [[1859]] },
    },
    voice: voice('#2a7f62', '●', 'Source Serif 4', 'wavy', 'Darwin', 1),
    createdAt: now, updatedAt: now,
  },
];

const q = (id, sourceId, text, locator, tags) => ({
  id, sourceId, text, locator, locatorType: 'page', tags, origin: 'manual', createdAt: now,
});

const quotes = [
  q('q-woods', 'src-thoreau', 'I went to the woods because I wished to live deliberately, to front only the essential facts of life', '90', ['attention', 'place']),
  q('q-heaven', 'src-thoreau', 'Heaven is under our feet as well as over our heads.', '313', ['ground', 'place']),
  q('q-bank', 'src-darwin', 'It is interesting to contemplate an entangled bank, clothed with many plants of many kinds, with birds singing on the bushes, with various insects flitting about, and with worms crawling through the damp earth', '489', ['ecology', 'attention']),
  q('q-forms', 'src-darwin', 'endless forms most beautiful and most wonderful have been, and are being, evolved.', '490', ['ecology', 'time']),
];

const text = (t, marks) => (marks ? { type: 'text', text: t, marks } : { type: 'text', text: t });
const quoted = (quote) => text(quote.text, [{ type: 'voice', attrs: { sourceId: quote.sourceId, quoteId: quote.id, locator: quote.locator } }]);
const cite = (sourceId, locator) => ({ type: 'citation', attrs: { sourceId, locator, prefix: '', suffix: '', label: '' } });
const [woods, heaven, bank, forms] = quotes;

const content = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [
      text('Both books ask the reader to slow down in front of an ordinary patch of ground. Thoreau goes out to it on purpose: '),
      quoted(woods), text('.'), cite('src-thoreau', '90'),
      text(' Darwin stays put and lets the patch of ground come to him.'),
    ] },
    { type: 'paragraph', content: [
      quoted(bank), text('.'), cite('src-darwin', '489'),
      text(' What changes between the two is not the bank but the kind of attention brought to it: one is a discipline of the self, the other a discipline of description.'),
    ] },
    { type: 'paragraph', content: [
      text('They meet at the end of each book, looking down rather than up. '),
      quoted(heaven), cite('src-thoreau', '313'),
      text(' And, from the bank: '), quoted(forms), cite('src-darwin', '490'),
    ] },
  ],
};

const doc = {
  id: 'doc-bank', title: 'Two ways of looking at a riverbank', content,
  recipe: { channels: ['color', 'symbol'], bwChannels: ['underline', 'symbol'], hoverReveal: true },
  apparatus: {
    style: 'chicago-notes-bibliography', locale: 'en-US', showVoiceKey: true, showFragmentIndex: true,
    showBibliography: true, notePosition: 'footnote', fragmentPageRefStyle: 'index',
  },
  order: 0, createdAt: now, updatedAt: now,
};

const project = {
  id: 'sample-entangled-bank', name: 'Sample: the entangled bank', sources, quotes,
  documentOrder: [doc.id], createdAt: now, updatedAt: now,
};

await fs.mkdir(path.join(dir, 'documents'), { recursive: true });
await fs.writeFile(path.join(dir, 'project.json'), JSON.stringify(project, null, 2));
await fs.writeFile(path.join(dir, 'documents', `${doc.id}.json`), JSON.stringify(doc, null, 2));
console.log(`Seeded "${project.name}" in ${path.relative(ROOT, dir)}`);
