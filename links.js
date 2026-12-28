'use strict';
// Reads Markdown: which links are in it, on which line, and which anchors (#heading) it offers. No network, no files.

const HIDE = '\u0001'; // stands in for text that cannot hold a link; keeps every position the same
const hide = (s) => s.replace(/[^\n]/g, HIDE);

// Fenced code, comments, inline code and escaped brackets are not links.
function mask(md) {
  let fence = null;
  const lines = md.split('\n').map((line) => {
    const m = /^\s*(?:>\s*|[-*+]\s+|\d+[.)]\s+)*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) fence = null;
      return hide(line);
    }
    if (m && !(m[1][0] === '`' && m[2].includes('`'))) { fence = m[1]; return hide(line); }
    return line;
  });
  return lines.join('\n')
    .replace(/<!--[\s\S]*?(?:-->|$)/g, hide)
    .replace(/\\[\\`[\]()<>!]/g, hide)
    .replace(/(?<!`)(`+)(?!`)((?:(?!\n\s*\n)[\s\S])*?[^`])\1(?!`)/g, hide);
}

const entities = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

// Formatting away, words stay: what a reader sees.
const plain = (s) => entities(s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])/g, '$1')
  .replace(/<[^>]*>/g, '').replace(/\*\*|\*|`|~~/g, '').replace(/(^|[^\p{L}\p{N}_])_+([^_]+)_+(?![\p{L}\p{N}_])/gu, '$1$2').replace(/\\([^\w\s])/g, '$1')).replace(/\s+/g, ' ').trim();

function links(md) {
  md = md.replace(/\r\n?/g, '\n');
  let text = mask(md);
  const found = [];
  const add = (at, url, label, image = false) => found.push({ at, url: entities(url.trim().replace(/^<|>$/g, '')), text: plain(label), image });
  const blank = (from, to) => { text = text.slice(0, from) + hide(text.slice(from, to)) + text.slice(to); };

  // [text](address "title") and ![alt](address), also an image inside a link
  const dest = /\]\([ \t]*\n?[ \t]*(<[^<>\n]*>|(?:[^\s()<\u0001]|\((?:[^\s()]|\([^\s()]*\))*\))(?:[^\s()\u0001]|\((?:[^\s()]|\([^\s()]*\))*\))*|)(?:\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?\s*\)/g;
  const labels = [];
  for (const m of [...text.matchAll(dest)]) {
    let depth = 1, i = m.index - 1;
    for (; i >= 0; i--) { if (text[i] === ']') depth++; else if (text[i] === '[' && !--depth) break; }
    if (i < 0 || /\n\s*\n/.test(text.slice(i, m.index))) continue;
    add(i, m[1], md.slice(i + 1, m.index), text[i - 1] === '!');
    blank(m.index + 2, m.index + m[0].length - 1);
    labels.push([i, m.index]);
  }
  // [name]: address
  for (const m of [...text.matchAll(/^ {0,3}\[(?!\^)([^\]\n]+)\]:[ \t]*\n?[ \t]*(<[^>\n]*>|[^\s\u0001]+)/gm)]) { add(m.index, m[2], m[1]); blank(m.index, m.index + m[0].length); }
  // <a href>, <img src>, <source srcset>
  for (const m of [...text.matchAll(/<(?:a|img|source|video|audio|iframe)\b[^>]*>/gi)]) {
    for (const [, name, , a, b] of m[0].matchAll(/\s(href|src|srcset|poster)\s*=\s*("([^"]*)"|'([^']*)')/gi)) {
      const value = a ?? b;
      for (const url of name.toLowerCase() === 'srcset' ? value.split(/,\s+/).map((s) => s.trim().split(/\s+/)[0]) : [value]) {
        const inner = /^<a/i.test(m[0]) ? /^[\s\S]*?(?=<\/a>)/i.exec(md.slice(m.index + m[0].length, m.index + m[0].length + 500))?.[0] : /\salt\s*=\s*"([^"]*)"/i.exec(m[0])?.[1];
        add(m.index, url, inner || '', !/^<a/i.test(m[0]));
      }
    }
    blank(m.index, m.index + m[0].length);
  }
  for (const [from, to] of labels) blank(from, to); // an address as the text of a link is not a second link
  // Addresses typed as they are
  for (const m of text.matchAll(/(?<![\w/.@-])(?:https?:\/\/|www\.)[^\s<>"`|\u0001]+/gi)) {
    let url = m[0];
    for (let before = ''; before !== url;) {
      before = url;
      url = url.replace(/[.,;:!?'*_~\]]+$/, '');
      if (url.endsWith(')') && url.split(')').length > url.split('(').length) url = url.slice(0, -1);
    }
    add(m.index, /^www/i.test(url) ? `http://${url}` : url, '');
  }
  let line = 1, at = 0;
  return found.sort((a, b) => a.at - b.at).map((l) => { for (; at < l.at; at++) if (md[at] === '\n') line++; return { line, url: l.url, text: l.text, image: l.image }; });
}

// The way GitHub names headings: lower case, punctuation away, spaces become hyphens, a number for repeats.
const slug = (heading) => plain(heading.replace(/!\[[^\]]*\]\([^)]*\)/g, '')).toLowerCase().replace(/[^\p{L}\p{M}\p{Nd}\p{Pc}\- ]/gu, '').replace(/ /g, '-');

function anchors(md) {
  md = md.replace(/\r\n?/g, '\n');
  const text = mask(md), out = new Set(), raw = md.split('\n'), seen = text.split('\n');
  const add = (heading) => { const s = slug(heading); let k = s; for (let n = 1; out.has(k); n++) k = `${s}-${n}`; out.add(k); };
  seen.forEach((line, i) => {
    if (/^ {0,3}#{1,6}(\s|$)/.test(line)) add(raw[i].replace(/^\s*#+\s*/, '').replace(/\s+#+\s*$/, ''));
    else if (/^ {0,3}(=+|-{2,})\s*$/.test(line) && i && seen[i - 1].trim() && !/^\s*([#>|]|[-*+]\s|\d+[.)]\s)/.test(seen[i - 1])) add(raw[i - 1]);
    for (const [, h] of line.matchAll(/<h[1-6][^>]*>(.*?)<\/h[1-6]>/gi)) add(h);
    for (const [, a, b] of line.matchAll(/<[a-z][^>]*\s(?:id|name)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) out.add((a ?? b).toLowerCase());
  });
  return out;
}

module.exports = { links, anchors, slug };
