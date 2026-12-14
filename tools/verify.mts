// Recheck OEIS b-files and A095899 against a plain array computation (no bit tricks),
// and cross-check the streaming engine. Writes runs/verify.json.
// Usage: node tools/verify.mts [log2 of array size, default 26]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { reference, stream } from '../src/hc.ts';

const root = new URL('..', import.meta.url).pathname;
const L = Number(process.argv[2] ?? 26);
const NR = 2 ** L;
const t0 = Date.now();
const a = reference(NR);
console.log(`reference a(1..2^${L}) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

const bfile = (id: string): [number, number][] =>
  readFileSync(`${root}ref/b${id}.txt`, 'utf8')
    .split('\n')
    .filter((l) => l.trim() && !l.startsWith('#'))
    .map((l) => l.trim().split(/\s+/).map(Number) as [number, number]);

// derived tables from the plain array, up to value / index limits that are certainly complete
const VMAX = NR / 2 - 1; // every value <= VMAX has all its occurrences inside 1..NR
const count = new Uint32Array(VMAX + 2);
const first = new Float64Array(VMAX + 2);
for (let n = 1; n <= NR; n++) {
  const v = a[n];
  if (v <= VMAX) {
    if (count[v] === 0) first[v] = n;
    count[v]++;
  }
}
const repeated: number[] = [];
const once: number[] = [];
for (let v = 1; v <= VMAX && (repeated.length < 20000 || once.length < 20000); v++) {
  if (count[v] >= 2) repeated.push(v);
  else if (count[v] === 1) once.push(v);
}

type Row = { id: string; name: string; terms: number; range: string; match: number; diff: string[] };
const rows: Row[] = [];
const check = (id: string, name: string, f: (n: number) => number | undefined) => {
  const b = bfile(id);
  const diff: string[] = [];
  let match = 0;
  for (const [n, v] of b) {
    const ours = f(n);
    if (ours === v) match++;
    else if (diff.length < 5) diff.push(`n=${n}: OEIS ${v}, ours ${ours}`);
  }
  rows.push({ id: `A${id}`, name, terms: b.length, range: `${b[0][0]}..${b[b.length - 1][0]}`, match, diff });
  console.log(`A${id} ${name}: ${match}/${b.length}${diff.length ? '  ' + diff.join('; ') : ''}`);
};
check('004001', 'a(n)', (n) => a[n]);
check('004074', '2a(n) - n', (n) => 2 * a[n] - n);
check('093879', 'a(n+1) - a(n)', (n) => a[n + 1] - a[n]);
check('249071', 'a(2n) - n', (n) => a[2 * n] - n);
check('051135', 'how many times n occurs', (n) => count[n]);
check('188163', 'first m with a(m) = n', (n) => first[n]);
check('087686', 'values that occur more than once', (n) => repeated[n - 1]);
check('088359', 'values that occur exactly once', (n) => once[n - 1]);

// A095899: k -> last n with a(n)/n - 1/2 >= 1/k (offset: b-file index i is k = i + 1)
const K = 80;
const lastGE = new Array(K + 1).fill(0);
const lastGT = new Array(K + 1).fill(0);
for (let n = 1; n <= NR; n++) {
  const e = 2 * a[n] - n;
  if (e <= 0) continue;
  for (let k = 2; k <= K; k++) {
    if (k * e >= 2 * n) lastGE[k] = n;
    if (k * e > 2 * n) lastGT[k] = n;
  }
}
// engine at the same size must agree exactly
const s = stream(NR, { K });
const engineAgrees = s.aN === a[NR] && s.lastGE.every((v, k) => k < 2 || v === lastGE[k]) && s.lastGT.every((v, k) => k < 2 || v === lastGT[k]);
console.log(`engine vs array at 2^${L}: ${engineAgrees ? 'identical' : 'DIFFERENT'}`);
let cpAgree = 0;
for (const c of s.checkpoints) if (a[c.n] === c.a) cpAgree++;

// the biggest census on disk gives the long-range answers
const censusFiles = [36, 35, 34, 33, 32, 30].map((m) => `${root}runs/census-${m}.json`).filter(existsSync);
const C = censusFiles.length ? JSON.parse(readFileSync(censusFiles[0], 'utf8')) : null;
const b95 = bfile('095899');
const a095899 = b95.map(([i, v]) => {
  const k = i + 1;
  const arrayLast = lastGE[k];
  const censusLast = C ? C.lastGE[k] : null;
  const ours = censusLast ?? arrayLast;
  // a witness that the OEIS value is not the last violation, checked on the plain array when it fits
  let witness: string | null = null;
  if (ours !== v && ours <= NR) {
    const n = ours;
    witness = `a(${n}) = ${a[n]}: ${k}·(2·${a[n]} − ${n}) = ${k * (2 * a[n] - n)} ≥ ${2 * n}`;
  }
  return { k, oeis: v, ours, match: ours === v, witness };
});
const firstBad = a095899.find((r) => !r.match);
console.log(`A095899: ${a095899.filter((r) => r.match).length}/${a095899.length} match; first difference ${firstBad ? `k=${firstBad.k}: OEIS ${firstBad.oeis}, ours ${firstBad.ours}` : 'none'}`);
for (const r of a095899.filter((r) => !r.match)) console.log(`  k=${r.k}: OEIS ${r.oeis} vs ${r.ours}  ${r.witness ?? ''}`);

// is the OEIS value itself a violation? (it should be, being "last")
const oeisValuesViolate = a095899.map((r) => {
  const n = r.oeis;
  return n <= NR ? r.k * (2 * a[n] - n) >= 2 * n : null;
});

writeFileSync(
  `${root}runs/verify.json`,
  JSON.stringify(
    {
      L,
      NR,
      rows,
      engineAgrees,
      checkpointsAgree: `${cpAgree}/${s.checkpoints.length}`,
      census: C ? { M: C.M, N: C.N } : null,
      a095899,
      oeisValuesViolate,
      lastGEarray: lastGE,
      lastGTarray: lastGT,
    },
    null,
    1,
  ),
);
console.log(`verify done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
