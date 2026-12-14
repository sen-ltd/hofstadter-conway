// The Hofstadter-Conway $10,000 sequence (OEIS A004001):
//   a(1) = a(2) = 1,   a(n) = a(a(n-1)) + a(n - a(n-1))   for n >= 3.
//
// It looks like it needs random access to every earlier term, but it does not.
// Write p = a(n-1) and q = n - a(n-1) (so p + q = n). The difference
// d(n) = a(n) - a(n-1) is always 0 or 1, so going from n to n+1 exactly one of
// p, q moves forward by one:
//   d(n) = 1  ->  p grows by 1,  a(p) grows by d(p)
//   d(n) = 0  ->  q grows by 1,  a(q) grows by d(q)
// and therefore
//   d(n+1) = d(n) ? d(++p) : d(++q).
// The whole recursion is two forward-only read cursors over its own difference
// bits. One bit per term is all the memory it needs, and only the first half of
// the bits is ever read again, so N terms cost about N/2 bits of storage.

/** Straight array version, a[0] = 0 and a[1..N]. For tests and small tables. */
export function reference(N: number): Uint32Array {
  const a = new Uint32Array(N + 1);
  if (N >= 1) a[1] = 1;
  if (N >= 2) a[2] = 1;
  for (let n = 3; n <= N; n++) a[n] = a[a[n - 1]] + a[n - a[n - 1]];
  return a;
}

/** Stats for one contiguous range of n. e(n) = 2a(n) - n, the "excess" (A004074). */
export interface RangeStats {
  lo: number;
  hi: number;
  maxE: number; // max e(n)
  argMaxE: number; // first n reaching it
  maxRe: number; // e and n of the largest e(n)/n = 2(a(n)/n - 1/2)
  maxRn: number;
  minE: number; // min e(n)
  argMinE: number;
  ones: number; // number of n with d(n) = 1
}

export interface Octave {
  m: number; // 2^m <= n < 2^(m+1)
  lo: number;
  hi: number; // inclusive, < 2^(m+1) only for the last (partial) octave
  aAtPow: number; // a(2^m)
  runStart: number; // first n of the run of equal values that contains 2^m
  runEndsAtPow: boolean; // d(2^m + 1) = 1, i.e. the run stops exactly at 2^m (Forgues)
  maxE: number;
  argMaxE: number;
  maxR: number; // max over the octave of a(n)/n - 1/2
  argMaxR: number;
  minEInner: number; // min e(n) for 2^m < n <= hi (conjectured > 0)
  argMinEInner: number;
  curve: number[]; // bucket maxima of e(n) / 2^m
}

export interface StreamResult {
  N: number;
  aN: number;
  octaves: Octave[];
  /** lastGE[k] = last n <= N with a(n)/n - 1/2 >= 1/k (0 if none), k = 2..K */
  lastGE: number[];
  /** lastGT[k] = last n <= N with a(n)/n - 1/2 > 1/k */
  lastGT: number[];
  checkpoints: { n: number; a: number }[];
  storedBits: number;
  maxRead: number; // largest bit index read back
  ms: number;
}

export interface StreamOptions {
  K?: number; // largest k for the epsilon = 1/k table (default 64)
  buckets?: number; // curve resolution per octave (default 256)
  storeBits?: number; // bits to keep; default 0.55 N + 1024
  checkpoints?: number[]; // extra n where a(n) is recorded
  onProgress?: (n: number, N: number) => void;
}

/** Engine state carried between ranges. All indices are plain JS numbers (exact below 2^53). */
interface State {
  n: number; // last computed index
  a: number; // a(n)
  d: number; // d(n)
  p: number; // read cursor 1 (bit index last read), p = a(n-1)
  q: number; // read cursor 2, q = n - a(n-1)
  z: number; // number of trailing d = 0 steps, so the current run starts at n - z
  words: Uint32Array;
  W: number; // words.length
  maxRead: number;
  K: number;
  geK: Float64Array; // geK[k] = last n with ceil(2n/e) = k
  gtK: Float64Array; // gtK[k] = last n with floor(2n/e)+1 = k
}

class StoreTooSmall extends Error {}

/** Advance from st.n to hi (inclusive) and return the stats of (st.n, hi]. */
function advance(st: State, hi: number): RangeStats {
  const words = st.words;
  const W = st.W;
  const K = st.K;
  const geK = st.geK;
  const gtK = st.gtK;
  let n = st.n;
  let a = st.a;
  let d = st.d;
  let p = st.p;
  let q = st.q;
  let z = st.z;
  let nw = Math.floor(n / 32);
  const lo = n + 1;
  let maxE = -Infinity;
  let argMaxE = 0;
  let maxRe = -1;
  let maxRn = 1;
  let minE = Infinity;
  let argMinE = 0;
  let ones = 0;
  while (n < hi) {
    n++;
    // d ? ++p : ++q  -- written so V8 emits selects, not unpredictable branches
    p += d;
    q += 1 - d;
    const c = d ? p : q;
    const cw = Math.floor(c / 32);
    if (cw >= W) throw new StoreTooSmall(`read cursor ${c} beyond ${W * 32} stored bits`);
    d = (words[cw] >>> (c & 31)) & 1;
    // n & 31 is exact for any integer n < 2^53 (ToInt32 wraps mod 2^32)
    const nb = n & 31;
    if (nb === 0) nw++;
    a += d;
    ones += d;
    if (nw < W) words[nw] |= d << nb;
    z = (z + 1) * (1 - d); // zeros since the last step up, no branch
    const e = 2 * a - n;
    if (e > maxE) {
      maxE = e;
      argMaxE = n;
    }
    if (e < minE) {
      minE = e;
      argMinE = n;
    }
    if (e * maxRn > maxRe * n) {
      maxRe = e;
      maxRn = n;
    }
    if (e * K >= 2 * n) {
      // smallest k with k*e >= 2n, and smallest k with k*e > 2n
      const t = (2 * n) / e;
      const kge = Math.ceil(t);
      geK[kge] = n;
      const kgt = Math.floor(t) + 1;
      if (kgt <= K) gtK[kgt] = n;
    }
  }
  st.n = n;
  st.a = a;
  st.d = d;
  st.p = p;
  st.q = q;
  st.z = z;
  st.maxRead = Math.max(p, q);
  return { lo, hi, maxE, argMaxE, maxRe, maxRn, minE, argMinE, ones };
}

/** Stream a(1..N) with one stored bit per term (only the first ~N/2 bits are kept). */
export function stream(N: number, opts: StreamOptions = {}): StreamResult {
  if (!Number.isInteger(N) || N < 4) throw new Error('N must be an integer >= 4');
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const K = opts.K ?? 64;
  const B = opts.buckets ?? 256;
  const storeBits = Math.min(N + 64, opts.storeBits ?? Math.ceil(0.55 * N) + 1024);
  const W = Math.ceil(storeBits / 32);
  const words = new Uint32Array(W);
  // d(1) := 0 (never read), d(2) = 0, d(3) = 1
  words[0] = 1 << 3;
  const st: State = {
    n: 3,
    a: 2,
    d: 1,
    p: 1, // a(2)
    q: 2, // 3 - a(2)
    z: 0,
    words,
    W,
    maxRead: 2,
    K,
    geK: new Float64Array(K + 2),
    gtK: new Float64Array(K + 2),
  };
  // n = 1, 2, 3 by hand: e = 1, 0, 1
  const small = [0, 1, 1, 2];
  for (let n = 1; n <= 3; n++) {
    const e = 2 * small[n] - n;
    if (e > 0 && e * K >= 2 * n) {
      st.geK[Math.ceil((2 * n) / e)] = n;
      const kgt = Math.floor((2 * n) / e) + 1;
      if (kgt <= K) st.gtK[kgt] = n;
    }
  }

  const cps = new Set<number>([1, 2, 3, N]);
  for (const c of opts.checkpoints ?? []) if (c >= 1 && c <= N) cps.add(c);
  for (let x = 10; x <= N; x *= 10) cps.add(x);
  for (let x = 1; x <= N; x *= 2) {
    cps.add(x);
    if (x + 1 <= N) cps.add(x + 1);
  }
  const cpSorted = [...cps].sort((x, y) => x - y);
  const checkpoints: { n: number; a: number }[] = [];
  for (const c of cpSorted) if (c <= 3) checkpoints.push({ n: c, a: small[c] });
  let cpi = cpSorted.findIndex((c) => c > 3);
  if (cpi < 0) cpi = cpSorted.length;

  const merge = (acc: RangeStats | null, r: RangeStats): RangeStats => {
    if (!acc) return { ...r };
    if (r.maxE > acc.maxE) {
      acc.maxE = r.maxE;
      acc.argMaxE = r.argMaxE;
    }
    if (r.minE < acc.minE) {
      acc.minE = r.minE;
      acc.argMinE = r.argMinE;
    }
    if (r.maxRe * acc.maxRn > acc.maxRe * r.maxRn) {
      acc.maxRe = r.maxRe;
      acc.maxRn = r.maxRn;
    }
    acc.ones += r.ones;
    acc.hi = r.hi;
    return acc;
  };
  // advance to hi, recording checkpoints that fall inside
  const run = (hi: number): RangeStats => {
    let acc: RangeStats | null = null;
    while (cpi < cpSorted.length && cpSorted[cpi] <= hi) {
      const c = cpSorted[cpi++];
      if (c > st.n) acc = merge(acc, advance(st, c));
      checkpoints.push({ n: c, a: st.a });
    }
    if (hi > st.n) acc = merge(acc, advance(st, hi));
    return acc!;
  };

  const octaves: Octave[] = [];
  // octaves 0 and 1 (n = 1..3) by hand
  octaves.push({ m: 0, lo: 1, hi: 1, aAtPow: 1, runStart: 1, runEndsAtPow: false, maxE: 1, argMaxE: 1, maxR: 0.5, argMaxR: 1, minEInner: NaN, argMinEInner: 0, curve: [1] });
  octaves.push({ m: 1, lo: 2, hi: 3, aAtPow: 1, runStart: 1, runEndsAtPow: true, maxE: 1, argMaxE: 3, maxR: 1 / 6, argMaxR: 3, minEInner: 1, argMinEInner: 3, curve: [0, 0.5] });
  for (let m = 2; 2 ** m <= N; m++) {
    const lo = 2 ** m;
    const hi = Math.min(N, 2 ** (m + 1) - 1);
    // n = 2^m alone, then the inside of the octave bucket by bucket
    const head = run(lo);
    const aAtPow = st.a;
    const runStart = st.n - st.z;
    let inner: RangeStats | null = null;
    // curve: bucket maxima of e(n)/2^m; bucket 0 also holds n = 2^m
    const curve: number[] = [];
    const nb = Math.min(B, lo);
    for (let b = 0; b < nb; b++) {
      const bhi = Math.min(hi, lo + Math.floor(((b + 1) * lo) / nb) - 1);
      let bmax = b === 0 ? head.maxE : -Infinity;
      if (bhi > st.n) {
        const r = run(bhi);
        bmax = Math.max(bmax, r.maxE);
        inner = merge(inner, r);
        opts.onProgress?.(st.n, N);
      }
      curve.push(bmax / lo);
      if (bhi >= hi) break;
    }
    const after = checkpoints.find((c) => c.n === lo + 1);
    const runEndsAtPow = after !== undefined && after.a === aAtPow + 1;
    const all = inner ? merge({ ...head }, inner) : head;
    octaves.push({
      m,
      lo,
      hi,
      aAtPow,
      runStart,
      runEndsAtPow,
      maxE: all.maxE,
      argMaxE: all.argMaxE,
      maxR: all.maxRe / all.maxRn / 2,
      argMaxR: all.maxRn,
      minEInner: inner ? inner.minE : NaN,
      argMinEInner: inner ? inner.argMinE : 0,
      curve,
    });
    if (hi >= N) break;
  }

  const lastGE: number[] = new Array(K + 1).fill(0);
  const lastGT: number[] = new Array(K + 1).fill(0);
  let g = 0;
  let h = 0;
  for (let k = 2; k <= K; k++) {
    g = Math.max(g, st.geK[k]);
    h = Math.max(h, st.gtK[k]);
    lastGE[k] = g;
    lastGT[k] = h;
  }
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { N, aN: st.a, octaves, lastGE, lastGT, checkpoints, storedBits: W * 32, maxRead: st.maxRead, ms: t1 - t0 };
}

/** a(n)/n - 1/2 >= 1/k ? helper for tables */
export function violates(a: number, n: number, k: number): boolean {
  return k * (2 * a - n) >= 2 * n;
}
