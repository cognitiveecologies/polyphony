// Polyphony local server.
// - serves the built app
// - persists projects to disk (data/projects/<id>/project.json + documents/)
// - proxies Zotero's local API (avoids CORS)
// - renders PDFs with headless Chrome

import express from 'express';
import cors from 'cors';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA = process.env.POLYPHONY_DATA || path.join(ROOT, 'data', 'projects');
const PORT = Number(process.env.PORT || 4747);
const ZOTERO = 'http://127.0.0.1:23119';
const CHROME =
  process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const app = express();
app.use(cors());
app.use(express.json({ limit: '25mb' }));

const safeId = (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, '');
const projectDir = (id) => path.join(DATA, safeId(id));

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJsonAtomic(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(data, null, 2));
  await fs.rename(tmp, file);
}

// ---------- projects ----------
app.get('/api/projects', async (_req, res) => {
  await fs.mkdir(DATA, { recursive: true });
  const dirs = await fs.readdir(DATA, { withFileTypes: true });
  const out = [];
  for (const d of dirs.filter((d) => d.isDirectory())) {
    const p = await readJson(path.join(DATA, d.name, 'project.json'), null);
    if (p) out.push({ id: p.id, name: p.name, updatedAt: p.updatedAt });
  }
  res.json(out.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')));
});

app.get('/api/projects/:id', async (req, res) => {
  const dir = projectDir(req.params.id);
  const project = await readJson(path.join(dir, 'project.json'), null);
  if (!project) return res.status(404).json({ error: 'not found' });
  const docs = [];
  for (const docId of project.documentOrder || []) {
    const d = await readJson(path.join(dir, 'documents', `${safeId(docId)}.json`), null);
    if (d) docs.push(d);
  }
  res.json({ project, documents: docs });
});

app.put('/api/projects/:id', async (req, res) => {
  const dir = projectDir(req.params.id);
  await writeJsonAtomic(path.join(dir, 'project.json'), req.body);
  res.json({ ok: true });
});

app.put('/api/projects/:id/documents/:docId', async (req, res) => {
  const dir = projectDir(req.params.id);
  await writeJsonAtomic(path.join(dir, 'documents', `${safeId(req.params.docId)}.json`), req.body);
  res.json({ ok: true });
});

app.delete('/api/projects/:id/documents/:docId', async (req, res) => {
  const dir = projectDir(req.params.id);
  await fs.rm(path.join(dir, 'documents', `${safeId(req.params.docId)}.json`), { force: true });
  res.json({ ok: true });
});

// ---------- Zotero proxy ----------
app.get('/zotero/status', async (_req, res) => {
  try {
    const ping = await fetch(`${ZOTERO}/connector/ping`, { signal: AbortSignal.timeout(2000) });
    if (!ping.ok) return res.json({ running: false, api: false });
    const api = await fetch(`${ZOTERO}/api/users/0/items?limit=1`, {
      signal: AbortSignal.timeout(2000),
    });
    res.json({ running: true, api: api.ok });
  } catch {
    res.json({ running: false, api: false });
  }
});

app.use('/zotero/api', async (req, res) => {
  try {
    const url = `${ZOTERO}/api${req.url}`;
    const r = await fetch(url, {
      headers: { 'Zotero-API-Version': '3' },
      signal: AbortSignal.timeout(15000),
    });
    res.status(r.status);
    const ct = r.headers.get('content-type');
    if (ct) res.type(ct);
    for (const h of ['total-results', 'link']) {
      const v = r.headers.get(h);
      if (v) res.set(h, v);
    }
    res.send(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    res.status(502).json({ error: 'Zotero unreachable', detail: String(e) });
  }
});

// ---------- PDF export ----------
// The HTML is parked at a URL so relative assets (/fonts, /paged.polyfill.min.js) resolve.
const parked = new Map();
app.get('/api/export/tmp/:id', (req, res) => {
  const html = parked.get(req.params.id);
  if (!html) return res.status(404).end();
  res.type('html').send(html);
});

app.post('/api/export/pdf', async (req, res) => {
  const { html } = req.body;
  if (typeof html !== 'string') return res.status(400).json({ error: 'html required' });
  const id = Math.random().toString(36).slice(2);
  parked.set(id, html);
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${PORT}/api/export/tmp/${id}`, {
      waitUntil: 'networkidle0',
      timeout: 60000,
    });
    // Paged.js sets window.__pagedDone once pagination has finished.
    await page.waitForFunction('window.__pagedDone === true', { timeout: 90000 });
    await page.evaluateHandle('document.fonts.ready');
    const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true });
    res.type('application/pdf').send(Buffer.from(pdf));
  } catch (e) {
    res.status(500).json({ error: String(e) });
  } finally {
    parked.delete(id);
    await browser?.close();
  }
});

// ---------- static app ----------
const dist = path.join(ROOT, 'dist');
app.use(express.static(dist));
app.use(express.static(path.join(ROOT, 'public')));
app.get(/^(?!\/(api|zotero)\/).*/, async (_req, res) => {
  res.sendFile(path.join(dist, 'index.html'), (err) => err && res.status(404).end());
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Polyphony server on http://localhost:${PORT}`);
});
