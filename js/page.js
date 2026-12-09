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

// A routine page: each "## Heading" becomes a big, silly, animated stage
// (morning, work, finishing), its bullets big wobbling picture tiles.
const SCENES = [
  { test: /morning|wake|breakfast|before work/i, kind: 'dawn', icon: '🌞', decor: ['🍳', '🐓', '☀️', '🥞'] },
  { test: /finish|end|leav|home|evening|close/i, kind: 'dusk', icon: '🌙', decor: ['💤', '✨', '🌈', '🎉'] },
  { test: /work|arriv|office|desk|start/i, kind: 'desk', icon: '💼', decor: ['💡', '⚡', '📎', '🔥'] },
];
const sceneFor = (title, i) => SCENES.find((s) => s.test.test(title)) ?? [SCENES[0], SCENES[2], SCENES[1]][i % 3];
const DONT = /^(📵|🚫|⛔|❌)/u;

export function routineSections(source) {
  const sections = [];
  for (const raw of String(source ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    let m;
    if ((m = line.match(/^#{1,3}\s+(.*)$/))) sections.push({ title: m[1], steps: [] });
    else if ((m = line.match(/^(?:[-*]|\d+[.)])\s+(.*)$/)) && sections.length) sections.at(-1).steps.push(m[1]);
  }
  return sections;
}

export function renderRoutine(source) {
  const sections = routineSections(source);
  if (!sections.length) return renderPage(source);
  let n = 0;
  return `<ol class="routine">${sections.map((s, i) => {
    const scene = sceneFor(s.title, i);
    const decor = scene.decor.map((e, k) => `<span class="routine-decor d${k}" aria-hidden="true">${e}</span>`).join('');
    return `<li class="routine-stage routine-${scene.kind}">${decor}
      <div class="routine-head"><span class="routine-icon" aria-hidden="true">${scene.icon}</span><h2>${inline(s.title)}</h2></div>
      <ol class="routine-steps">${s.steps.map((t) => {
        const k = n++;
        const em = t.match(/^(\p{Extended_Pictographic}\uFE0F?)\s*(.*)$/u);
        const cls = `routine-step c${k % 6} w${k % 5}${DONT.test(t) ? ' dont' : ''}`;
        const pic = em ? `<span class="routine-emoji" aria-hidden="true">${em[1]}</span>` : '<span class="routine-emoji routine-num" aria-hidden="true"></span>';
        return `<li class="${cls}">${pic}<span class="routine-text">${inline(em ? em[2] : t)}</span></li>`;
      }).join('')}</ol>
    </li>`;
  }).join('')}</ol>`;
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
