// S.T.O.P. after a setback: the flow sheet, Systems on Inspire, a system's
// sheet, a setback looked back on, and the check-back card. Pure: state in,
// markup out; events are wired in main.js through data-action. A setback's
// story is only ever shown folded, on its own sheet.

import { esc } from '../views.js';
import { dayLabel } from '../checkin.js';
import { OBSTACLES, EXAMPLES, currentVersion, activeSystems, restingSystems, allSetbacks } from '../stop.js';

const obstacleLabels = (ids) => OBSTACLES.filter((o) => (ids ?? []).includes(o.id)).map((o) => o.label).join(' · ');
const day = (iso) => dayLabel(new Date(iso).toLocaleDateString('en-CA'));

export const stopLink = () => '<button type="button" class="link stop-link" data-action="stop-open">🛑 Something went wrong?</button>';

const STEPS = ['story', 'facts', 'obstacle', 'system', 'friend'];

// Where focus goes when a step opens. None on the obstacle step: the chips are the
// control there, and focusing a text box would bring the phone keyboard up over them.
export const stopFocus = (step) => ({ story: 'textarea[name="story"]', facts: 'textarea[name="facts"]', system: 'textarea[name="systemText"]', friend: 'textarea[name="friend"]' }[step] ?? null);

function stepStory(d) {
  return `
    <label class="field"><span class="field-label">What's your head telling you?</span>
      <textarea name="story" rows="4" placeholder="Write it down as it sounds">${esc(d.story)}</textarea></label>
    <p class="muted ck-hint">Get it out of your head. You don't have to believe it.</p>`;
}

function stepFacts(d, { nudge, taskText }) {
  const placeholder = taskText ? `e.g. I didn't get to "${taskText}" this week` : 'Just what happened';
  return `
    <label class="field"><span class="field-label">What would a camera have seen?</span>
      <textarea name="facts" rows="4" placeholder="${esc(placeholder)}">${esc(d.facts)}</textarea></label>
    <p class="stop-nudge muted" aria-live="polite">${nudge ? 'That sounds like the story. What actually happened?' : ''}</p>`;
}

function stepObstacle(d) {
  const chips = OBSTACLES.map((o) => {
    const on = d.obstacles.includes(o.id);
    return `<button type="button" class="chip${on ? ' on' : ''}" data-action="stop-obstacle" data-id="${o.id}" aria-pressed="${on}" title="${esc(o.hint)}">${esc(o.label)}</button>`;
  }).join('');
  return `
    <div class="field"><span class="field-label">What got in the way?</span>
      <div class="chips" role="group" aria-label="Obstacle">${chips}</div>
      <ul class="stop-hints muted">${OBSTACLES.map((o) => `<li><b>${esc(o.label)}</b>: ${esc(o.hint)}</li>`).join('')}</ul></div>
    <label class="field"><span class="field-label">Anything else about it? (optional)</span>
      <input name="obstacleNote" value="${esc(d.obstacleNote)}" autocomplete="off"></label>`;
}

function stepSystem(d, { matches, choice, checkBack, allMatches }) {
  const shown = allMatches ? matches : matches.slice(0, 1);
  const adjusting = choice.kind === 'adjust';
  const offers = shown.map((s) => {
    const on = adjusting && choice.systemId === s.id;
    return `<button type="button" class="chip stop-adjust${on ? ' on' : ''}" data-action="stop-choice" data-choice="adjust" data-id="${esc(s.id)}" aria-pressed="${on}">Adjust <b>${esc(currentVersion(s).text)}</b> → v${currentVersion(s).n + 1}</button>`;
  }).join('');
  const examples = [...new Set(d.obstacles.flatMap((o) => EXAMPLES[o] ?? []))].slice(0, 6)
    .map((e) => `<button type="button" class="chip" data-action="stop-example">${esc(e)}</button>`).join('');
  const box = adjusting
    ? `<label class="field"><span class="field-label">The new version</span>
        <textarea name="systemText" rows="2">${esc(choice.text ?? '')}</textarea></label>
      <label class="field"><span class="field-label">What did you learn?</span>
        <textarea name="learned" rows="2" placeholder="${esc(d.facts || 'What this setback showed')}">${esc(choice.learned ?? '')}</textarea></label>
      <button type="button" class="link" data-action="stop-choice" data-choice="new">Start a new system instead</button>`
    : `<label class="field"><span class="field-label">System v1: what could catch this next time?</span>
        <textarea name="systemText" rows="2" placeholder="Design around it, not harder">${esc(choice.text ?? '')}</textarea></label>
      ${examples ? `<div class="chips stop-examples" aria-label="Ideas">${examples}</div>` : ''}`;
  return `
    ${offers ? `<div class="field"><div class="chips">${offers}</div>
      ${matches.length > 1 && !allMatches ? '<button type="button" class="link" data-action="stop-more-systems">Different system…</button>' : ''}</div>` : ''}
    ${box}
    <label class="bank-win"><input type="checkbox" name="checkBack"${checkBack ? ' checked' : ''}> <span>Check back in a week</span></label>`;
}

function stepFriend(d) {
  return `
    <label class="field"><span class="field-label">What would you say to a friend who did this?</span>
      <textarea name="friend" rows="3">${esc(d.friend)}</textarea></label>`;
}

// opts: { step, matches — systems sharing an obstacle, choice — { kind, systemId?, text, learned },
// checkBack, nudge — story words in the facts, taskText — the linked task, allMatches }.
export function stopSheet(d, { step = 'story', matches = [], choice = { kind: 'new', text: '' }, checkBack = false, nudge = false, taskText = '', allMatches = false } = {}) {
  const i = STEPS.indexOf(step);
  const body = {
    story: () => stepStory(d),
    facts: () => stepFacts(d, { nudge, taskText }),
    obstacle: () => stepObstacle(d),
    system: () => stepSystem(d, { matches, choice, checkBack, allMatches }),
    friend: () => stepFriend(d),
  }[step]();
  const title = ['Stop the story', 'Tell the facts', 'Observe the obstacle', 'Protect with a system', 'Be kind'][i];
  return `
  <form class="sheet-body stop-sheet" data-form="stop" data-step="${step}" novalidate>
    <div class="card-label">${i + 1 <= 4 ? `${'STOP'[i]} · ` : ''}${title}</div>
    ${body}
    <div class="actions">
      ${i > 0 ? '<button type="button" class="btn btn-quiet" data-action="stop-back">Back</button>' : ''}
      ${step === 'friend'
    ? '<button type="button" class="btn btn-strong" data-action="stop-save">Save</button>'
    : '<button type="button" class="btn btn-strong" data-action="stop-next">Next</button><button type="button" class="btn btn-quiet" data-action="stop-skip">Skip</button>'}
      <button type="button" class="btn btn-quiet" data-action="close">Close</button>
    </div>
  </form>`;
}

// ---------- systems ----------

export function systemCard(sys) {
  const v = currentVersion(sys);
  return `
    <button type="button" class="card system-card" data-action="system-open" data-id="${esc(sys.id)}">
      <span class="row-title">${esc(v.text)}</span>
      <span class="row-sub">v${v.n}${sys.obstacles.length ? ` · ${esc(obstacleLabels(sys.obstacles))}` : ''}</span>
      ${sys.workingSince ? `<span class="row-sub system-working">Working since ${esc(day(sys.workingSince))}</span>` : ''}
    </button>`;
}

export function systemsSection(items) {
  const active = activeSystems(items);
  const resting = restingSystems(items);
  const setbacks = allSetbacks(items);
  const systems = active.length || resting.length
    ? `${active.map(systemCard).join('')}${resting.length ? `
      <details class="systems-resting">
        <summary>Resting</summary>
        ${resting.map(systemCard).join('')}
      </details>` : ''}`
    : '<p class="empty">Systems you build after a setback live here.</p>';
  // Folded and uncounted: there to look back on and edit, never a tally.
  const past = setbacks.length ? `
      <details class="systems-resting setbacks-past">
        <summary>Past setbacks</summary>
        <ul class="list">${setbacks.map(setbackRow).join('')}</ul>
      </details>` : '';
  return `<section class="systems"><h2>🛠 Systems</h2>${systems}${past}</section>`;
}

function setbackRow(s) {
  return `
      <li><button type="button" class="row" data-action="setback-open" data-id="${esc(s.id)}">
        <span class="row-main"><span class="row-title">${esc(dayLabel(s.day))}</span>
        ${s.facts || s.obstacles?.length ? `<span class="row-sub">${esc(s.facts || obstacleLabels(s.obstacles))}</span>` : ''}</span>
      </button></li>`;
}

// opts: { setbacks — live setbacks for this system, adjusting — show the adjust form }.
export function systemSheet(sys, { setbacks = [], adjusting = false } = {}) {
  const v = currentVersion(sys);
  const history = [...sys.versions].reverse().map((ver) => `
      <li><b>v${ver.n}</b> ${esc(ver.text)}${ver.learned ? `<br><span class="muted">Learned: ${esc(ver.learned)}</span>` : ''}</li>`).join('');
  const adjustForm = `
    <form class="system-adjust" data-form="system-adjust" data-id="${esc(sys.id)}" novalidate>
      <label class="field"><span class="field-label">v${v.n + 1}</span>
        <textarea name="systemText" rows="2">${esc(v.text)}</textarea></label>
      <label class="field"><span class="field-label">What did you learn?</span>
        <textarea name="learned" rows="2"></textarea></label>
      <label class="bank-win"><input type="checkbox" name="checkBack"> <span>Check back in a week</span></label>
      <div class="actions"><button type="button" class="btn btn-strong" data-action="system-adjust-save" data-id="${esc(sys.id)}">Save v${v.n + 1}</button></div>
    </form>`;
  const resting = sys.status === 'resting';
  return `
  <div class="sheet-body system-sheet" data-id="${esc(sys.id)}">
    <div class="card-label">🛠 System · v${v.n}${sys.obstacles.length ? ` · ${esc(obstacleLabels(sys.obstacles))}` : ''}</div>
    <h2 class="ck-title">${esc(v.text)}</h2>
    ${sys.workingSince ? `<p class="system-working">Working since ${esc(day(sys.workingSince))}</p>` : ''}
    ${adjusting ? adjustForm : `
    <div class="actions">
      <button type="button" class="btn btn-strong" data-action="system-adjust" data-id="${esc(sys.id)}">Adjust → v${v.n + 1}</button>
      <button type="button" class="btn" data-action="system-working" data-id="${esc(sys.id)}">It's working</button>
      ${resting
    ? `<button type="button" class="btn" data-action="system-wake" data-id="${esc(sys.id)}">Bring it back</button>`
    : `<button type="button" class="btn" data-action="system-rest" data-id="${esc(sys.id)}">Not needed now</button>`}
    </div>`}
    <h3>Versions</h3>
    <ul class="system-versions">${history}</ul>
    ${setbacks.length ? `<h3>What it's for</h3><ul class="list">${setbacks.map(setbackRow).join('')}</ul>` : ''}
    <div class="actions">
      <button type="button" class="btn btn-quiet" data-action="close">Close</button>
      <button type="button" class="btn btn-quiet" data-action="system-bin" data-id="${esc(sys.id)}">Delete</button>
    </div>
  </div>`;
}

// A setback looked back on: facts first, the story folded away.
// opts: { system — its linked system, editing — show the edit form }.
export function setbackSheet(s, { system = null, editing = false } = {}) {
  if (editing) return setbackEditSheet(s);
  return `
  <div class="sheet-body setback-sheet" data-id="${esc(s.id)}">
    <div class="card-label">Setback · ${esc(dayLabel(s.day))}</div>
    ${s.facts ? `<div class="bank-part"><span class="field-label">What happened</span><p>${esc(s.facts)}</p></div>` : ''}
    ${s.obstacles.length || s.obstacleNote ? `<div class="bank-part"><span class="field-label">Obstacle</span><p>${esc(obstacleLabels(s.obstacles))}${s.obstacleNote ? ` — ${esc(s.obstacleNote)}` : ''}</p></div>` : ''}
    ${system ? `<div class="bank-part"><span class="field-label">System</span><p><button type="button" class="link" data-action="system-open" data-id="${esc(system.id)}">${esc(currentVersion(system).text)}</button></p></div>` : ''}
    ${s.friend ? `<div class="bank-part"><span class="field-label">To a friend</span><p>${esc(s.friend)}</p></div>` : ''}
    ${s.story ? `<details class="setback-story"><summary>Show what my head said</summary><p>${esc(s.story)}</p></details>` : ''}
    <div class="actions">
      <button type="button" class="btn" data-action="setback-edit" data-id="${esc(s.id)}">Edit</button>
      <button type="button" class="btn btn-quiet" data-action="close">Close</button>
      <button type="button" class="btn btn-quiet" data-action="setback-bin" data-id="${esc(s.id)}">Delete</button>
    </div>
  </div>`;
}

// Editing a saved setback: same order as the look-back, the story still folded.
function setbackEditSheet(s) {
  const chips = OBSTACLES.map((o) => {
    const on = s.obstacles.includes(o.id);
    return `<button type="button" class="chip${on ? ' on' : ''}" data-action="setback-obstacle" data-id="${o.id}" aria-pressed="${on}" title="${esc(o.hint)}">${esc(o.label)}</button>`;
  }).join('');
  return `
  <form class="sheet-body setback-sheet setback-edit" data-form="setback-edit" data-id="${esc(s.id)}" novalidate>
    <div class="card-label">Setback · ${esc(dayLabel(s.day))}</div>
    <label class="field"><span class="field-label">What happened</span>
      <textarea name="facts" rows="3">${esc(s.facts)}</textarea></label>
    <div class="field"><span class="field-label">Obstacle</span>
      <div class="chips" role="group" aria-label="Obstacle">${chips}</div></div>
    <label class="field"><span class="field-label">Anything else about it?</span>
      <input name="obstacleNote" value="${esc(s.obstacleNote)}" autocomplete="off"></label>
    <label class="field"><span class="field-label">To a friend</span>
      <textarea name="friend" rows="2">${esc(s.friend)}</textarea></label>
    <details class="setback-story"><summary>What my head said</summary>
      <textarea name="story" rows="3">${esc(s.story)}</textarea></details>
    <div class="actions">
      <button type="button" class="btn btn-strong" data-action="setback-edit-save" data-id="${esc(s.id)}">Save</button>
      <button type="button" class="btn btn-quiet" data-action="setback-open" data-id="${esc(s.id)}">Cancel</button>
    </div>
  </form>`;
}

// A check task that has run out: how the system is going, not "still want this?".
export function checkCard(task, sys) {
  const btn = (choice, label, cls = '') => `<button class="btn${cls}" data-action="check" data-choice="${choice}" data-id="${esc(task.id)}">${label}</button>`;
  return `
  <section class="card still-want check-card" data-id="${esc(task.id)}">
    <div class="card-label">How's it going?</div>
    <div class="card-title">${esc(currentVersion(sys).text)}</div>
    <div class="actions">
      ${btn('working', "It's working", ' btn-strong')}${btn('adjust', 'Adjust')}${btn('rest', 'Not needed now')}${btn('week', 'Ask me next week')}
    </div>
  </section>`;
}
