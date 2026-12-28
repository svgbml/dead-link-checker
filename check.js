#!/usr/bin/env node
'use strict';
// Checks every link in every README.
//   node check.js --owner svgbml          all public repositories of that GitHub account
//   node check.js ../rain-window ../x     README files in folders on this computer, also of private repositories
// Options: --out results.json (for the page), --previous old.json (keeps the date a link was first found dead), --no-web (only files and headings)
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { links, anchors } = require('./links.js');

const README = /(^|\/)readme([.-][\w-]+)?(\.(md|markdown))?$/i;
const SKIP_DIR = /(^|\/)(node_modules|vendor|third_party|\.git|dist|build)\//;
const MARKDOWN = /\.(md|markdown)$/i;

// ---------- where the README files come from ----------

function makeRepo({ owner, name, branch, files, read }) {
  const paths = new Map([['', '']]);
  for (const f of files) for (let p = f; p && p !== '.'; p = path.posix.dirname(p)) paths.set(p, p);
  const lower = new Map([...paths.keys()].map((p) => [p.toLowerCase(), p]));
  const cache = new Map();
  return { owner, name, branch, paths, lower, readmes: files.filter((f) => README.test(f) && !SKIP_DIR.test(f)).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b)),
    read: (f) => { if (!cache.has(f)) cache.set(f, read(f)); return cache.get(f); } };
}

async function fromGitHub(owner, fetcher = fetch) {
  const get = async (url, headers = {}) => {
    for (let n = 0; ; n++) {
      const r = await fetcher(url, { headers, signal: AbortSignal.timeout(30000) });
      if (r.ok) return r;
      if (r.status === 409) return null; // a repository without any files
      if (n === 2 || r.status < 500) throw new Error(`${url}: ${r.status}`);
      await sleep(2000 * (n + 1));
    }
  };
  const api = async (p) => (await get(`https://api.github.com/${p}`, { accept: 'application/vnd.github+json', ...(process.env.GH_TOKEN && { authorization: `Bearer ${process.env.GH_TOKEN}` }) }))?.json() ?? null;
  const list = [];
  for (let page = 1; ; page++) {
    const part = await api(`users/${owner}/repos?per_page=100&page=${page}`);
    list.push(...part);
    if (part.length < 100) break;
  }
  return pool(list.filter((r) => r.private === false && !r.fork), 6, async (r) => { // never a private name in a public file
    const tree = await api(`repos/${owner}/${r.name}/git/trees/${encodeURIComponent(r.default_branch)}?recursive=1`);
    if (tree?.truncated) throw new Error(`${r.name}: too many files for one list`);
    return makeRepo({ owner, name: r.name, branch: r.default_branch, files: (tree?.tree || []).filter((f) => f.type !== 'tree').map((f) => f.path),
      read: async (f) => (await get(`https://raw.githubusercontent.com/${owner}/${r.name}/${encodeURIComponent(r.default_branch)}/${f.split('/').map(encodeURIComponent).join('/')}`)).text() });
  });
}

function fromFolder(dir) {
  const git = (...a) => { try { return execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }); } catch { return ''; } };
  if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`${dir} is not a folder`);
  const [, owner, name] = /github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?\s*$/.exec(git('remote', 'get-url', 'origin')) || [];
  const listed = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter((f) => f && fs.existsSync(path.join(dir, f)));
  const files = listed.length ? listed : fs.readdirSync(dir, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => !SKIP_DIR.test(`${f}/`) && fs.statSync(path.join(dir, f)).isFile());
  return makeRepo({ owner: owner || 'local', name: name || path.basename(path.resolve(dir)),
    branch: git('symbolic-ref', '--short', 'refs/remotes/origin/HEAD').trim().replace(/^origin\//, '') || 'main', files, read: async (f) => fs.readFileSync(path.join(dir, f), 'utf8') });
}

// ---------- what kind of link it is ----------

const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

// Gives { skip }, { repo, path, anchor } for a file in a known repository, or { web } for everything else.
function target(url, repo, file, repos) {
  if (!url) return { empty: true };
  if (/^(?!https?:)[a-z][a-z\d+.-]*:/i.test(url)) return { skip: true }; // mailto:, tel:, data:
  const home = `https://github.com/${repo.owner}/${repo.name}/blob/${repo.branch}/`;
  let u;
  try { u = url.startsWith('//') ? new URL(`https:${url}`) : url.startsWith('/') ? new URL(home + url.slice(1)) : new URL(url, home + file.split('/').map(encodeURIComponent).join('/')); } catch { return { invalid: true }; }
  if (/^(localhost|127\.|0\.0\.0\.0|\[::1\]|192\.168\.|10\.)|(^|\.)example\.(com|org|net)$|\.(test|local|example|invalid)$/.test(u.hostname) || /[{}]|%7B|%7D/i.test(url)) return { skip: true };
  const m = /^\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/(blob|raw|tree)\/(.+)|\/)?$/.exec(u.pathname);
  const known = u.hostname === 'github.com' && m && repos.find((r) => r.owner.toLowerCase() === m[1].toLowerCase() && r.name.toLowerCase() === m[2].toLowerCase());
  if (known) {
    const anchor = decode(u.hash.slice(1));
    if (!m[4]) return m[3] || !anchor || !known.readmes[0] ? { web: u.href } : { repo: known, path: known.readmes[0], anchor };
    const rest = decode(m[4]);
    if (rest === known.branch || rest.startsWith(`${known.branch}/`)) return { repo: known, path: rest.slice(known.branch.length + 1).replace(/\/+$/, ''), anchor };
  }
  u.hash = '';
  return { web: u.href };
}

async function checkFile({ repo, path: p, anchor }) {
  if (!repo.paths.has(p)) {
    const near = repo.lower.get(p.toLowerCase());
    return near ? { state: 'dead', why: 'case', to: near } : { state: 'dead', why: 'file' };
  }
  if (anchor && MARKDOWN.test(p) && !/^L\d+/.test(anchor)) {
    const known = anchors(await repo.read(p));
    if (!known.has(anchor.toLowerCase().replace(/^user-content-/, ''))) return { state: 'dead', why: 'heading' };
  }
  return { state: 'ok' };
}

// ---------- the web ----------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function pool(items, size, work) {
  const out = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await work(items[i], i); } }));
  return out;
}

const GONE = new Set([404, 410]);
// Nobody answers at this name, or the certificate is wrong. Other errors may pass.
const BROKEN = { ENOTFOUND: 'host', ERR_INVALID_URL: 'invalid', CERT_HAS_EXPIRED: 'certificate', ERR_TLS_CERT_ALTNAME_INVALID: 'certificate' };
const same = (a, b) => { const f = (s) => decode(s).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''); return f(a) === f(b); };

async function visitOnce(url, fetcher) {
  let at = url, moved = url, permanent = true;
  for (let hop = 0; hop < 12; hop++) {
    const r = await fetcher(at, { redirect: 'manual', signal: AbortSignal.timeout(25000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; readme-link-checker/1.0)', accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'accept-language': 'en,nl;q=0.8' } });
    r.body?.cancel().catch(() => {});
    const next = r.status >= 300 && r.status < 400 && r.headers.get('location');
    if (next) {
      // doi.org knows whether a DOI exists; publishers often refuse programs.
      if (/^https?:\/\/(dx\.)?doi\.org\//.test(at)) return { state: 'ok' };
      at = new URL(next, at).href;
      if (permanent && (r.status === 301 || r.status === 308)) moved = at; else permanent = false;
      continue;
    }
    if (GONE.has(r.status)) return { state: 'dead', why: new URL(at).hostname === 'github.com' ? 'github' : 'gone', code: r.status };
    if (!r.ok) return { state: 'unsure', why: r.status === 429 ? 'busy' : r.status >= 500 ? 'server' : 'refused', code: r.status, wait: r.status === 429 || r.status >= 500 ? Number(r.headers.get('retry-after')) || 3 : 0 };
    const from = new URL(url), to = new URL(at);
    if (to.pathname.length < 2 && !to.search && from.pathname.length > 1) return { state: 'unsure', why: 'home', to: at };
    return same(url, moved) ? { state: 'ok' } : { state: 'moved', to: moved };
  }
  return { state: 'dead', why: 'loop' };
}

async function visit(url, fetcher = fetch, pause = sleep) {
  let last;
  for (let n = 0; n < 3; n++) {
    if (n) await pause(Math.min(last.wait || 3, 60) * 1000 * n);
    try { last = await visitOnce(url, fetcher); } catch (e) {
      const code = e.cause?.code || e.code || e.name;
      last = BROKEN[code] ? { state: 'dead', why: BROKEN[code] } : { state: 'unsure', why: /Timeout|TIMEDOUT/i.test(code) ? 'slow' : 'connection', wait: 3 };
    }
    if (last.why !== 'host' && !last.wait) break;
  }
  delete last.wait;
  return last;
}

// Every address once, at most two at a time per website.
async function visitAll(urls, work) {
  const hosts = new Map(), out = new Map();
  for (const u of urls) { const h = new URL(u).hostname; hosts.set(h, [...(hosts.get(h) || []), u]); }
  await pool([...hosts.values()], 12, (list) => pool(list, 2, async (u) => out.set(u, await work(u))));
  return out;
}

// ---------- together ----------

async function check(repos, { previous = null, web = visit, now = new Date() } = {}) {
  const jobs = [];
  for (const repo of repos) for (const file of repo.readmes) for (const link of links(await repo.read(file))) jobs.push({ repo, file, link, goal: target(link.url, repo, file, repos) });
  const seen = web && await visitAll([...new Set(jobs.map((j) => j.goal.web).filter(Boolean))], web);
  const old = new Map((previous?.repos || []).flatMap((r) => r.found.map((f) => [`${r.repo} ${f.file} ${f.url} ${f.state}`, f.since])));
  const out = repos.map((r) => ({ repo: r.name, owner: r.owner, branch: r.branch, readmes: r.readmes.length, map: '', found: [] }));
  for (const { repo, file, link, goal } of jobs) {
    const res = goal.skip || (goal.web && !web) ? { state: 'skipped' } : goal.empty ? { state: 'dead', why: 'empty' } : goal.invalid ? { state: 'dead', why: 'invalid' } : goal.web ? seen.get(goal.web) : await checkFile(goal);
    const row = out[repos.indexOf(repo)];
    row.map += res.state[0]; // one letter per link, in reading order: ok, dead, moved, unsure, skipped
    if (res.state === 'ok' || res.state === 'skipped') continue;
    row.found.push({ file, line: link.line, text: link.text.slice(0, 120), url: link.url, ...res, since: old.get(`${repo.name} ${file} ${link.url} ${res.state}`) || now.toISOString().slice(0, 10) });
  }
  return { format: 1, at: now.toISOString(), repos: out.sort((a, b) => a.repo.localeCompare(b.repo)) };
}
const count = (result, state) => result.repos.reduce((n, r) => n + r.map.split(state[0]).length - 1, 0);

module.exports = { makeRepo, fromFolder, fromGitHub, target, visit, check, count };

if (require.main === module) (async () => {
  const { parseArgs } = require('node:util');
  const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { owner: { type: 'string' }, out: { type: 'string' }, previous: { type: 'string' }, 'no-web': { type: 'boolean' } } });
  if (!o.owner === !positionals.length) throw new Error('Usage: node check.js --owner <GitHub account>   or   node check.js <folder> [folder...]\nOptions: --out results.json  --previous old.json  --no-web');
  let previous = null;
  if (o.previous) try { previous = JSON.parse(fs.readFileSync(o.previous, 'utf8')); } catch { console.error('No earlier results; every date starts today.'); }
  const repos = o.owner ? await fromGitHub(o.owner) : positionals.map(fromFolder);
  const result = await check(repos, { previous, ...(o['no-web'] && { web: null }) });
  if (o.out) fs.writeFileSync(o.out, JSON.stringify(result));
  for (const r of result.repos) for (const f of r.found) console.log(`${f.state.padEnd(6)} ${r.repo}/${f.file}:${f.line}  ${f.url}  (${[f.why, f.code].filter(Boolean).join(' ')}${f.to ? ` -> ${f.to}` : ''})`);
  console.log(`${result.repos.length} repositories, ${result.repos.reduce((n, r) => n + r.readmes, 0)} README files, ${result.repos.reduce((n, r) => n + r.map.length, 0)} links: ${['ok', 'dead', 'moved', 'unsure', 'skipped'].map((s) => `${count(result, s)} ${s}`).join(', ')}`);
  if (!o.out && count(result, 'dead')) process.exitCode = 1;
})().catch((e) => { console.error(e.message); process.exitCode = 2; });
