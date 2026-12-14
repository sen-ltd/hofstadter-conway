import { stream } from './hc.ts';

self.onmessage = (e: MessageEvent) => {
  const { N } = e.data as { N: number };
  const t0 = performance.now();
  let lastPost = t0;
  const r = stream(N, {
    K: 80,
    buckets: 64,
    onProgress: (n) => {
      const now = performance.now();
      if (now - lastPost > 100) {
        lastPost = now;
        self.postMessage({ kind: 'progress', n, N, ms: now - t0 });
      }
    },
  });
  self.postMessage({
    kind: 'done',
    N,
    ms: r.ms,
    aN: r.aN,
    storedBits: r.storedBits,
    maxRead: r.maxRead,
    lastGE: r.lastGE,
    octaves: r.octaves.map((o) => ({ m: o.m, maxR: o.maxR, argMaxR: o.argMaxR, aAtPow: o.aAtPow })),
  });
};
