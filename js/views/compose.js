// The one place to add anything: type, speak, snap or draw, then say what it is.
// Pure: state in, markup out; events are wired in main.js through data-action.

import { esc, ICONS, reminderPicker } from '../views.js';
import { TIMEFRAMES, TIMEFRAME_LABEL } from '../tasks.js';

export const COMPOSE_KINDS = Object.freeze([
  Object.freeze({ id: 'note', mark: '📝', label: 'Note', save: 'Save to inbox', hint: 'Anything at all. It waits in the Inbox until you sort it.', placeholder: 'What’s on your mind?' }),
  Object.freeze({ id: 'task', mark: '✅', label: 'Task', save: 'Save task', hint: 'Something to do. Set a reminder or say when.', placeholder: 'Book car service' }),
  Object.freeze({ id: 'mood', mark: '🧠', label: 'Mood', save: '', hint: '', placeholder: '' }),
  Object.freeze({ id: 'win', mark: '🏆', label: 'Win', save: 'Save win', hint: 'Something that went right, big or small.', placeholder: 'Got the presentation done' }),
  Object.freeze({ id: 'bank', mark: '🏦', label: 'Bank', save: 'Next', hint: 'Confidence Bank: the progress you made today.', placeholder: 'What moved forward today?' }),
  Object.freeze({ id: 'setback', mark: '🛑', label: 'Setback', save: 'Stop the story', hint: 'Something went wrong. Start with the story your head is telling.', placeholder: 'What happened?' }),
]);

export const kindOf = (id) => COMPOSE_KINDS.find((k) => k.id === id) ?? COMPOSE_KINDS[0];
export const takesMedia = (id) => ['note', 'task', 'win', 'bank'].includes(id);
// Notes and tasks take any media; wins and bank entries take a photo.
const TOOLS = { note: ['audio', 'photo', 'draw', 'link'], task: ['audio', 'photo', 'draw'], win: ['photo'], bank: ['photo'] };
const TOOL_OF = { audio: 'audio', photo: 'photo', drawing: 'draw' };
// Whether an attachment can come along when the kind changes.
export const mediaFits = (kind, mediaType) => (TOOLS[kind] ?? []).includes(TOOL_OF[mediaType]);

const MEDIA_LABEL = { audio: 'Voice note', photo: 'Photo', drawing: 'Drawing' };

// c: { kind, text, url, media: { mediaType, previewUrl } | null, remindAt, timeframe }.
// Text first, with a big mic inside the box (notes and tasks); then Photo, Draw
// and Link; then "Save as" kind chips. url is null until Link is tapped; then a
// web-address field sits above the text, which becomes the link's note.
export function composeSheet(c, now, { canPaste = false } = {}) {
  const kind = kindOf(c.kind);
  const chips = COMPOSE_KINDS.map((k) => `<button type="button" class="chip compose-kind${k.id === kind.id ? ' on' : ''}" data-action="compose-kind" data-kind="${k.id}" aria-pressed="${k.id === kind.id}">${k.mark} ${k.label}</button>`).join('');
  const media = c.media
    ? `<div class="compose-att">
        ${c.media.mediaType === 'audio'
          ? `<audio controls src="${esc(c.media.previewUrl)}"></audio>`
          : `<img alt="" src="${esc(c.media.previewUrl)}">`}
        <span>${MEDIA_LABEL[c.media.mediaType] ?? 'Attachment'}</span>
        <button type="button" class="btn btn-quiet" data-action="compose-unattach" aria-label="Remove attachment">✕</button>
      </div>` : '';
  const can = TOOLS[kind.id] ?? [];
  const mic = can.includes('audio') && !c.media
    ? `<button type="button" class="compose-mic" data-action="compose-tool" data-tool="audio" aria-label="Record a voice note">${ICONS.audio}</button>` : '';
  const tool = (t, icon, label, cls) => `<button type="button" class="compose-tool ${cls}" data-action="compose-tool" data-tool="${t}">${ICONS[icon]}<span>${label}</span></button>`;
  const shown = can.filter((t) => t !== 'audio' && (t === 'link' ? c.url == null : !c.media));
  const tools = shown.length
    ? `<div class="compose-tools">${shown.map((t) => ({
      photo: () => tool('photo', 'photo', 'Photo', 'cap-photo'),
      draw: () => tool('draw', 'draw', 'Draw', 'cap-draw'),
      link: () => tool('link', 'link', 'Link', 'cap-link'),
    })[t]()).join('')}</div>`
    : '';
  const link = c.url != null && can.includes('link') ? `
    <div class="field compose-link"><label class="field-label" for="compose-url">${ICONS.link} Web address</label>
      <div class="compose-link-row"><input id="compose-url" name="url" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="example.com/useful-page" value="${esc(c.url)}">
      ${canPaste ? '<button type="button" class="chip" data-action="compose-paste">Paste</button>' : ''}
      <button type="button" class="btn btn-quiet" data-action="compose-unlink" aria-label="Remove link">✕</button></div>
      <p class="field-error" data-error hidden>That doesn't look like a web address.</p></div>` : '';
  const when = kind.id === 'task' ? `
    ${reminderPicker(now, c.remindAt)}
    <div class="field" data-timeframes ${c.remindAt ? 'hidden' : ''}>
      <span class="field-label">When?</span>
      <div class="chips">${TIMEFRAMES.map((t) => `<button type="button" class="chip${t === (c.timeframe ?? 'today') ? ' on' : ''}" data-action="compose-when" data-timeframe="${t}" aria-pressed="${t === (c.timeframe ?? 'today')}">${TIMEFRAME_LABEL[t]}</button>`).join('')}</div>
    </div>` : '';
  return `
  <form class="sheet-body compose" data-form="compose" novalidate>
    ${link}
    <label class="field compose-text"><span class="sr-only">${esc(kind.label)}</span>
      <textarea name="text" rows="3" autocomplete="off" placeholder="${esc(c.url != null ? 'Why it’s useful (optional)' : mic ? `${kind.placeholder} Type, or tap the mic` : kind.placeholder)}">${esc(c.text ?? '')}</textarea>${mic}</label>
    ${media}
    ${tools}
    <span class="field-label">Save as</span>
    <div class="chips compose-kinds" role="group" aria-label="Save as">${chips}</div>
    <p class="muted compose-hint">${esc(kind.hint)}</p>
    ${when}
    <div class="actions">
      <button type="button" class="btn btn-strong" data-action="compose-save">${esc(kind.save)}</button>
      <button type="button" class="btn btn-quiet" data-action="close">Cancel</button>
    </div>
  </form>`;
}
