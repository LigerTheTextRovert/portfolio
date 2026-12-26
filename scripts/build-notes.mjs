import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import matter from 'gray-matter';
import { marked } from 'marked';
import { createHighlighter } from 'shiki';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOTES_SRC = path.join(ROOT, 'src', 'notes');
const TEMPLATE = path.join(ROOT, 'src', 'templates', 'note.html');
const DDIA_TEMPLATE = path.join(ROOT, 'src', 'templates', 'ddia.html');

const LANGS = ['en', 'fa'];
const LANG_LABEL = { en: 'EN', fa: 'فا' };
const OG_LOCALE = { en: 'en_US', fa: 'fa_IR' };

const SITE_URL = (process.env.SITE_URL ?? '').replace(/\/+$/, '');
const absolute = (pathname) => (SITE_URL ? `${SITE_URL}${pathname}` : pathname);

const SHIKI_THEME = 'dark-plus';
const SHIKI_LANGS = [
  'sql',
  'javascript',
  'typescript',
  'jsx',
  'tsx',
  'go',
  'bash',
  'shell',
  'json',
  'yaml',
  'html',
  'css',
  'python',
  'rust',
  'diff',
  'docker',
  'markdown',
  'toml',
  'graphql',
  'c',
  'cpp',
  'asm',
];

let highlighterPromise;

function getHighlighter() {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighter({ themes: [SHIKI_THEME], langs: SHIKI_LANGS });
  }
  return highlighterPromise;
}

let markedReady = false;

async function ensureMarked() {
  if (markedReady) return;
  const highlighter = await getHighlighter();
  const loaded = new Set(highlighter.getLoadedLanguages());
  marked.use({
    gfm: true,
    breaks: false,
    renderer: {
      code({ text, lang }) {
        const requested = (lang ?? '').trim().split(/\s+/)[0];
        const language = requested && loaded.has(requested) ? requested : 'text';
        return highlighter.codeToHtml(text, { lang: language, theme: SHIKI_THEME });
      },
    },
  });
  markedReady = true;
}

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function parseFile(name) {
  const match = name.match(/^(?<slug>.+?)\.(?<lang>[a-z]{2})\.md$/);
  if (match) {
    return { slug: match.groups.slug, lang: match.groups.lang };
  }
  if (name.endsWith('.md')) {
    return { slug: name.slice(0, -3), lang: 'en' };
  }
  return null;
}

function formatDate(iso, lang) {
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso ?? '');
  const locale = lang === 'fa' ? 'fa-IR' : 'en-US';
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

function isoDate(iso) {
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

function readingMinutes(markdown) {
  const words = markdown.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

function outputPath(slug, lang) {
  return lang === 'fa'
    ? path.join(ROOT, 'fa', 'notes', `${slug}.html`)
    : path.join(ROOT, 'notes', `${slug}.html`);
}

function urlPath(slug, lang) {
  return lang === 'fa' ? `/fa/notes/${slug}.html` : `/notes/${slug}.html`;
}

function noteUrl(slug, note) {
  return urlPath(slug, note.langs[0] ?? 'en');
}

function renderSwitcher(slug, current, available) {
  const parts = LANGS.filter((lang) => available.includes(lang)).map((lang) => {
    if (lang === current) {
      return `<span class="note__lang is-current" aria-current="page">${LANG_LABEL[lang]}</span>`;
    }
    return `<a class="note__lang" href="${urlPath(slug, lang)}">${LANG_LABEL[lang]}</a>`;
  });
  if (parts.length < 2) return '';
  return `<nav class="note__langs" aria-label="Language">${parts.join('<span class="note__lang-sep" aria-hidden="true">·</span>')}</nav>`;
}

function renderTags(tags) {
  if (!tags || tags.length === 0) return '';
  const items = tags
    .map((tag) => `<li class="note__tag">${escapeHtml(tag)}</li>`)
    .join('');
  return `<ul class="note__tags">${items}</ul>`;
}

function renderHomeEntries(notes, includeDrafts = false) {
  const regular = notes.filter((note) => includeDrafts || !note.draft);
  const parts = [];

  regular.forEach((note, index) => {
    const num = String(index + 1).padStart(2, '0');
    const title = note.title.en || note.title.fa || note.slug;
    const kind = note.langs.length > 1 ? 'Note · EN / فا' : `Note · ${LANG_LABEL[note.langs[0]]}`;
    const desc = note.summary.en || note.summary.fa || '';
    const date = formatDate(note.date, 'en');
    parts.push(`<a class="entry" href="${noteUrl(note.slug, note)}" data-reveal>
              <span class="entry__index">${num}</span>
              <span class="entry__title">${escapeHtml(title)}</span>
              <span class="entry__kind">${escapeHtml(kind)}</span>
              <p class="entry__desc">${escapeHtml(desc)}</p>
              <dl class="entry__meta">
                <div><dt>Date</dt><dd>${escapeHtml(date)}</dd></div>
              </dl>
              <span class="entry__arrow" aria-hidden="true">→</span>
            </a>`);
  });

  return parts.length === 0 ? '' : parts.join('\n');
}

async function loadNotes() {
  if (!existsSync(NOTES_SRC)) return [];

  const files = (await readdir(NOTES_SRC)).filter((name) => name.endsWith('.md'));
  const bySlug = new Map();

  for (const name of files) {
    const parsed = parseFile(name);
    if (!parsed || !LANGS.includes(parsed.lang)) continue;

    const raw = await readFile(path.join(NOTES_SRC, name), 'utf8');
    const { data, content } = matter(raw);

    const entry = bySlug.get(parsed.slug) ?? {
      slug: parsed.slug,
      date: data.date ?? '',
      tags: [],
      langs: [],
      title: {},
      summary: {},
      body: {},
      minutes: {},
      draft: false,
    };

    entry.langs.push(parsed.lang);
    entry.title[parsed.lang] = data.title ?? parsed.slug;
    entry.summary[parsed.lang] = data.summary ?? '';
    entry.body[parsed.lang] = content;
    entry.minutes[parsed.lang] = readingMinutes(content);
    if (!entry.date && data.date) entry.date = data.date;
    if (Array.isArray(data.tags) && data.tags.length) {
      entry.tags = [...new Set([...entry.tags, ...data.tags])];
    }

    if (data.noindex != null) entry.noindex = data.noindex !== false;
    if (data.draft === true) entry.draft = true;

    bySlug.set(parsed.slug, entry);
  }

  for (const entry of bySlug.values()) {
    entry.langs.sort((a, b) => LANGS.indexOf(a) - LANGS.indexOf(b));
  }

  return [...bySlug.values()].sort((a, b) => {
    const da = new Date(a.date).getTime() || 0;
    const db = new Date(b.date).getTime() || 0;
    return db - da;
  });
}

function slugify(value = '') {
  return String(value)
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z0-9#]+;/gi, '')
    .replace(/[^a-z0-9\u0600-\u06ff\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function renderMarkdownWithToc(source = '') {
  const figures = [];
  const placeholder = (i) => `<!--RAW_FIGURE_BLOCK_${i}-->`;
  const protectedMd = source.replace(/<figure[\s\S]*?<\/figure>/gi, (match) => {
    figures.push(match);
    return placeholder(figures.length - 1);
  });

  const headings = [];
  const usedIds = new Map();
  const uniqueId = (raw) => {
    const base = slugify(raw) || 'section';
    const count = usedIds.get(base) ?? 0;
    usedIds.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  };

  let html = marked.parse(protectedMd);
  html = html.replace(/<h([23])>([\s\S]*?)<\/h\1>/g, (match, level, inner) => {
    const text = inner.replace(/<[^>]+>/g, '').trim();
    const id = uniqueId(text);
    headings.push({ level: Number(level), id, text });
    return `<h${level} id="${id}">${inner}</h${level}>`;
  });

  figures.forEach((fig, i) => {
    html = html.replace(placeholder(i), fig);
  });

  return { html, headings };
}

function renderToc(headings) {
  if (!headings || headings.length < 2) return '';

  const nodes = [];
  let current = null;

  for (const h of headings) {
    if (h.level === 2) {
      current = { ...h, children: [] };
      nodes.push(current);
    } else if (h.level === 3) {
      if (!current) {
        nodes.push({ ...h, children: [] });
      } else {
        current.children.push(h);
      }
    }
  }

  const items = nodes
    .map((node) => {
      const children =
        node.children.length > 0
          ? `<ul class="note__toc-sub">${node.children
              .map(
                (child) =>
                  `<li class="note__toc-item note__toc-item--sub"><a class="note__toc-link" href="#${escapeHtml(child.id)}" data-toc-link>${escapeHtml(child.text)}</a></li>`
              )
              .join('')}</ul>`
          : '';
      return `<li class="note__toc-item"><a class="note__toc-link" href="#${escapeHtml(node.id)}" data-toc-link>${escapeHtml(node.text)}</a>${children}</li>`;
    })
    .join('');

  return `<aside class="note__toc" aria-label="On this page">
            <p class="label note__toc-title">On this page</p>
            <nav aria-label="Table of contents">
              <ul class="note__toc-list">${items}</ul>
            </nav>
          </aside>`;
}

function renderPage(note, lang, template) {
  const available = note.langs;
  const title = note.title[lang] ?? note.slug;
  const summary = note.summary[lang] ?? '';
  const { html: body, headings } = renderMarkdownWithToc(note.body[lang] ?? '');
  const toc = renderToc(headings);
  const dir = lang === 'fa' ? 'rtl' : 'ltr';
  const dateValue = formatDate(note.date, lang);
  const dateIso = isoDate(note.date);
  const minutes = note.minutes[lang] ?? 1;
  const noindex = note.noindex === true;
  const robots = noindex
    ? '    <meta name="robots" content="noindex, nofollow" />'
    : '';

  const canonical = absolute(urlPath(note.slug, lang));
  const alts = LANGS.filter((l) => available.includes(l))
    .map((l) => `    <link rel="alternate" hreflang="${l}" href="${absolute(urlPath(note.slug, l))}" />`)
    .join('\n');

  const seo = SITE_URL
    ? [
        `    <link rel="canonical" href="${canonical}" />`,
        `    <meta property="og:url" content="${canonical}" />`,
        alts,
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  const replacements = {
    '%%LANG%%': lang,
    '%%DIR%%': dir,
    '%%TITLE%%': escapeHtml(title),
    '%%SUMMARY%%': escapeHtml(summary),
    '%%DATE_HUMAN%%': escapeHtml(dateValue),
    '%%DATE_ISO%%': dateIso,
    '%%MINUTES%%': String(minutes),
    '%%OG_LOCALE%%': OG_LOCALE[lang],
    '%%SEO%%': seo,
    '%%ROBOTS%%': robots,
    '%%BODY_CLASS%%': '',
    '%%SKIP_LABEL%%': 'Skip to content',
    '%%NAV_ARIA%%': 'Primary',
    '%%NAV_WORK%%': 'Work',
    '%%NAV_NOTES%%': 'Notes',
    '%%NAV_ABOUT%%': 'About',
    '%%NAV_CONTACT%%': 'Contact',
    '%%BACK_URL%%': '/#notes',
    '%%BACK_LABEL%%': 'Notes',
    '%%BACK_ARROW%%': '←',
    '%%PUBLISHED_LABEL%%': 'Published',
    '%%READ_LABEL%%': 'min read',
    '%%TOP_LABEL%%': 'Back to top ↑',
    '%%COLOPHON%%': 'Set in Source Code Pro',
    '%%TAGS%%': renderTags(note.tags),
    '%%MODE_BADGE%%': '',
    '%%SWITCHER%%': renderSwitcher(note.slug, lang, available),
    '%%SERIES_NAV%%': '',
    '%%SOURCE%%': '',
    '%%TOC%%': toc,
    '%%BODY%%': body,
  };

  let html = template;
  for (const [token, value] of Object.entries(replacements)) {
    html = html.replaceAll(token, value);
  }
  return html;
}

async function cleanOutput() {
  await rm(path.join(ROOT, 'notes'), { recursive: true, force: true });
  await rm(path.join(ROOT, 'fa'), { recursive: true, force: true });
}

export async function buildNotes({ clean = true } = {}) {
  await ensureMarked();
  if (clean) await cleanOutput();

  const template = existsSync(TEMPLATE)
    ? await readFile(TEMPLATE, 'utf8')
    : '<!doctype html><html><body>%%BODY%%</body></html>';

  const notes = await loadNotes();
  const buildDrafts = process.env.NOTES_DRAFTS === '1';
  const published = notes.filter((note) => !note.draft || buildDrafts);
  const inputs = [path.join(ROOT, 'index.html')];

  for (const note of published) {
    for (const lang of note.langs) {
      const out = outputPath(note.slug, lang);
      await mkdir(path.dirname(out), { recursive: true });
      await writeFile(out, renderPage(note, lang, template), 'utf8');
      inputs.push(out);
    }
  }

  if (existsSync(DDIA_TEMPLATE)) {
    const ddiaOut = path.join(ROOT, 'notes', 'ddia', 'index.html');
    await mkdir(path.dirname(ddiaOut), { recursive: true });
    await writeFile(ddiaOut, await readFile(DDIA_TEMPLATE, 'utf8'), 'utf8');
    inputs.push(ddiaOut);
  }

  return { notes: published, inputs, homeHtml: renderHomeEntries(notes, buildDrafts) };
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  const { notes } = await buildNotes();
  console.log(`[notes] generated ${notes.length} note(s) across ${notes.reduce((n, x) => n + x.langs.length, 0)} page(s).`);
}
