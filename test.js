// node --test    (only invented data)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
for (const f of ['kit-text', 'kit', 'example', 'text']) require(`./${f}.js`);
const read = (f) => fs.readFileSync(`${__dirname}/${f}`, 'utf8');

const { links, anchors, slug } = require('./links.js');
const { makeRepo, target, visit, check, count } = require('./check.js');
const urls = (md) => links(md).map((l) => l.url);

test('links: every way to write one, with the right line', () => {
  const md = ['[a](one.md) and ![b](two.png "title")', '[![badge](b.svg)](https://x.org/a_(b))', '', '[ref]: <three four.md>', '<a href="five.html?a=1&amp;b=2"><img src="six.png" alt="Six"></a>', 'See https://x.org/q?z=1. Or (www.y.org/p).', '<https://z.org>', '[https://same.org](https://same.org)'].join('\r\n');
  assert.deepEqual(links(md).map((l) => [l.line, l.url]), [[1, 'one.md'], [1, 'two.png'], [2, 'https://x.org/a_(b)'], [2, 'b.svg'], [4, 'three four.md'], [5, 'five.html?a=1&b=2'], [5, 'six.png'], [6, 'https://x.org/q?z=1'], [6, 'http://www.y.org/p'], [7, 'https://z.org'], [8, 'https://same.org']]);
  assert.equal(links('[**Bold** `code`](x)')[0].text, 'Bold code');
});

test('links: code, comments, footnotes and escaped brackets are not links', () => {
  assert.deepEqual(urls('```\n[a](b)\n```\n`[c](d)` <!-- [e](f) -->\n\\[g](h)\n[^1]: note\n~~~~md\n```\nhttps://no.org\n~~~~\n[yes](y)'), ['y']);
});

test('headings become the names GitHub gives them', () => {
  assert.equal(slug('Wat is er nieuw? **v1.2** & `code_x`'), 'wat-is-er-nieuw-v12--code_x');
  assert.equal(slug('De kalibratielijn en R²'), 'de-kalibratielijn-en-r');
  assert.deepEqual([...anchors('# Één\n## Doel\n## Doel\n```\n# niet\n```\nOnder\n---\n<a id="Eigen"></a>\n- lijst\n---')], ['één', 'doel', 'doel-1', 'onder', 'eigen']);
});

const repo = (name, files) => makeRepo({ owner: 'me', name, branch: 'main', files: Object.keys(files), read: async (f) => files[f] });

test('files and headings are looked up in the repositories themselves', async () => {
  const a = repo('a', { 'README.md': '[1](docs/x.md#Top) [2](docs/X.md) [3](gone.md) [4](#nope) [5](docs) [6](/docs/x.md) [7](docs/x.md#no) [8](https://github.com/me/b/blob/main/README.md#hi) [9](https://github.com/me/b#bye) [10]() [11](mailto:a@b.nl) [12](docs/my%20file.txt) [13](http://localhost:80/)', 'docs/x.md': '# Top', 'docs/my file.txt': '', 'node_modules/p/README.md': '[x](y)' });
  const b = repo('b', { 'readme.md': '# Hi', 'README.md': '# Hi' }), empty = repo('c', {});
  const r = await check([a, b, empty], { web: async () => assert.fail('no web needed') });
  assert.equal(r.repos[0].map, 'odddoododdsos');
  assert.deepEqual(r.repos[0].found.map((f) => f.why), ['case', 'file', 'heading', 'heading', 'heading', 'empty']);
  assert.equal(r.repos[0].found[0].to, 'docs/x.md');
  assert.equal(r.repos[0].readmes, 1);
  assert.equal(count(r, 'dead'), 6);
});

test('releases and other pages of a repository are asked from GitHub', () => {
  const a = repo('a', { 'README.md': '' });
  assert.deepEqual(target('../../releases/latest', a, 'README.md', [a]), { web: 'https://github.com/me/a/releases/latest' });
  assert.deepEqual(target('https://x.org/p#part', a, 'README.md', [a]), { web: 'https://x.org/p' });
});

test('answers from the web', async () => {
  const site = { '/ok': [200], '/gone': [404], '/no': [403], '/old': [301, '/new'], '/new': [200], '/temp': [302, '/new'], '/slash': [301, '/slash/'], '/slash/': [200], '/front': [302, '/'], '/': [200], '/loop': [302, '/loop'], '/oldgone': [301, '/gone'], '/sick': [503] };
  let calls = 0;
  const fake = async (u) => {
    calls++;
    const { hostname, pathname } = new URL(u);
    if (hostname === 'nobody.org') throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
    if (hostname === 'reset.org') throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
    if (hostname === 'doi.org') return new Response(null, pathname === '/10.1/known' ? { status: 302, headers: { location: 'https://x.org/no' } } : { status: 404 });
    const [status, location] = site[pathname];
    return new Response(null, { status, headers: location ? { location } : {} });
  };
  const ask = async (u) => { const r = await visit(u, fake, async () => {}); return [r.state, r.why || r.to].filter(Boolean).join(' '); };
  for (const [u, want] of [['ok', 'ok'], ['gone', 'dead gone'], ['no', 'unsure refused'], ['old', 'moved https://x.org/new'], ['temp', 'ok'], ['slash', 'ok'], ['front', 'unsure home'], ['loop', 'dead loop'], ['oldgone', 'dead gone']]) assert.equal(await ask(`https://x.org/${u}`), want, u);
  assert.equal(await ask('https://nobody.org/'), 'dead host');
  assert.equal(await ask('https://reset.org/'), 'unsure connection');
  assert.equal(await ask('https://doi.org/10.1/known'), 'ok');
  assert.equal(await ask('https://doi.org/10.1/typo'), 'dead gone');
  assert.equal(await ask('https://github.com/gone'), 'dead github');
  calls = 0;
  assert.equal(await ask('https://x.org/sick'), 'unsure server');
  assert.equal(calls, 3); // a fault may pass, so it asks again
});

test('an address is asked once, and a dead link keeps its first date', async () => {
  const a = repo('a', { 'README.md': '[1](https://x.org/a#b) [2](https://x.org/a#c)' });
  let n = 0;
  const web = async () => { n++; return { state: 'dead', why: 'gone', code: 404 }; };
  const first = await check([a], { web, now: new Date('2026-01-05T00:00:00Z') });
  const second = await check([a], { web, now: new Date('2026-02-02T00:00:00Z'), previous: first });
  assert.equal(n, 2);
  assert.deepEqual(second.repos[0].found.map((f) => f.since), ['2026-01-05', '2026-01-05']);
});

test('the page has a text for every reason, and the example is complete', () => {
  for (const w of ['host', 'invalid', 'certificate', 'file', 'case', 'heading', 'empty', 'loop', 'home', 'github', 'gone', 'busy', 'server', 'refused', 'slow', 'connection']) assert.ok(TEXT.en[`w_${w}`], w);
  for (const r of Example.repos) assert.equal([...r.map].filter((c) => 'dmu'.includes(c)).length, r.found.length, r.repo);
});

// ---------- the same in every tool: keep these ----------

test('tables: separators, quotes and numbers', () => {
  assert.deepEqual(Kit.parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi"""\r\n\r\n'), [['a', 'b'], ['x;1', 'say "hi"']]);
  assert.deepEqual(Kit.parseCsv('a,b\n1,\n'), [['a', 'b'], ['1', '']]);
  assert.deepEqual(['12,4', '1.234,5', '1,234.5', '1.234.567', '-0.5', '1e-3', 'A1', '', '1,2,3'].map(Kit.number), [12.4, 1234.5, 1234.5, 1234567, -0.5, 0.001, null, null, null]);
  assert.equal(Kit.toCsv([['a;b', 1.5, '=1+1', '-3', null]], 'nl'), `\uFEFF"a;b";1,5;'=1+1;-3;\r\n`);
  assert.ok(Kit.isNewer('1.10.0', '1.9.3') && !Kit.isNewer('1.0.0', '1.0.0') && !Kit.isNewer('0.9.9', '1.0.0'));
});

test('Dutch and English have the same texts, and every text that is used exists', () => {
  const gaps = (s) => [...JSON.stringify(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const T of [TEXT, KIT_TEXT]) {
    assert.deepEqual(Object.keys(T.nl).sort(), Object.keys(T.en).sort());
    for (const k of Object.keys(T.nl)) {
      assert.deepEqual(gaps(T.nl[k]), gaps(T.en[k]), k);
      assert.equal(Array.isArray(T.nl[k]) && T.nl[k].length, Array.isArray(T.en[k]) && T.en[k].length, k);
    }
  }
  const source = read('index.html') + read('app.js') + read('kit.js');
  for (const [, k] of source.matchAll(/(?:data-t="|\bt\(')(\w+)["']/g)) if (!k.endsWith('_')) assert.ok(k in TEXT.nl || k in KIT_TEXT.nl, k);
});

test('every element that the code asks for is on the page', () => {
  const html = read('index.html');
  for (const [, id] of (read('app.js') + read('kit.js')).matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
});

test('the build is one file that loads nothing from elsewhere', () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  const html = read(`dist/${TOOL.file}`);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href="(?!data:)|@import/);
});
