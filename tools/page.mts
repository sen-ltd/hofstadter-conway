// Slice the biggest runs/census-<M>.json + runs/verify.json into runs/page.json for the page.
// Usage: node tools/page.mts
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const file = [36, 35, 34, 33, 32, 30].map((m) => `${root}runs/census-${m}.json`).find(existsSync);
if (!file) throw new Error('no census');
const C = JSON.parse(readFileSync(file, 'utf8'));
const V = JSON.parse(readFileSync(`${root}runs/verify.json`, 'utf8'));
const r6 = (x: number) => Math.round(x * 1e6) / 1e6;

type O = {
  m: number;
  lo: number;
  hi: number;
  maxE: number;
  argMaxE: number;
  maxR: number;
  argMaxR: number;
  minEInner: number;
  aAtPow: number;
  runStart: number;
  runEndsAtPow: boolean;
  curve: number[];
};
// full octaves only (the last "octave" of a 2^M run is the single point n = 2^M)
const full: O[] = C.octaves.filter((o: O) => o.hi === 2 * o.lo - 1);
const lastFull = full[full.length - 1];
const octaves = full.map((o) => ({
  m: o.m,
  maxE: o.maxE,
  argMaxE: o.argMaxE,
  maxR: o.maxR,
  argMaxR: o.argMaxR,
  // where the peak sits inside the octave, 0..1
  peakAt: r6((o.argMaxR - o.lo) / o.lo),
  minEInner: o.minEInner,
  aAtPow: o.aAtPow,
  runStart: o.runStart,
  runEndsAtPow: o.runEndsAtPow,
  curve: o.m >= 4 ? o.curve.map(r6) : [],
}));
const fromTwo = full.filter((o) => o.m >= 2);
const decreasing = fromTwo.slice(1).every((o, i) => o.maxR < fromTwo[i].maxR);

// epsilon = 1/k table: settled when the last full octave stays below 1/k
const oeis = new Map<number, number>(V.a095899.map((r: { k: number; oeis: number }) => [r.k, r.oeis]));
const eps = [];
for (let k = 2; k <= C.K; k++) {
  const last = C.lastGE[k];
  const settled = lastFull.maxR < 1 / k;
  eps.push({ k, last, lastGT: C.lastGT[k], settled, oeis: oeis.get(k) ?? null });
}
const settledUpTo = Math.max(...eps.filter((e) => e.settled).map((e) => e.k));

const powCheck = full.filter((o) => o.m >= 2);
const forgues = {
  aAtPow: powCheck.every((o) => o.aAtPow === 2 ** (o.m - 1)),
  runs: powCheck.every((o) => o.runStart === 2 ** o.m - o.m + 1 && o.runEndsAtPow),
  positive: powCheck.every((o) => o.minEInner > 0),
  upTo: C.N,
  finalA: C.aN,
};
const checkpoints = C.checkpoints.filter((c: { n: number }) => c.n >= 10 && Math.log10(c.n) % 1 === 0);

const out = {
  M: C.M,
  N: C.N,
  seconds: C.ms / 1000,
  nsPerTerm: (C.ms * 1e6) / C.N,
  storedBits: C.storedBits,
  maxRead: C.maxRead,
  aN: C.aN,
  octaves,
  decreasing,
  eps,
  settledUpTo,
  forgues,
  checkpoints,
  verify: { L: V.L, rows: V.rows, engineAgrees: V.engineAgrees, a095899: V.a095899 },
};
writeFileSync(`${root}runs/page.json`, JSON.stringify(out));
console.log(`page.json from M=${C.M}: ${octaves.length} octaves, settled k <= ${settledUpTo}, decreasing=${decreasing}`);
console.log(octaves.map((o) => `${o.m}: maxR=${o.maxR.toFixed(6)} @${o.argMaxR} (${o.peakAt.toFixed(4)})  ·sqrt(m)=${(o.maxR * Math.sqrt(o.m)).toFixed(4)} ·m=${(o.maxR * o.m).toFixed(4)}`).join('\n'));
console.log(eps.map((e) => `${e.k}:${e.last}${e.settled ? '' : '?'}${e.oeis !== null && e.oeis !== e.last ? `(OEIS ${e.oeis})` : ''}`).join(' '));
