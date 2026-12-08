// Scoring helpers for the voice lab. Pure functions, no browser APIs.

export function words(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[-–—/]/g, ' ')
    .replace(/[^a-z0-9' ]+/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter(Boolean);
}

// Word error rate: (substitutions + deletions + insertions) / reference words.
export function wordErrorRate(reference, heard) {
  const ref = words(reference);
  const hyp = words(heard);
  if (!ref.length) return null;
  let prev = Array.from({ length: hyp.length + 1 }, (_, j) => j);
  for (let i = 1; i <= ref.length; i++) {
    const row = [i];
    for (let j = 1; j <= hyp.length; j++) {
      const cost = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = row;
  }
  return prev[hyp.length] / ref.length;
}

// Text a model puts out for non-speech: [BLANK_AUDIO], (music), ♪ and the like.
export function cleanTranscript(text) {
  return String(text ?? '')
    .replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|♪+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function joinText(a, b) {
  if (!a) return b;
  if (!b) return a;
  return `${a} ${b}`;
}

export function describeDevice(ua, touchPoints = 0) {
  const os = /iPhone/.test(ua) ? 'iPhone'
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1) ? 'iPad'
      : /Windows/.test(ua) ? 'Windows'
        : /Mac OS X|Macintosh/.test(ua) ? 'Mac'
          : /Android/.test(ua) ? 'Android' : 'Other';
  const browser = /EdgiOS|Edg\//.test(ua) ? 'Edge'
    : /DuckDuckGo|Ddg\//.test(ua) ? 'DuckDuckGo'
      : /CriOS|Chrome\//.test(ua) ? 'Chrome'
        : /FxiOS|Firefox\//.test(ua) ? 'Firefox'
          : /Safari\//.test(ua) ? 'Safari' : 'Other';
  return { os, browser };
}

// Splits text into display tokens: what was written, and the word compared.
function tokens(text) {
  return String(text ?? '')
    .split(/[\s\-–—/]+/)
    .map((shown) => ({ shown, word: words(shown).join('') }))
    .filter((t) => t.word);
}

function charDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

// Near misses: battery for batteries, report for reports.
export function isClose(expected, heard) {
  const longest = Math.max(expected.length, heard.length);
  return longest > 2 && 1 - charDistance(expected, heard) / longest >= 0.5;
}

// Lines the heard words up against the passage, word by word.
// Each step: right, close or wrong (heard in place of expected), missed (expected, not heard) or extra (heard, not in the passage).
export function alignWords(reference, heard) {
  const ref = tokens(reference);
  const hyp = tokens(heard);
  const cost = Array.from({ length: ref.length + 1 }, (_, i) => {
    const row = new Array(hyp.length + 1).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 1; j <= hyp.length; j++) cost[0][j] = j;
  for (let i = 1; i <= ref.length; i++) {
    for (let j = 1; j <= hyp.length; j++) {
      const sub = ref[i - 1].word === hyp[j - 1].word ? 0 : 1;
      cost[i][j] = Math.min(cost[i - 1][j] + 1, cost[i][j - 1] + 1, cost[i - 1][j - 1] + sub);
    }
  }
  const steps = [];
  let i = ref.length;
  let j = hyp.length;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0) {
      const same = ref[i - 1].word === hyp[j - 1].word;
      if (cost[i][j] === cost[i - 1][j - 1] + (same ? 0 : 1)) {
        const type = same ? 'right' : isClose(ref[i - 1].word, hyp[j - 1].word) ? 'close' : 'wrong';
        steps.push({ type, heard: hyp[j - 1].shown, expected: ref[i - 1].shown });
        i--; j--;
        continue;
      }
    }
    if (j > 0 && (i === 0 || cost[i][j] === cost[i][j - 1] + 1)) {
      steps.push({ type: 'extra', heard: hyp[j - 1].shown });
      j--;
    } else {
      steps.push({ type: 'missed', expected: ref[i - 1].shown });
      i--;
    }
  }
  return steps.reverse();
}

export function countWords(steps) {
  const n = { right: 0, close: 0, wrong: 0, missed: 0, extra: 0 };
  for (const s of steps) n[s.type]++;
  return n;
}
