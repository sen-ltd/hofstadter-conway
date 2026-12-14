# Conway's $10,000 sequence at one bit per term

**a(1) = a(2) = 1, a(n) = a(a(n−1)) + a(n − a(n−1))** (OEIS A004001): 1, 1, 2, 2, 3, 4, 4, 4, 5, 6, 7, 7, 8, …

At a Bell Labs colloquium on 15 July 1988 John Conway said that a(n)/n → 1/2, offered $100 for any n₀ with
|a(n)/n − 1/2| < 1/20 for all n ≥ n₀, and $10,000 for the smallest one (he later said he meant $1,000). Colin
Mallows claimed it: the last n that misses 1/20 is **1489**.

This repo streams the sequence at **one stored bit per term**, because both lookups in the recursion only ever move
forward: **2^36 = 68,719,476,736 terms in 33 min on one Node thread with 4.4 GiB of bits**, and up to 2^28 in the
browser. Then it rechecks Mallows' number, the whole ε = 1/k table (OEIS A095899) and eight more OEIS b-files.

![screenshot](assets/screenshot.png)

Demo: https://sen.ltd/portfolio/hofstadter-conway/

## Results

- **Mallows' 1489 holds.** The last n with a(n)/n − 1/2 ≥ 1/20 is 1489, so n₀ = 1490. (a(n) ≥ n/2 always, so
  the absolute value never matters.)
- **The ε = 1/k table (OEIS A095899) is wrong from k = 31 on.** k = 2..30 match. For k = 31..36 OEIS lists 207,115,
  411,023, 826,893, 1,642,957, 3,308,167 and 6,574,193; the last violations are **1,516,779, 3,049,675, 11,753,442,
  23,388,120, 48,758,814 and 98,834,364**. Each of ours is a witness checked on a plain array of 2^27 terms (e.g.
  a(1516779) = 807318 and 31·(2·807318 − 1516779) = 3,033,567 ≥ 2·1516779 = 3,033,558). The OEIS values are
  violations too, just not the last ones; each sits just below 2^18, 2^19, …, 2^23, which looks like a search that
  stopped at a power of two.
- **New terms k = 37..41**: 376,382,056 · 781,838,221 · 3,043,795,533 · 6,083,008,742 · 24,178,839,277. These are
  final if the octave peaks keep falling (they fall strictly for every octave from 2^2 to 2^35). For k = 42 the
  octave 2^35 still reaches 1/42, so the answer is beyond 2^36.
- **A tie at k = 36.** a(98834364) = 52162581 gives a(n)/n − 1/2 = exactly 1/36. With "≥" (Conway's wording) the
  answer is 98,834,364; with ">" it would be 98,834,363. The same kind of tie decides k = 2, 6, 10, 11, 13, 14, 15, 18, 22 and 37.
- **The peaks fall like 1/√(log n).** The largest a(n)/n − 1/2 inside each octave 2^m ≤ n < 2^(m+1) times √m levels
  off at **0.143** (0.1440 at m = 28, 0.1426 at m = 35). If that continues, ε = 1/50 would first hold for good near
  2^51 — an extrapolation, not a result. The peak alternates between about 0.38 and 0.41 of the way through the
  octave for even and odd m.
- **Forgues' conjectures hold to 2^36**: a(2^m) = 2^(m−1); the value 2^(m−1) occurs exactly m times, at
  n = 2^m − m + 1 … 2^m; and a(n) = n/2 only at powers of 2 (the minimum of 2a(n) − n inside every octave is 1).
- **8 OEIS b-files, 92,767 values, all match**: A004001, A004074, A093879, A249071, A051135, A188163, A087686, A088359.

| octave m | peak of a(n)/n − 1/2 | at n | peak·√m |
|---|---|---|---|
| 10 | 0.050101 | 1,487 | 0.1584 |
| 15 | 0.038784 | 45,083 | 0.1502 |
| 20 | 0.032677 | 1,423,078 | 0.1461 |
| 25 | 0.028972 | 46,704,206 | 0.1449 |
| 30 | 0.026222 | 1,479,001,712 | 0.1436 |
| 35 | 0.024110 | 48,395,751,158 | 0.1426 |

## How it works

Put p = a(n−1) and q = n − a(n−1). Steps d(n) = a(n) − a(n−1) are always 0 or 1, and p + q = n, so going from n to
n+1 exactly one of p, q moves forward by one: p if d(n) = 1, q if d(n) = 0. Hence

```
d(n+1) = d(n) ? d(p+1) : d(q+1)
```

The difference bits are their own difference bits re-read through two forward-only cursors. a(n) is a counter, the
store is one bit per term, and the cursors never look past about n/2 + a little, so N terms need about **0.55·N
bits**. See `src/hc.ts`; the inner loop has no unpredictable branch (one `if (d)` costs several ns per term, since d
is close to a coin flip).

| approach | 2^28 terms | 2^30 terms | 2^36 terms |
|---|---|---|---|
| `Uint32Array(N+1)` | 3.4 s, 1,024 MiB | 10.5 s, 4,096 MiB | 256 GiB (and values pass 32 bits) |
| difference bits + two cursors | 8.6 s, 18 MiB | 18.7 s, 70 MiB | 33 min, 4.4 GiB |

(The bit version's times include all the statistics: octave extremes, buckets for the plots, the ε = 1/k table.)

## Run

```sh
npm ci
npm test                 # 14 tests: engine vs plain array, octave stats, ε table, Mallows, Forgues
npm run dev              # the page
node tools/census.mts 30 # stream 2^30 terms -> runs/census-30.json (2^36 needs ~5 GB and ~30 min)
node tools/verify.mts 27 # OEIS b-files + A095899 against a plain array of 2^27 terms
node tools/page.mts      # slice runs/*.json into runs/page.json for the page
```

`runs/census-36.json` and `runs/verify.json` are the data behind the page. `ref/` holds the OEIS b-files used.

## Files

- `src/hc.ts` — the bit-stream engine (`stream`) and the plain array (`reference`)
- `src/main.ts`, `src/worker.ts` — the page; the worker runs the same engine
- `tools/census.mts`, `tools/verify.mts`, `tools/page.mts` — the Node runs
- `tests/hc.test.ts` — vitest

## References

- C. L. Mallows, *Conway's challenge sequence*, Amer. Math. Monthly 98 (1991) 5–20.
- T. Kubo and R. Vakil, *On Conway's recursive sequence*, Discrete Math. 152 (1996) 225–252.
- D. Newman, Problem E3274, Amer. Math. Monthly 95 (1988) 555.
- N. J. A. Sloane, comments and scanned notes in OEIS A004001.
- OEIS A004001, A004074, A093879, A249071, A051135, A188163, A087686, A088359, A095899.

## License

MIT © SEN LLC

<!-- sen-publish:links -->
## Links

- 🌐 Demo: https://sen.ltd/portfolio/hofstadter-conway/
- 📝 記事: https://qiita.com/sen-ltd/items/b68f19dfb8e6fc141405
<!-- /sen-publish:links -->
