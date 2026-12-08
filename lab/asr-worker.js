// Runs a speech model off the page's main thread so the page stays smooth.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';

env.allowLocalModels = false;

let asr = null;

self.onmessage = async ({ data }) => {
  if (data.type === 'load') {
    try {
      await asr?.dispose?.();
      asr = null;
      const t0 = performance.now();
      asr = await pipeline('automatic-speech-recognition', data.repo, {
        device: data.device,
        dtype: data.dtype,
        progress_callback: (p) => {
          if (p.status === 'progress_total') self.postMessage({ type: 'progress', progress: p.progress, loaded: p.loaded, total: p.total });
        },
      });
      const t1 = performance.now();
      await asr(new Float32Array(16000), data.opts); // first run compiles; time it apart
      self.postMessage({ type: 'ready', loadMs: t1 - t0, warmMs: performance.now() - t1 });
    } catch (error) {
      self.postMessage({ type: 'error', stage: 'load', message: String(error?.message ?? error) });
    }
    return;
  }
  if (data.type === 'run') {
    try {
      const t0 = performance.now();
      const out = await asr(data.audio, data.opts);
      self.postMessage({ type: 'result', id: data.id, text: out?.text ?? '', ms: performance.now() - t0, samples: data.audio.length, final: data.final });
    } catch (error) {
      self.postMessage({ type: 'error', stage: 'run', id: data.id, message: String(error?.message ?? error) });
    }
  }
};
