'use strict';
// The screen. check.js makes the results; this page only shows them.
const STATES = ['dead', 'moved', 'unsure'];
let result = null, message = ['loading'], shown = new Set(recall('shown', ['dead', 'moved']));

const valid = (r) => r?.format === 1 && Array.isArray(r.repos) && !Number.isNaN(Date.parse(r.at)) && r.repos.every((x) => typeof x.map === 'string' && Array.isArray(x.found));
const many = (key, n) => t(`${key}_${n === 1 ? 1 : 'n'}`, { n: num(n) });
const date = (d) => new Date(d).toLocaleDateString(lang === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const tally = (map, state) => map.split(state[0]).length - 1;
const reason = (f) => t(`w_${f.state === 'moved' ? 'moved' : f.why}`);
const github = (r, rest = '') => `https://github.com/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.repo)}${rest}`;
const outside = (href, text) => el('a', { href, target: '_blank', rel: 'noreferrer' }, text);

function visible() {
  const q = $('query').value.trim().toLowerCase();
  return result.repos.map((r) => {
    const name = r.repo.toLowerCase().includes(q);
    return { ...r, list: r.found.filter((f) => shown.has(f.state) && (name || `${f.url} ${f.to || ''} ${f.text}`.toLowerCase().includes(q))), name };
  }).filter((r) => r.name || r.list.length).sort((a, b) => tally(b.map, 'dead') - tally(a.map, 'dead') || b.list.length - a.list.length || b.map.length - a.map.length || a.repo.localeCompare(b.repo));
}

function finding(r, f) {
  const address = /^https?:/i.test(f.url) ? outside(f.url, f.url) : f.url;
  const row = el('li', { className: f.state },
    el('div', { className: 'why' }, reason(f), ...(f.code ? [` (${t('code', { n: f.code })})`] : []), ...(f.why === 'case' ? [` ${f.to}`] : [])),
    el('div', { className: 'url' }, address));
  if (f.state === 'moved') row.append(el('div', { className: 'url to' }, outside(f.to, f.to)));
  row.append(el('div', { className: 'meta' }, [f.text || t(f.image ? 'image' : 'noText'), t('line', { file: f.file, n: f.line }), t('since', { date: date(f.since) })].join(' · '), el('br'),
    outside(github(r, `/blob/${encodeURIComponent(r.branch)}/${f.file.split('/').map(encodeURIComponent).join('/')}?plain=1#L${f.line}`), t('goto'))));
  return row;
}

function render() { // called at the start and after a change of language
  $('start').hidden = !!result;
  $('work').hidden = !result;
  $('status').textContent = message ? t(...message) : '';
  $('workflow').href = `https://github.com/svgbml/${TOOL.id}/actions/workflows/check.yml`;
  $('filters').ariaLabel = t('filters');
  if (!result) return;
  const total = (s) => result.repos.reduce((n, r) => n + tally(r.map, s), 0), dead = total('dead');
  $('verdict').textContent = t(`v_dead_${dead === 0 ? 0 : dead === 1 ? 1 : 'n'}`, { n: num(dead), repos: many('repo', result.repos.filter((r) => tally(r.map, 'dead')).length) });
  $('when').textContent = [t('when', { date: date(result.at), links: num(result.repos.reduce((n, r) => n + r.map.length, 0)), readmes: num(result.repos.reduce((n, r) => n + r.readmes, 0)), repos: many('repo', result.repos.length) }),
    ...(Date.now() - Date.parse(result.at) > 14 * 864e5 ? [t('old')] : [])].join(' ');
  $('filters').replaceChildren(...STATES.map((s) => {
    const b = el('button', { type: 'button' }, el('i', { className: mark(s[0]) }), el('span', {}, t(s)), el('b', {}, num(total(s))));
    b.setAttribute('aria-pressed', shown.has(s));
    b.onclick = () => { if (!shown.delete(s)) shown.add(s); remember('shown', [...shown]); render(); $('filters').children[STATES.indexOf(s)].focus(); };
    return b;
  }));
  const list = visible();
  $('none').hidden = list.length > 0;
  $('repos').replaceChildren(...list.map((r) => {
    const strip = el('div', { className: r.map ? 'strip' : 'dim' }, ...(r.map ? [...r.map].map((c) => el('i', { className: mark(c) })) : [t(r.readmes ? 'noLinks' : 'noReadme')]));
    if (r.map) { strip.setAttribute('role', 'img'); strip.ariaLabel = t('strip', Object.fromEntries(['ok', ...STATES].map((s) => [s, tally(r.map, s)]))); }
    return el('li', {}, el('h3', {}, outside(github(r), r.repo)), strip, ...(r.list.length ? [el('ul', { className: 'found' }, ...r.list.map((f) => finding(r, f)))] : []));
  }));
}
const mark = (c) => `m ${{ d: 'd', m: 'm2', u: 'u', s: 's' }[c] || ''}`;

function show(data, note) {
  if (valid(data)) { result = data; message = note; } else message = ['bad', { name: note?.[1]?.name || 'results.json' }];
  render();
}
async function load() {
  message = ['loading'];
  render();
  try {
    const r = await fetch(`${TOOL.connect[0]}results.json`, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(r.status);
    const data = await r.json();
    if (!result) show(data, null); // a file opened in the meantime stays
  } catch { if (!result) { message = ['failed']; render(); } }
}
$('retry').onclick = load;
$('example').onclick = () => show(Example, ['isExample']);
$('query').oninput = () => render();
$('save').onclick = () => download(t('outFile'), Kit.toCsv([['c_repo', 'c_file', 'c_line', 'c_state', 'c_why', 'c_text', 'c_url', 'c_to', 'c_since'].map((k) => t(k)),
  ...visible().flatMap((r) => r.list.map((f) => [r.repo, f.file, f.line, t(f.state), reason(f), f.text, f.url, f.to || '', f.since]))], lang));
onFiles(async ([file]) => { let data = null; try { data = JSON.parse(await readText(file)); } catch { /* show() says so */ } show(data, ['opened', { name: file.name }]); });
start();
load();
