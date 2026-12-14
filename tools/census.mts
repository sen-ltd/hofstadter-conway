// Stream a(1..2^M) at one bit per term and write runs/census-<M>.json.
// Usage: node tools/census.mts <M> [K]
import { writeFileSync, mkdirSync } from 'node:fs';
import { stream } from '../src/hc.ts';

const M = Number(process.argv[2] ?? 30);
const K = Number(process.argv[3] ?? 80);
const N = 2 ** M;
const root = new URL('..', import.meta.url).pathname;
mkdirSync(`${root}runs`, { recursive: true });
const t0 = Date.now();
let last = 0;
console.log(`census M=${M} N=${N} K=${K} start ${new Date().toISOString()}`);
const r = stream(N, {
  K,
  buckets: 256,
  onProgress: (n) => {
    const now = Date.now();
    if (now - last > 30000) {
      last = now;
      const s = (now - t0) / 1000;
      console.log(`  n=${n} (${((100 * n) / N).toFixed(1)}%) ${s.toFixed(0)} s, ${((s * 1e9) / n).toFixed(1)} ns/term`);
    }
  },
});
const out = { M, K, node: process.version, finishedAt: new Date().toISOString(), ...r };
writeFileSync(`${root}runs/census-${M}.json`, JSON.stringify(out));
console.log(`done M=${M}: a(N)=${r.aN} in ${(r.ms / 1000).toFixed(1)} s (${((r.ms * 1e6) / N).toFixed(2)} ns/term), stored ${r.storedBits} bits, max read ${r.maxRead}`);
for (const o of r.octaves) console.log(`octave ${o.m}: maxE=${o.maxE}@${o.argMaxE} maxR=${o.maxR.toFixed(6)}@${o.argMaxR} minEInner=${o.minEInner} runStart=${o.runStart} endsAtPow=${o.runEndsAtPow}`);
console.log('lastGE', r.lastGE.slice(2).join(','));
