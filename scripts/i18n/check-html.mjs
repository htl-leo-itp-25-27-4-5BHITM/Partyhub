// Hard-coded-text check for the app's HTML pages (translation-quality spec, design D3/D11).
// Usage: node scripts/i18n/check-html.mjs [--strict] [files…]
//
// Findings:
// - a text node with letters whose element has no data-i18n binding;
// - a text attribute (aria-label, aria-description, title, alt, placeholder, meta description
//   content) with letters and no matching data-i18n-attr binding;
// - a data-i18n binding on an element with child elements (setting textContent would remove them);
// - a bound key that does not exist in the English catalogs the page loads (common + data-i18n-ns);
// - an inline <script> with a sentence-like string literal (inline scripts are not linted by
//   ESLint, so they get this simpler check);
// - a key passed as a literal to t() in app JavaScript that no English catalog contains (keys
//   whose first segment is no catalog area belong to local prefixing helpers and are skipped).
// <script>, <style>, <noscript> and SVG internals are exempt; so are brand names in ALLOWED_TEXT
// and elements marked translate="no" (data placeholders, language endonyms, demo credentials).
// Without --strict the script only reports; with it (as in `npm run lint:i18n` and CI), any
// finding exits non-zero.
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'parse5';
import { WEB, ROOT, listFiles } from './lib.mjs';

const TEXT_ATTRIBUTES = ['aria-label', 'aria-description', 'title', 'alt', 'placeholder', 'data-label', 'data-empty-label'];
const META_TEXT = new Set(['description', 'og:title', 'og:description', 'twitter:title', 'twitter:description']);
const SKIPPED = new Set(['script', 'style', 'noscript', 'svg', 'template']);
const ALLOWED_TEXT = new Set(['PartyHub', '© OpenStreetMap']);
const EN = path.join(WEB, 'i18n/locales/en');
const PLURAL = /_(zero|one|two|few|many|other)$/;

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const only = args.filter((a) => !a.startsWith('--')).map((f) => path.resolve(f));

function flatten(object, prefix = '', out = new Set()) {
  for (const [key, value] of Object.entries(object)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object') flatten(value, full, out);
    else out.add(full.replace(PLURAL, ''));
  }
  return out;
}

function loadCatalogs() {
  const catalogs = new Map();
  for (const file of fs.existsSync(EN) ? fs.readdirSync(EN) : []) {
    if (!file.endsWith('.json')) continue;
    catalogs.set(file.slice(0, -5), flatten(JSON.parse(fs.readFileSync(path.join(EN, file), 'utf8'))));
  }
  return catalogs;
}

const hasLetters = (value) => /\p{L}/u.test(value) && !ALLOWED_TEXT.has(value.trim());
const attr = (node, name) => node.attrs?.find((a) => a.name === name)?.value;

function bindings(node) {
  const map = new Map();
  for (const pair of (attr(node, 'data-i18n-attr') || '').split(';')) {
    const separator = pair.indexOf(':');
    if (separator > 0) map.set(pair.slice(0, separator).trim().toLowerCase(), pair.slice(separator + 1).trim());
  }
  return map;
}

export function checkHtml(source, file, catalogs) {
  const findings = [];
  const document = parse(source, { sourceCodeLocationInfo: true });
  const html = document.childNodes.find((n) => n.nodeName === 'html');
  const namespaces = ['common', ...(attr(html || {}, 'data-i18n-ns') || '').split(/[\s,]+/).filter(Boolean)];
  const known = (key) => namespaces.some((ns) => catalogs.get(ns)?.has(key));
  const report = (node, message) => findings.push({ file, line: node.sourceCodeLocation?.startLine ?? 0, message });

  function visit(node) {
    if (node.nodeName === 'script' && !attr(node, 'src')) {
      const code = node.childNodes?.map((c) => c.value || '').join('') || '';
      for (const match of code.matchAll(/(['"`])([A-Z][a-z]*\s+[A-Za-z][^'"`\n]*)\1/g)) {
        if (/console\.\w+\(\s*$/.test(code.slice(0, match.index))) continue; // log text
        report(node, `literal text in inline script "${match[2].slice(0, 60)}"`);
      }
    }
    if (SKIPPED.has(node.nodeName) || attr(node, 'translate') === 'no') return;
    if (node.nodeName === '#text') {
      const parent = node.parentNode;
      if (hasLetters(node.value) && !attr(parent, 'data-i18n')) {
        report(node, `literal text "${node.value.trim().slice(0, 60)}"`);
      }
      return;
    }
    if (node.attrs) {
      const bound = bindings(node);
      const key = attr(node, 'data-i18n');
      if (key) {
        if (!known(key)) report(node, `unknown key "${key}" (namespaces ${namespaces.join(', ')})`);
        if (node.childNodes?.some((c) => c.nodeName !== '#text' && c.nodeName !== '#comment')) {
          report(node, `data-i18n="${key}" on an element with child elements`);
        }
      }
      for (const [name, attrKey] of bound) {
        if (!known(attrKey)) report(node, `unknown key "${attrKey}" for ${name}`);
      }
      const textAttrs = [...TEXT_ATTRIBUTES];
      if (node.nodeName === 'meta' && META_TEXT.has(attr(node, 'name') || attr(node, 'property'))) textAttrs.push('content');
      for (const name of textAttrs) {
        const value = attr(node, name);
        if (value && hasLetters(value) && !bound.has(name)) report(node, `literal ${name}="${value.slice(0, 60)}"`);
      }
    }
    for (const child of node.childNodes || []) visit(child);
    if (node.content) visit(node.content);
  }

  visit(document);
  return findings;
}

/** Literal keys passed to t() / partyhubI18n.t() in app JavaScript must exist in English. */
export function checkScriptKeys(source, file, catalogs) {
  const findings = [];
  const all = (key) => [...catalogs.values()].some((keys) => keys.has(key));
  // Keys whose first segment is no catalog area belong to local helpers that add a prefix.
  const areas = new Set([...catalogs.values()].flatMap((keys) => [...keys].map((k) => k.split('.')[0])));
  const pattern = /(?:^|[^\w.])(?:partyhubI18n\.)?t\(\s*(["'])([A-Za-z][\w.-]*)\1/g;
  for (const match of source.matchAll(pattern)) {
    if (all(match[2]) || !areas.has(match[2].split('.')[0])) continue;
    const line = source.slice(0, match.index).split('\n').length;
    findings.push({ file, line, message: `unknown key "${match[2]}" in t()` });
  }
  return findings;
}

function main() {
  const catalogs = loadCatalogs();
  const files = (only.length ? only : listFiles(WEB))
    .filter((f) => !f.includes(`${path.sep}vendor${path.sep}`) && !f.endsWith('.generated.js'));
  const findings = [];
  for (const file of files) {
    const rel = path.relative(ROOT, file);
    if (file.endsWith('.html')) findings.push(...checkHtml(fs.readFileSync(file, 'utf8'), rel, catalogs));
    else if (file.endsWith('.js') && !file.includes(`${path.sep}i18n${path.sep}`)) {
      findings.push(...checkScriptKeys(fs.readFileSync(file, 'utf8'), rel, catalogs));
    }
  }
  for (const f of findings) console.log(`${f.file}:${f.line}  ${f.message}`);
  const pages = new Set(findings.map((f) => f.file)).size;
  console.log(findings.length ? `\n${findings.length} finding(s) in ${pages} file(s)` : 'check-html: no findings');
  if (strict && findings.length) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
