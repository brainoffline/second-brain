// Turns the light formatting used on inspiration pages into safe HTML.
//
//   # Heading   ## Smaller   ### Smaller still
//   - bullet    1. numbered   > quote   ---  (a line)
//   **bold**    *italic*      a blank line starts a new paragraph

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function inline(text) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*(?!\s)(.+?)(?<!\s)\*(?!\*)/g, '$1<em>$2</em>');
}

export function renderPage(source) {
  const out = [];
  let list = null; // 'ul' | 'ol'
  let para = [];
  let quote = [];

  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  const flushQuote = () => {
    if (quote.length) out.push(`<blockquote>${quote.map(inline).join('<br>')}</blockquote>`);
    quote = [];
  };
  const flushAll = () => { flushPara(); flushList(); flushQuote(); };

  for (const raw of String(source ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    let m;
    if (!line) { flushAll(); continue; }
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) {
      flushAll();
      const level = m[1].length + 1; // # -> h2, the page title is the h1
      out.push(`<h${level}>${inline(m[2])}</h${level}>`);
    } else if (/^(-{3,}|\*{3,})$/.test(line)) {
      flushAll();
      out.push('<hr>');
    } else if ((m = line.match(/^[-*]\s+(.*)$/)) || (m = line.match(/^\d+[.)]\s+(.*)$/))) {
      const kind = /^\d/.test(line) ? 'ol' : 'ul';
      flushPara(); flushQuote();
      if (list !== kind) {
        flushList();
        const start = kind === 'ol' ? parseInt(line, 10) : 1;
        out.push(start > 1 ? `<ol start="${start}">` : `<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inline(m[1])}</li>`);
    } else if ((m = line.match(/^>\s?(.*)$/))) {
      flushPara(); flushList();
      quote.push(m[1]);
    } else {
      flushList(); flushQuote();
      para.push(line);
    }
  }
  flushAll();
  return out.join('');
}

// First line of real text, for the list of pages.
export function pageSnippet(source, max = 110) {
  const line = String(source ?? '').split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^(-{3,}|\*{3,})$/.test(l))
    .map((l) => l.replace(/^(#{1,3}|[-*]|\d+[.)]|>)\s*/, '').replace(/\*+/g, ''))
    .find(Boolean) ?? '';
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}
