// Voice lab: compare live speech-to-text methods on this device.
import { wordErrorRate, cleanTranscript, joinText, describeDevice, alignWords, countWords } from './score.js';

const $ = (id) => document.getElementById(id);
const RATE = 16000;
const RESULTS_KEY = 'voice-lab-results';
const DEVICE_KEY = 'voice-lab-device';
const PASSAGE = 'This morning I want to finish the report, then book a dentist appointment for next Tuesday afternoon. '
  + 'Remember to buy oat milk, batteries and a birthday card. I felt calm after the walk, though my shoulder was a little stiff. '
  + 'One idea: try writing for a while before checking email, and keep the phone in another room.';

// mb: rough download size for each place it can run.
const METHODS = [
  { id: 'web', label: 'Browser speech (built in)', kind: 'web' },
  { id: 'moonshine-tiny', label: 'Moonshine tiny', repo: 'onnx-community/moonshine-tiny-ONNX', family: 'moonshine', mb: { wasm: 30, webgpu: 78 } },
  { id: 'moonshine-base', label: 'Moonshine base', repo: 'onnx-community/moonshine-base-ONNX', family: 'moonshine', mb: { wasm: 65, webgpu: 156 } },
  { id: 'whisper-tiny', label: 'Whisper tiny', repo: 'onnx-community/whisper-tiny.en', family: 'whisper', mb: { wasm: 43, webgpu: 122 } },
  { id: 'whisper-base', label: 'Whisper base', repo: 'onnx-community/whisper-base.en', family: 'whisper', mb: { wasm: 79, webgpu: 208 } },
  { id: 'whisper-small', label: 'Whisper small (same as the Mac job)', repo: 'onnx-community/whisper-small.en', family: 'whisper', mb: { wasm: 251, webgpu: 588 } },
  { id: 'whisper-turbo', label: 'Whisper large turbo (computers only)', repo: 'onnx-community/whisper-large-v3-turbo', family: 'whisper', multilingual: true, gpuOnly: true, f16: true, mb: { webgpu: 566 } },
];

const NOTES = {
  web: 'Uses the speech recognition built into the browser. Live and free, nothing to download. Safari and Chrome on iPhone/iPad use Apple dictation; Chrome on a computer uses Google, Edge uses Microsoft, unless "Keep audio on this device" is ticked and supported.',
  moonshine: 'Made for live captions: its work grows with how long you talk, so short updates are quick. Runs entirely on this device after one download.',
  whisper: 'The same family as the Mac job. Each update re-reads the whole phrase, so bigger models can lag on phones. Runs entirely on this device after one download.',
};

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

let gpu = null; // { f16, name } once known
let worker = null;
let loaded = null; // { key, loadMs, warmMs, device }
let run = null;
let lastResult = null;

// ---------- device ----------

async function detectGpu() {
  if (!navigator.gpu) return null;
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return null;
    const info = adapter.info ?? {};
    return { f16: adapter.features.has('shader-f16'), name: [info.vendor, info.architecture].filter(Boolean).join(' ') || 'available' };
  } catch {
    return null;
  }
}

function device() {
  const { os, browser } = describeDevice(navigator.userAgent, navigator.maxTouchPoints);
  return { name: $('deviceName').value.trim() || os, os, browser };
}

async function showInfo() {
  const d = describeDevice(navigator.userAgent, navigator.maxTouchPoints);
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const rows = [
    ['Device', d.os],
    ['Browser', d.browser],
    ['Built-in speech', SR ? 'available' : 'not in this browser'],
    ['Graphics chip (WebGPU)', gpu ? `${gpu.name}${gpu.f16 ? ', half precision' : ''}` : 'not available'],
    ['Processor cores', navigator.hardwareConcurrency ?? '?'],
    ['Memory', navigator.deviceMemory ? `${navigator.deviceMemory} GB+` : 'not reported'],
    ['Multi-thread models', crossOriginIsolated ? 'yes' : 'no (single thread on this host)'],
    ['Storage used', est ? `${Math.round(est.usage / 1e6)} MB` : '?'],
    ['Browser string', navigator.userAgent],
  ];
  $('info').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${String(v).replace(/</g, '&lt;')}</dd>`).join('');
}

// ---------- method choice ----------

function method() {
  return METHODS.find((m) => m.id === $('method').value);
}

function backendFor(m) {
  const want = $('backend').value;
  if (m.gpuOnly) return 'webgpu';
  if (want === 'auto') return gpu ? 'webgpu' : 'wasm';
  return want;
}

function dtypeFor(m, backend) {
  if (backend === 'wasm') return 'q8';
  if (m.f16) return { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' };
  return { encoder_model: 'fp32', decoder_model_merged: 'q4' };
}

function loadKey(m) {
  return `${m.id}|${backendFor(m)}`;
}

function optsFor(m) {
  return m.multilingual ? { language: 'english', task: 'transcribe' } : {};
}

function fillMethods() {
  $('method').innerHTML = METHODS.map((m) => {
    const size = m.mb ? ` · ~${m.mb.wasm ?? m.mb.webgpu}${m.mb.webgpu && m.mb.wasm ? `–${m.mb.webgpu}` : ''} MB` : ' · no download';
    return `<option value="${m.id}">${m.label}${size}</option>`;
  }).join('');
}

async function refreshMethod() {
  const m = method();
  const isWeb = m.kind === 'web';
  $('backendWrap').hidden = isWeb;
  $('webOpts').hidden = !isWeb;
  $('load').hidden = isWeb;
  $('methodNote').textContent = isWeb ? NOTES.web : NOTES[m.family];
  setBar(0);
  if (isWeb) {
    if (!SR) {
      setStatus('This browser has no built-in speech recognition. Try Safari, Chrome or Edge.', true);
      $('go').disabled = true;
      return;
    }
    setStatus('Ready. Press Start and read the passage.');
    $('go').disabled = false;
    await checkLocal();
    return;
  }
  const backend = backendFor(m);
  if (backend === 'webgpu' && !gpu) {
    setStatus('This needs a graphics chip (WebGPU), which this browser does not offer.', true);
    $('go').disabled = true;
    $('load').disabled = true;
    return;
  }
  if (m.f16 && gpu && !gpu.f16) {
    setStatus('This model needs half-precision graphics support, which this device lacks.', true);
    $('go').disabled = true;
    $('load').disabled = true;
    return;
  }
  $('load').disabled = false;
  const ready = loaded?.key === loadKey(m);
  $('go').disabled = !ready;
  setStatus(ready ? 'Loaded. Press Start and read the passage.' : `Press Load (about ${m.mb[backend]} MB the first time, then it is kept on this device).`);
}

// Chrome can do speech recognition on the device after a one-time download.
async function checkLocal() {
  const lang = $('lang').value;
  const supported = SR && 'processLocally' in SR.prototype;
  $('local').disabled = !supported;
  $('install').hidden = true;
  if (!supported) {
    $('local').checked = false;
    $('local').parentElement.title = 'This browser does not let a page choose';
    return;
  }
  if (!$('local').checked || typeof SR.available !== 'function') return;
  try {
    const state = await SR.available({ langs: [lang], processLocally: true });
    if (state === 'available') setStatus('On-device speech is ready.');
    else if (state === 'downloadable' || state === 'downloading') {
      setStatus('On-device speech needs a one-time download for this language.');
      $('install').hidden = false;
    } else setStatus('On-device speech is not offered for this language here.', true);
  } catch (error) {
    setStatus(`Could not check on-device speech: ${error.message ?? error}`, true);
  }
}

async function installLocal() {
  try {
    setStatus('Downloading the speech pack…');
    const ok = await SR.install({ langs: [$('lang').value], processLocally: true });
    setStatus(ok ? 'Speech pack installed.' : 'The browser declined to install it.', !ok);
    await checkLocal();
  } catch (error) {
    setStatus(`Install failed: ${error.message ?? error}`, true);
  }
}

// ---------- loading a model ----------

function ensureWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./asr-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => onWorker(data);
  worker.onerror = (e) => setStatus(`The model worker failed: ${e.message || 'unknown error'}`, true);
  return worker;
}

function loadModel() {
  const m = method();
  const backend = backendFor(m);
  loaded = null;
  $('go').disabled = true;
  $('load').disabled = true;
  setBar(0);
  setStatus(`Loading ${m.label} on the ${backend === 'webgpu' ? 'graphics chip' : 'processor'}…`);
  ensureWorker().postMessage({ type: 'load', repo: m.repo, device: backend, dtype: dtypeFor(m, backend), opts: optsFor(m), key: loadKey(m) });
  loading = { key: loadKey(m), backend };
}
let loading = null;

function onWorker(data) {
  if (data.type === 'progress') {
    setBar(data.progress);
    if (data.total) setStatus(`Downloading ${Math.round(data.loaded / 1e6)} of ${Math.round(data.total / 1e6)} MB…`);
    return;
  }
  if (data.type === 'ready') {
    loaded = { key: loading.key, device: loading.backend, loadMs: data.loadMs, warmMs: data.warmMs };
    setBar(100);
    $('load').disabled = false;
    $('go').disabled = false;
    setStatus(`Loaded in ${secs(data.loadMs)} (first run ${secs(data.warmMs)}). Press Start and read the passage.`);
    return;
  }
  if (data.type === 'error') {
    if (data.stage === 'load') {
      $('load').disabled = false;
      setStatus(`Could not load: ${data.message}`, true);
      return;
    }
    if (run) {
      run.errors = (run.errors ?? 0) + 1;
      setStatus(`A step failed: ${data.message}`, true);
      run.busy = false;
      if (run.stopping) finishModelStop();
    }
    return;
  }
  if (data.type === 'result') onModelResult(data);
}

// ---------- microphone ----------

const TAP = `class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice()); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('tap', Tap);`;

// Linear resampler, used only when the browser will not give 16 kHz itself.
function resampler(from) {
  const step = from / RATE;
  let pos = 0;
  let prev = 0;
  return (x) => {
    const out = [];
    while (pos < x.length - 1) {
      const i = Math.floor(pos);
      const f = pos - i;
      const a = i < 0 ? prev : x[i];
      out.push(a + (x[i + 1] - a) * f);
      pos += step;
    }
    pos -= x.length;
    prev = x[x.length - 1];
    return Float32Array.from(out);
  };
}

async function openMic(onAudio) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  let ctx;
  let source;
  try {
    ctx = new AudioContext({ sampleRate: RATE });
    source = ctx.createMediaStreamSource(stream);
  } catch {
    await ctx?.close();
    ctx = new AudioContext();
    source = ctx.createMediaStreamSource(stream);
  }
  await ctx.resume();
  const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }));
  await ctx.audioWorklet.addModule(url);
  const node = new AudioWorkletNode(ctx, 'tap');
  const mute = ctx.createGain();
  mute.gain.value = 0;
  source.connect(node);
  node.connect(mute);
  mute.connect(ctx.destination);
  const resample = ctx.sampleRate === RATE ? null : resampler(ctx.sampleRate);
  node.port.onmessage = (e) => onAudio(resample ? resample(e.data) : e.data);
  return {
    rate: ctx.sampleRate,
    close() {
      node.port.onmessage = null;
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
    },
  };
}

// ---------- a model run (Whisper / Moonshine) ----------

const STEP_S = 0.5; // send an update after this much new audio
const SILENCE_MS = 700; // a pause this long ends a phrase
const LEVEL = 0.012; // loudness that counts as speech

function concat(chunks, length) {
  const out = new Float32Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

function dropFront(chunks, n) {
  const out = [];
  let skip = n;
  for (const c of chunks) {
    if (skip >= c.length) { skip -= c.length; continue; }
    out.push(skip ? c.subarray(skip) : c);
    skip = 0;
  }
  return out;
}

async function startModel(m) {
  run = newRun(m);
  run.maxLen = RATE * (m.family === 'moonshine' ? 12 : 20);
  run.mic = await openMic(onAudio);
  run.micRate = run.mic.rate;
}

function onAudio(chunk) {
  if (!run?.active || !chunk.length) return;
  let sum = 0;
  for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
  const rms = Math.sqrt(sum / chunk.length);
  showLevel(rms);
  run.chunks.push(chunk);
  run.len += chunk.length;
  if (rms > LEVEL) {
    run.heard = true;
    run.silentMs = 0;
  } else run.silentMs += (chunk.length / RATE) * 1000;
  // Before any speech, keep only a short lead-in so silence is not sent.
  if (!run.heard && !run.busy && run.len > RATE * 0.4) {
    run.chunks = dropFront(run.chunks, run.len - RATE * 0.4);
    run.len = RATE * 0.4;
    run.sent = 0;
  }
  pump();
}

function pump() {
  if (!run || run.busy || !run.heard || run.stopping) return;
  if (run.silentMs >= SILENCE_MS || run.len >= run.maxLen) send(true);
  else if (run.len - run.sent >= RATE * STEP_S) send(false);
}

function send(final) {
  const audio = concat(run.chunks, run.len);
  run.busy = true;
  run.sent = run.len;
  run.snap = run.len;
  run.sentAt = performance.now();
  worker.postMessage({ type: 'run', id: ++run.reqId, audio, final, opts: optsFor(run.method) }, [audio.buffer]);
}

function onModelResult(data) {
  if (!run) return;
  run.busy = false;
  run.steps.push(data.ms);
  const text = cleanTranscript(data.text);
  if (text && run.firstAt == null) run.firstAt = performance.now();
  if (data.final) {
    run.committed = joinText(run.committed, text);
    run.interim = '';
    run.chunks = dropFront(run.chunks, run.snap);
    run.len -= run.snap;
    run.sent = 0;
    run.heard = run.len > 0 && run.silentMs < (run.len / RATE) * 1000;
  } else run.interim = text;
  showText();
  if (run.stopping) finishModelStop();
  else pump();
}

function stopModel() {
  run.active = false;
  run.stopping = true;
  run.stopAt = performance.now();
  run.mic?.close();
  showLevel(0);
  finishModelStop();
}

function finishModelStop() {
  if (run.busy) return;
  if ((run.errors ?? 0) > 2) { done(); return; }
  if (run.heard && run.len > RATE * 0.2) {
    send(true);
    return;
  }
  run.interim = '';
  done();
}

// ---------- a browser speech run ----------

function startWeb() {
  run = newRun(method());
  run.base = '';
  run.local = $('local').checked && !$('local').disabled;
  const begin = () => {
    const rec = new SR();
    rec.lang = $('lang').value;
    rec.continuous = true;
    rec.interimResults = true;
    if (run.local) rec.processLocally = true;
    rec.onresult = (e) => {
      let fin = '';
      let int = '';
      for (let i = 0; i < e.results.length; i++) {
        const t = e.results[i][0].transcript.trim();
        if (e.results[i].isFinal) fin = joinText(fin, t);
        else int = joinText(int, t);
      }
      run.steps.push(0);
      if ((fin || int) && run.firstAt == null) run.firstAt = performance.now();
      run.committed = joinText(run.base, fin);
      run.interim = int;
      showText();
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      run.errors = (run.errors ?? 0) + 1;
      setStatus(`Speech error: ${e.error}${e.message ? ` (${e.message})` : ''}`, true);
      if (['not-allowed', 'service-not-allowed', 'language-not-supported', 'network'].includes(e.error)) run.active = false;
    };
    rec.onend = () => {
      run.base = run.committed;
      run.interim = '';
      if (run.active) {
        run.restarts = (run.restarts ?? 0) + 1;
        begin(); // browsers stop after a pause; carry on
      } else done();
    };
    run.rec = rec;
    rec.start();
  };
  begin();
}

function stopWeb() {
  run.active = false;
  run.stopAt = performance.now();
  run.rec?.stop();
}

// ---------- shared run handling ----------

function newRun(m) {
  return {
    method: m, active: true, startAt: performance.now(), firstAt: null, stopAt: null,
    chunks: [], len: 0, sent: 0, snap: 0, heard: false, silentMs: 0, busy: false, stopping: false, reqId: 0,
    committed: '', interim: '', steps: [],
  };
}

async function toggle() {
  if (run?.active) {
    $('go').disabled = true;
    $('go').textContent = 'Finishing…';
    if (run.method.kind === 'web') stopWeb();
    else stopModel();
    return;
  }
  const m = method();
  $('committed').textContent = '';
  $('interim').textContent = '';
  $('rateWrap').hidden = true;
  $('wordKey').hidden = true;
  ['sFirst', 'sStep', 'sFinal', 'sAcc'].forEach((id) => { $(id).textContent = '–'; });
  try {
    if (m.kind === 'web') startWeb();
    else await startModel(m);
  } catch (error) {
    run = null;
    setStatus(error?.name === 'NotAllowedError' ? 'Microphone access was refused. Allow it in the browser settings and try again.' : `Could not start: ${error.message ?? error}`, true);
    return;
  }
  $('go').textContent = 'Stop';
  $('go').classList.add('on');
  setStatus('Listening… read the passage, then press Stop.');
  tick();
}

function tick() {
  if (!run?.active) return;
  $('sElapsed').textContent = secs(performance.now() - run.startAt);
  if (run.firstAt) $('sFirst').textContent = secs(run.firstAt - run.startAt);
  const model = run.steps.filter((s) => s > 0);
  if (model.length) $('sStep').textContent = `${Math.round(avg(model))} ms`;
  requestAnimationFrame(tick);
}

function done() {
  const r = run;
  r.stopAt ??= performance.now();
  const finalMs = performance.now() - r.stopAt;
  const text = joinText(r.committed, r.interim);
  const steps = r.steps.filter((s) => s > 0);
  const wer = $('free').checked ? null : wordErrorRate($('passage').value, text);
  const isWeb = r.method.kind === 'web';
  const d = device();
  lastResult = {
    at: new Date().toISOString(),
    device: d.name, os: d.os, browser: d.browser,
    method: r.method.label,
    runsOn: isWeb ? (r.local ? 'on device' : 'browser service') : loaded?.device,
    loadS: isWeb ? null : round(loaded?.loadMs / 1000),
    talkS: round((r.stopAt - r.startAt) / 1000),
    firstWordsS: r.firstAt ? round((r.firstAt - r.startAt) / 1000) : null,
    updateMs: steps.length ? Math.round(avg(steps)) : null,
    slowestUpdateMs: steps.length ? Math.round(Math.max(...steps)) : null,
    stopToFinalS: round(finalMs / 1000),
    accuracyPct: wer == null ? null : Math.max(0, Math.round((1 - wer) * 100)),
    errors: r.errors ?? 0,
    rating: null, notes: '',
    transcript: text,
  };
  saveResult(lastResult);
  $('sFinal').textContent = secs(finalMs);
  $('sAcc').textContent = lastResult.accuracyPct == null ? '–' : `${lastResult.accuracyPct}%`;
  if (steps.length) $('sStep').textContent = `${lastResult.updateMs} ms`;
  if (wer == null) {
    $('committed').textContent = text;
    $('wordKey').hidden = true;
  } else showMarked($('passage').value, text);
  $('interim').textContent = '';
  $('go').textContent = 'Start';
  $('go').classList.remove('on');
  $('go').disabled = false;
  $('rateWrap').hidden = false;
  $('notes').value = '';
  renderFaces();
  setStatus('Saved. Rate it, then try another method.');
  run = null;
}

// After a scored test: each word marked right, close, wrong, missed or extra.
function showMarked(passage, text) {
  const esc = (v) => String(v ?? '').replace(/[<&"]/g, (c) => ({ '<': '&lt;', '&': '&amp;', '"': '&quot;' })[c]);
  const steps = alignWords(passage, text);
  $('committed').innerHTML = steps.map((st) => {
    if (st.type === 'right') return `<span class="w right">${esc(st.heard)}</span>`;
    if (st.type === 'missed') return `<span class="w missed" title="Not heard">${esc(st.expected)}</span>`;
    if (st.type === 'extra') return `<span class="w extra" title="Not in the passage">${esc(st.heard)}</span>`;
    return `<ruby class="w ${st.type}" title="Passage says: ${esc(st.expected)}">${esc(st.heard)}<rt>${esc(st.expected)}</rt></ruby>`;
  }).join(' ');
  const n = countWords(steps);
  $('wordCounts').textContent = `${n.right} right · ${n.close} close · ${n.wrong} wrong · ${n.missed} missed · ${n.extra} extra`;
  $('wordKey').hidden = false;
}

// ---------- results ----------

function readResults() {
  try { return JSON.parse(localStorage.getItem(RESULTS_KEY)) ?? []; } catch { return []; }
}

function saveResult(entry) {
  const all = readResults().filter((r) => r.at !== entry.at);
  all.push(entry);
  localStorage.setItem(RESULTS_KEY, JSON.stringify(all));
  renderResults();
}

const COLUMNS = [
  ['device', 'Device'], ['browser', 'Browser'], ['method', 'Method'], ['runsOn', 'Runs on'], ['loadS', 'Load s'],
  ['firstWordsS', 'First words s'], ['updateMs', 'Update ms'], ['slowestUpdateMs', 'Slowest ms'], ['stopToFinalS', 'Stop→final s'],
  ['accuracyPct', 'Right %'], ['rating', 'Feel'], ['notes', 'Notes'],
];

function renderResults() {
  const all = readResults().slice().reverse();
  if (!all.length) {
    $('results').innerHTML = '<tr><td>No runs yet.</td></tr>';
    return;
  }
  const esc = (v) => (v == null ? '' : String(v).replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;')));
  $('results').innerHTML = `<tr>${COLUMNS.map(([, h]) => `<th>${h}</th>`).join('')}</tr>`
    + all.map((r) => `<tr title="${esc(r.transcript).replace(/"/g, '&quot;')}">${COLUMNS.map(([k]) => `<td>${esc(k === 'rating' && r.rating ? FACES[r.rating - 1] : r[k])}</td>`).join('')}</tr>`).join('');
}

function resultsTsv() {
  const keys = [...COLUMNS.map(([k]) => k), 'talkS', 'errors', 'at', 'os', 'transcript'];
  const cell = (v) => (v == null ? '' : String(v).replace(/[\t\n]/g, ' '));
  return [keys.join('\t'), ...readResults().map((r) => keys.map((k) => cell(r[k])).join('\t'))].join('\n');
}

async function copyResults() {
  try {
    await navigator.clipboard.writeText(resultsTsv());
    setStatus('Results copied.');
  } catch {
    setStatus('Copy was blocked; use Download instead.', true);
  }
}

function downloadResults() {
  const blob = new Blob([JSON.stringify(readResults(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `voice-lab-${device().name.replace(/\W+/g, '-').toLowerCase()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function clearResults() {
  if (!confirm('Delete all results saved on this device?')) return;
  localStorage.removeItem(RESULTS_KEY);
  renderResults();
}

const FACES = ['😣 Bad', '😕 Meh', '😐 OK', '🙂 Good', '😄 Great'];

function renderFaces() {
  $('faces').innerHTML = FACES.map((f, i) => `<button data-rate="${i + 1}" class="${lastResult?.rating === i + 1 ? 'sel' : ''}">${f}</button>`).join('');
}

async function forgetModels() {
  const keys = await caches.keys();
  const ours = keys.filter((k) => k.startsWith('transformers'));
  await Promise.all(ours.map((k) => caches.delete(k)));
  loaded = null;
  setStatus(ours.length ? 'Downloaded models deleted.' : 'No downloaded models found.');
  await refreshMethod();
  await showInfo();
}

// ---------- small UI helpers ----------

function setStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').classList.toggle('err', isError);
}
function setBar(pct) { $('bar').style.width = `${Math.max(0, Math.min(100, pct ?? 0))}%`; }
function showLevel(rms) { $('level').firstElementChild.style.width = `${Math.min(100, rms * 600)}%`; }
function showText() {
  $('committed').textContent = run.committed;
  $('interim').textContent = run.interim;
}
function avg(xs) { return xs.reduce((a, b) => a + b, 0) / xs.length; }
function round(x) { return x == null || Number.isNaN(x) ? null : Math.round(x * 10) / 10; }
function secs(ms) { return `${(ms / 1000).toFixed(1)} s`; }

// ---------- start ----------

async function init() {
  fillMethods();
  $('passage').value = PASSAGE;
  $('deviceName').value = localStorage.getItem(DEVICE_KEY) ?? '';
  if (!navigator.language?.startsWith('en-GB')) $('lang').value = 'en-US';
  else $('lang').value = 'en-GB';
  $('deviceName').addEventListener('input', () => localStorage.setItem(DEVICE_KEY, $('deviceName').value));
  $('method').addEventListener('change', refreshMethod);
  $('backend').addEventListener('change', refreshMethod);
  $('lang').addEventListener('change', checkLocal);
  $('local').addEventListener('change', checkLocal);
  $('install').addEventListener('click', installLocal);
  $('load').addEventListener('click', loadModel);
  $('go').addEventListener('click', toggle);
  $('copy').addEventListener('click', copyResults);
  $('download').addEventListener('click', downloadResults);
  $('clear').addEventListener('click', clearResults);
  $('forget').addEventListener('click', forgetModels);
  $('faces').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rate]');
    if (!b || !lastResult) return;
    lastResult.rating = Number(b.dataset.rate);
    saveResult(lastResult);
    renderFaces();
  });
  $('notes').addEventListener('input', () => {
    if (!lastResult) return;
    lastResult.notes = $('notes').value;
    saveResult(lastResult);
  });
  renderResults();
  if (!window.isSecureContext) setStatus('The microphone only works over https or on localhost.', true);
  gpu = await detectGpu();
  await showInfo();
  await refreshMethod();
}

init();
