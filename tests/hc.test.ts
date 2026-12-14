import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { reference, stream, violates } from '../src/hc.ts';

const bfile = (id: string): [number, number][] =>
  readFileSync(new URL(`../ref/b${id}.txt`, import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => l.trim() && !l.startsWith('#'))
    .map((l) => l.trim().split(/\s+/).map(Number) as [number, number]);

const REF = reference(1 << 20);

describe('reference', () => {
  it('starts like OEIS A004001', () => {
    expect([...REF.slice(1, 33)]).toEqual([
      1, 1, 2, 2, 3, 4, 4, 4, 5, 6, 7, 7, 8, 8, 8, 8, 9, 10, 11, 12, 12, 13, 14, 14, 15, 15, 15, 16, 16, 16, 16, 16,
    ]);
  });

  it('matches the A004001 b-file (10,000 terms)', () => {
    for (const [n, v] of bfile('004001')) expect(REF[n]).toBe(v);
  });

  it('steps are 0 or 1 and a(n) >= n/2', () => {
    for (let n = 2; n < REF.length; n++) {
      const d = REF[n] - REF[n - 1];
      expect(d === 0 || d === 1).toBe(true);
    }
    for (let n = 1; n < REF.length; n++) expect(2 * REF[n] >= n).toBe(true);
  });

  it('d(n+1) = d(n) ? d(p+1) : d(q+1) with p = a(n-1), q = n - a(n-1)', () => {
    const d = (i: number) => REF[i] - REF[i - 1];
    for (let n = 3; n < REF.length - 1; n++) {
      const p = REF[n - 1];
      const q = n - REF[n - 1];
      expect(p + q).toBe(n);
      expect(d(n + 1)).toBe(d(n) ? d(p + 1) : d(q + 1));
    }
  });
});

describe('stream (one bit per term)', () => {
  const N = 1 << 20;
  const extra = Array.from({ length: 200 }, (_, i) => 4 + Math.floor(((i * 2654435761) % 1000003) * (N / 1000003)));
  const S = stream(N, { checkpoints: extra, K: 64 });

  it('agrees with the array at every checkpoint', () => {
    expect(S.checkpoints.length).toBeGreaterThan(200);
    for (const c of S.checkpoints) expect(c.a).toBe(REF[c.n]);
    expect(S.aN).toBe(REF[N]);
  });

  it('octave maxima and minima agree with a brute-force scan', () => {
    for (const o of S.octaves.filter((o) => o.m >= 2 && o.hi > o.lo)) {
      let maxE = -1;
      let argMaxE = 0;
      let minE = Infinity;
      let bestR = -1;
      for (let n = o.lo; n <= o.hi; n++) {
        const e = 2 * REF[n] - n;
        if (e > maxE) [maxE, argMaxE] = [e, n];
        if (n > o.lo && e < minE) minE = e;
        if (e / n > bestR) bestR = e / n;
      }
      expect([o.maxE, o.argMaxE, o.minEInner]).toEqual([maxE, argMaxE, minE]);
      expect(o.maxR).toBeCloseTo(bestR / 2, 12);
      expect(o.curve.length).toBe(Math.min(256, o.lo));
      expect(Math.max(...o.curve)).toBeCloseTo(maxE / o.lo, 12);
    }
  });

  it('epsilon = 1/k tables agree with a brute-force scan', () => {
    const ge = new Array(65).fill(0);
    const gt = new Array(65).fill(0);
    for (let n = 1; n <= N; n++) {
      for (let k = 2; k <= 64; k++) {
        if (violates(REF[n], n, k)) ge[k] = n;
        if (k * (2 * REF[n] - n) > 2 * n) gt[k] = n;
      }
    }
    expect(S.lastGE.slice(2)).toEqual(ge.slice(2));
    expect(S.lastGT.slice(2)).toEqual(gt.slice(2));
  });

  it("Conway's challenge: the last n with |a(n)/n - 1/2| >= 1/20 is 1489 (Mallows)", () => {
    expect(S.lastGE[20]).toBe(1489);
    expect(violates(REF[1489], 1489, 20)).toBe(true);
  });

  it('A095899 terms for k = 2..30 match', () => {
    const b = bfile('095899').filter(([i]) => i + 1 <= 30);
    for (const [i, v] of b) expect(S.lastGE[i + 1]).toBe(v);
  });

  it("Forgues' conjectures hold: a(2^m) = 2^(m-1) exactly m times, ending at 2^m, and e(n) > 0 elsewhere", () => {
    for (const o of S.octaves.filter((o) => o.m >= 2 && o.lo + 1 <= o.hi)) {
      expect(o.aAtPow).toBe(2 ** (o.m - 1));
      expect(o.runStart).toBe(2 ** o.m - o.m + 1);
      expect(o.runEndsAtPow).toBe(true);
      expect(o.minEInner).toBeGreaterThan(0);
    }
  });

  it('keeps only about 0.55 N bits and reads back fewer than that', () => {
    expect(S.storedBits).toBeLessThan(0.56 * N + 2048);
    expect(S.maxRead).toBeLessThan(0.53 * N);
    expect(S.maxRead).toBeGreaterThanOrEqual(N / 2);
  });

  it('refuses to read past the store instead of returning garbage', () => {
    expect(() => stream(1 << 16, { storeBits: 1 << 14 })).toThrow(/beyond/);
  });

  it('gives the same answer for any bucket count', () => {
    const T = stream(1 << 16, { buckets: 7, K: 64 });
    const U = stream(1 << 16, { buckets: 256, K: 64 });
    expect(T.aN).toBe(U.aN);
    expect(T.lastGE).toEqual(U.lastGE);
    expect(T.octaves.map((o) => [o.maxE, o.argMaxE, o.minEInner])).toEqual(U.octaves.map((o) => [o.maxE, o.argMaxE, o.minEInner]));
  });

  it('works for N that is not a power of two', () => {
    const T = stream(1_000_003, { checkpoints: [999_999] });
    expect(T.aN).toBe(REF[1_000_003]);
    expect(T.checkpoints.find((c) => c.n === 999_999)!.a).toBe(REF[999_999]);
  });
});
