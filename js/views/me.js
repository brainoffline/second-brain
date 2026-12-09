// Me: the "Me today" strip on Today and the Me tab (log buttons, tools and one
// timeline of everything logged). Pure: state in, markup out; events in main.js.

import { esc, ICONS } from '../views.js';
import { dayLabel } from '../checkin.js';
import { moodLabel, ME_FILTERS, queryWords } from '../me.js';
import { fold, highlight } from '../search.js';

const FILTER_LABEL = { all: 'All', mood: '🧠 Mood', wins: '🏆 Wins', bank: '🏦 Bank', setback: '🛑 Setbacks' };

// me: from meToday(). Three equal chips, Mood, Wins and Bank, each saying what
// is already logged today and opening it. Bank is muted until the evening.
export function meStrip(me) {
  const mood = me.lastMood
    ? `<button type="button" class="chip me-chip me-mood" data-action="checkin-open">${esc(moodLabel(me.lastMood))}${me.moods > 1 ? ` · ${me.moods}` : ''}</button>`
    : '<button type="button" class="chip me-chip me-mood-ask" data-action="checkin-open">🧠 Mood</button>';
  const wins = me.wins
    ? `<button type="button" class="chip me-chip me-wins" data-action="me-filter" data-filter="wins">🏆 ${me.wins} win${me.wins === 1 ? '' : 's'}</button>`
    : '<button type="button" class="chip me-chip" data-action="compose-open" data-kind="win">🏆 Win</button>';
  const bankChip = me.banked
    ? '<button type="button" class="chip me-chip me-banked" data-action="bank-day">🏦 Banked ✓</button>'
    : `<button type="button" class="chip me-chip me-bank-ask${me.evening ? '' : ' me-later'}" data-action="bank-open">🏦 Bank</button>`;
  return `
  <section class="me-strip" aria-label="Me today">
    <div class="me-strip-head"><h2>Me today</h2><button type="button" class="link" data-action="nav" data-view="me">See all ›</button></div>
    <div class="me-chips3">${mood}${wins}${bankChip}</div>
  </section>`;
}

const KIND = {
  mood: { mark: '🧠', action: 'mood-edit', label: 'Mood' },
  done: { mark: '✓', action: 'win-open', label: 'Done' },
  win: { mark: '🏆', action: 'menu-win-open', label: 'Win' },
  bank: { mark: '🏦', action: 'bank-edit', label: 'Bank' },
  setback: { mark: '🛑', action: 'setback-open', label: 'Setback' },
};

const FILTER_ICON = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>';

const clip = (s, n = 80) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// A short piece of text around the first query word in it, or null.
function around(text, want, n = 60) {
  const at = Math.min(...want.map((w) => fold(text).indexOf(w)).filter((k) => k >= 0));
  if (!Number.isFinite(at)) return null;
  const start = Math.max(0, at - 20);
  return `${start > 0 ? '…' : ''}${text.slice(start, start + n).trim()}${start + n < text.length ? '…' : ''}`;
}

// titleOf(item): the words for a done task or idea. With a query, a mood shows
// the note or transcript the words were found in.
function rowText(r, titleOf, transcriptOf, want = []) {
  const i = r.item;
  if (r.kind === 'mood') {
    const notes = String(i.notes ?? '').trim();
    const said = i.media?.type === 'audio' ? String(transcriptOf(i.id) ?? '').trim() : '';
    const hit = want.length ? [notes, said].map((t) => t && around(t, want)).find(Boolean) : null;
    // A typed note first; else what the voice note said, once transcribed.
    const note = hit || clip(notes || said, 60);
    return [moodLabel(i), note].filter(Boolean).join(' · ');
  }
  if (r.kind === 'done') return titleOf(i) || 'Untitled';
  if (r.kind === 'win') return i.text;
  if (r.kind === 'bank') return clip([i.progress, i.effort, ...(i.success ?? []).map((s) => s.text)].map((s) => String(s ?? '').trim()).filter(Boolean).join(' · ') || 'Bank entry');
  return clip(String(i.story || i.facts || 'Setback').trim());
}

// The day-grouped rows and "Show earlier": repainted alone while typing a search.
export function meTimeline(rows, { filter = 'all', today, titleOf = (i) => i.text ?? '', transcriptOf = () => '', earlier = false, query = '' } = {}) {
  const want = queryWords(query);
  const days = [];
  for (const r of rows) {
    if (days.at(-1)?.day !== r.day) days.push({ day: r.day, rows: [] });
    days.at(-1).rows.push(r);
  }
  const empty = want.length ? `Nothing in Me matches “${esc(query.trim())}”.`
    : filter === 'all' ? 'Nothing logged in the last two weeks. Anything you log about yourself shows up here.' : 'Nothing of this kind in this window.';
  const list = days.length ? days.map((d) => `
    <section class="me-day">
      <h2>${d.day === today ? 'Today' : esc(dayLabel(d.day))}</h2>
      <ul class="list">${d.rows.map((r) => {
        const k = KIND[r.kind];
        return `<li><button type="button" class="row me-row me-${r.kind}" data-action="${k.action}" data-id="${esc(r.item.id)}">
          <span class="me-mark" aria-hidden="true">${k.mark}</span>
          <span class="row-main"><span class="row-title">${highlight(rowText(r, titleOf, transcriptOf, want), query)}</span>
          <span class="row-sub">${k.label}${r.time ? ` · ${esc(r.time)}` : ''}${r.item.media ? (r.item.media.type === 'audio' ? ' · <span role="img" aria-label="has a voice note">🎙</span>' : ' · <span role="img" aria-label="has a photo">📷</span>') : ''}</span></span></button></li>`;
      }).join('')}</ul>
    </section>`).join('')
    : `<p class="empty">${empty}</p>`;
  return `${list}${earlier && !want.length ? '<button type="button" class="btn me-earlier" data-action="me-earlier">Show earlier</button>' : ''}`;
}

// rows: from timeline(). opts: { filter, today, titleOf, transcriptOf, earlier, query, systemsHtml, filtersOpen }.
// The kind filters hide behind the button beside search until opened (or in use).
export function meScreen(rows, { filter = 'all', today, titleOf = (i) => i.text ?? '', transcriptOf = () => '', earlier = false, query = '', systemsHtml = '', filtersOpen = false } = {}) {
  const log = [
    ['checkin-open', '🧠', 'Mood', ''],
    ['compose-open', '🏆', 'Win', 'data-kind="win"'],
    ['bank-open', '🏦', 'Bank', ''],
    ['stop-open', '🛑', 'Setback', ''],
  ].map(([action, mark, label, attrs]) => `<button type="button" class="me-log-btn" data-action="${action}" ${attrs}><span aria-hidden="true">${mark}</span>${label}</button>`).join('');
  const tools = [
    ['checkin-patterns', '📈', 'Patterns'],
    ['atlas-open', '💪', 'Strengths'],
    ['menu-open', '🍽️', 'Menu'],
  ].map(([action, mark, label]) => `<button type="button" class="me-tool" data-action="${action}"><span aria-hidden="true">${mark}</span>${label}</button>`).join('');
  const open = filtersOpen || filter !== 'all';
  const seg = ME_FILTERS.map((f) => `<button type="button" class="chip${f === filter ? ' on' : ''}" data-action="me-filter" data-filter="${f}" aria-pressed="${f === filter}">${FILTER_LABEL[f]}</button>`).join('');
  return `
  <section class="me">
    <div class="me-log" role="group" aria-label="Log">${log}</div>
    <div class="me-tools">${tools}</div>
    <div class="me-find">
      <label class="search me-search">${ICONS.search}<input type="search" data-me-search value="${esc(query)}" placeholder="Search moods, wins, bank…" aria-label="Search Me, including what voice notes said" enterkeyhint="search" autocomplete="off" spellcheck="false"></label>
      <button type="button" class="me-filter-btn${filter !== 'all' ? ' on' : ''}" data-action="me-filters" aria-expanded="${open}" aria-label="Filter by kind">${FILTER_ICON}</button>
    </div>
    ${open ? `<div class="chips me-filters" role="group" aria-label="Show">${seg}</div>` : ''}
    <div class="me-timeline" id="me-timeline">${meTimeline(rows, { filter, today, titleOf, transcriptOf, earlier, query })}</div>
  </section>
  ${systemsHtml}`;
}
