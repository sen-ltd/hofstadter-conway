import './style.css';
import { reference } from './hc.ts';
import page from '../runs/page.json';

interface Oct {
  m: number;
  maxE: number;
  argMaxE: number;
  maxR: number;
  argMaxR: number;
  peakAt: number;
  minEInner: number;
  aAtPow: number;
  runStart: number;
  runEndsAtPow: boolean;
  curve: number[];
}
interface Eps {
  k: number;
  last: number;
  lastGT: number;
  settled: boolean;
  oeis: number | null;
}
interface Page {
  M: number;
  N: number;
  seconds: number;
  nsPerTerm: number;
  storedBits: number;
  maxRead: number;
  aN: number;
  octaves: Oct[];
  decreasing: boolean;
  eps: Eps[];
  settledUpTo: number;
  forgues: { aAtPow: boolean; runs: boolean; positive: boolean; upTo: number; finalA: number };
  checkpoints: { n: number; a: number }[];
  verify: {
    L: number;
    rows: { id: string; name: string; terms: number; range: string; match: number; diff: string[] }[];
    engineAgrees: boolean;
    a095899: { k: number; oeis: number; ours: number; match: boolean; witness: string | null }[];
  };
}
const P = page as unknown as Page;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = (x: number) => x.toLocaleString('en-US');
const pow2 = (m: number) => `2<sup>${m}</sup>`;
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const GiB = (bits: number) => bits / 8 / 2 ** 30;

// ---------- lede ----------
const mismatched = P.verify.a095899.filter((r) => !r.match);
const bfileTerms = P.verify.rows.reduce((s, r) => s + r.terms, 0);
$('lede').innerHTML =
  `Both lookups only ever move forward, so this page streams the sequence at <b>one bit per term</b>: ` +
  `${pow2(P.M)} = ${fmt(P.N)} terms in Node in ${Math.round(P.seconds / 60)} min on one thread ` +
  `(${P.nsPerTerm.toFixed(1)} ns/term, ${GiB(P.storedBits).toFixed(1)} GiB of bits), and up to ${pow2(28)} in your browser. ` +
  `Mallows' 1489 checks out, the ε = 1/k table is settled up to k = <b>${P.settledUpTo}</b>, ` +
  `${fmt(bfileTerms)} values from 8 OEIS b-files match, and <b>${mismatched.length}</b> terms of A095899 (k = ${mismatched[0]?.k}..${mismatched.at(-1)?.k}) do not.`;

// ---------- two cursors ----------
const A = reference(1 << 16);
function drawBits(): void {
  const el = $('bits');
  const M = 64;
  for (let n = 1; n <= M; n++) {
    const s = document.createElement('span');
    const d = n >= 2 ? A[n] - A[n - 1] : 1;
    s.innerHTML = `${A[n]}<i>${n >= 2 ? d : '·'}</i>`;
    if (n >= 2 && d === 1) s.classList.add('one');
    s.title = `n = ${n}`;
    s.dataset.n = String(n);
    el.appendChild(s);
  }
  const spans = [...el.children] as HTMLElement[];
  const clear = () => spans.forEach((x) => x.classList.remove('cur', 'rp', 'rq'));
  const show = (n: number) => {
    clear();
    if (n < 4) {
      $('explain').textContent = 'a(1) = a(2) = 1 are given; a(3) = a(1) + a(2) = 2. Hover n ≥ 4.';
      return;
    }
    // cursors for a(n): p = a(n-1), q = n - a(n-1); the one that just moved is the one read
    const p = A[n - 1];
    const q = n - A[n - 1];
    const dPrev = A[n - 1] - A[n - 2];
    const read = dPrev ? p : q;
    const d = A[n] - A[n - 1];
    spans[n - 1].classList.add('cur');
    spans[p - 1].classList.add('rp');
    spans[q - 1].classList.add('rq');
    $('explain').innerHTML =
      `a(${n}) = a(a(${n - 1})) + a(${n} − a(${n - 1})) = a(${A[n - 1]}) + a(${n - A[n - 1]}) = ${A[A[n - 1]]} + ${A[n - A[n - 1]]} = <b>${A[n]}</b>. ` +
      `Step d(${n - 1}) = ${dPrev}, so cursor <b>${dPrev ? 'p' : 'q'}</b> moved to ${read} and copied its bit: d(${n}) = d(${read}) = <b>${d}</b>.`;
  };
  el.addEventListener('mouseover', (e) => {
    const t = (e.target as HTMLElement).closest('span') as HTMLElement | null;
    if (t?.dataset.n) show(Number(t.dataset.n));
  });
  show(23);
}
drawBits();

// ---------- canvas helpers ----------
function setup(c: HTMLCanvasElement) {
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, c.width, c.height);
  g.font = '22px ui-monospace, Menlo, monospace';
  return g;
}
function shade(t: number): string {
  // one hue, dark -> light as the octave grows (sequential)
  const l = 34 + 46 * t;
  return `hsl(39 ${55 + 15 * t}% ${l}%)`;
}

// ---------- humps ----------
const kSel = $<HTMLSelectElement>('kSel');
for (const e of P.eps.filter((e) => e.k >= 10)) kSel.add(new Option(String(e.k), String(e.k), false, e.k === 20));
const humpOcts = P.octaves.filter((o) => o.m >= 8);
function drawHumps(): void {
  const c = $<HTMLCanvasElement>('humps');
  const g = setup(c);
  const k = Number(kSel.value);
  const L = 90;
  const R = c.width - 20;
  const T = 20;
  const B = c.height - 56;
  const yMax = 0.12;
  const X = (x: number) => L + x * (R - L);
  const Y = (y: number) => B - (y / yMax) * (B - T);
  g.strokeStyle = css('--line');
  g.fillStyle = css('--dim');
  g.lineWidth = 1;
  for (let y = 0; y <= yMax + 1e-9; y += 0.02) {
    g.beginPath();
    g.moveTo(L, Y(y));
    g.lineTo(R, Y(y));
    g.stroke();
    g.fillText(y.toFixed(2), 14, Y(y) + 7);
  }
  for (let x = 0; x <= 1; x += 0.25) {
    g.fillText(x === 0 ? '2^m' : x === 1 ? '2^(m+1)' : `+${x * 100}%`, X(x) - (x === 1 ? 90 : 14), B + 32);
  }
  humpOcts.forEach((o, i) => {
    const t = i / (humpOcts.length - 1);
    g.strokeStyle = shade(t);
    g.lineWidth = 2;
    g.beginPath();
    const nb = o.curve.length;
    o.curve.forEach((v, b) => {
      const x = (b + 0.5) / nb;
      const y = v / (2 * (1 + b / nb)); // (e/2^m) / (2 n/2^m), n at the bucket start: an upper envelope
      if (b === 0) g.moveTo(X(x), Y(y));
      else g.lineTo(X(x), Y(y));
    });
    g.stroke();
  });
  // epsilon line
  g.strokeStyle = css('--down');
  g.setLineDash([8, 6]);
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(L, Y(1 / k));
  g.lineTo(R, Y(1 / k));
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = css('--ink');
  g.fillText(`ε = 1/${k}`, R - 130, Y(1 / k) - 10);
  g.fillStyle = css('--dim');
  g.fillText(`m = ${humpOcts[0].m} (dark) … m = ${humpOcts.at(-1)!.m} (light)`, L + 10, T + 22);

  const e = P.eps.find((e) => e.k === k)!;
  const above = P.octaves.filter((o) => o.maxR >= 1 / k).map((o) => o.m);
  $('kOut').innerHTML = e.settled
    ? `last miss n = <b>${fmt(e.last)}</b> → n<sub>0</sub> = ${fmt(e.last + 1)}${e.oeis !== null ? (e.oeis === e.last ? ' · OEIS agrees' : ` · <span class="ng">OEIS says ${fmt(e.oeis)}</span>`) : ''}`
    : `<span class="warn">still open: the octave ${pow2(P.octaves.at(-1)!.m)} still reaches 1/${k}</span> (last miss so far ${fmt(e.last)})`;
  $('humpNote').innerHTML =
    `Every octave draws the same lopsided hump, a little lower each time. ε = 1/${k} is crossed by octaves m ≤ ${Math.max(...above, 0)}; ` +
    `the last n that crosses is the answer to Conway's question for that ε. Curves are bucket maxima (256 buckets per octave) from the Node run.`;
}
kSel.addEventListener('change', drawHumps);
drawHumps();

// ---------- peaks ----------
const fitOcts = P.octaves.filter((o) => o.m >= P.octaves.at(-1)!.m - 7);
const cFit = fitOcts.reduce((s, o) => s + o.maxR * Math.sqrt(o.m), 0) / fitOcts.length;
const peakOcts = P.octaves.filter((o) => o.m >= 3);
let peakHit: { x: number; y: number; o: Oct }[] = [];
function drawPeaks(hover?: Oct): void {
  const c = $<HTMLCanvasElement>('peaks');
  const g = setup(c);
  const L = 90;
  const R = c.width - 20;
  const T = 20;
  const B = c.height - 50;
  const m0 = 3;
  const m1 = P.octaves.at(-1)!.m + 1;
  const yMax = 0.14;
  const X = (m: number) => L + ((m - m0) / (m1 - m0)) * (R - L);
  const Y = (y: number) => B - (y / yMax) * (B - T);
  g.strokeStyle = css('--line');
  g.fillStyle = css('--dim');
  g.lineWidth = 1;
  for (let y = 0; y <= yMax + 1e-9; y += 0.02) {
    g.beginPath();
    g.moveTo(L, Y(y));
    g.lineTo(R, Y(y));
    g.stroke();
    g.fillText(y.toFixed(2), 14, Y(y) + 7);
  }
  for (let m = m0; m <= m1; m += 3) g.fillText(`2^${m}`, X(m) - 20, B + 32);
  // c / sqrt(m) reference
  g.strokeStyle = css('--dim');
  g.setLineDash([6, 6]);
  g.beginPath();
  for (let m = m0; m <= m1; m += 0.1) {
    const y = cFit / Math.sqrt(m);
    if (m === m0) g.moveTo(X(m), Y(y));
    else g.lineTo(X(m), Y(y));
  }
  g.stroke();
  g.setLineDash([]);
  g.fillText(`${cFit.toFixed(3)} / √m`, X(m1) - 170, Y(cFit / Math.sqrt(m1)) - 14);
  // 1/20
  g.strokeStyle = css('--down');
  g.beginPath();
  g.moveTo(L, Y(0.05));
  g.lineTo(R, Y(0.05));
  g.stroke();
  g.fillStyle = css('--ink');
  g.fillText('1/20', L + 8, Y(0.05) - 8);
  peakHit = [];
  for (const o of peakOcts) {
    const x = X(o.m);
    const y = Y(o.maxR);
    peakHit.push({ x, y, o });
    g.fillStyle = o === hover ? css('--ink') : css('--accent');
    g.beginPath();
    g.arc(x, y, o === hover ? 8 : 6, 0, 2 * Math.PI);
    g.fill();
    g.strokeStyle = css('--panel');
    g.lineWidth = 2;
    g.stroke();
  }
  if (hover) {
    g.fillStyle = css('--ink');
    const txt = `octave 2^${hover.m}: peak ${hover.maxR.toFixed(5)} at n = ${fmt(hover.argMaxR)}`;
    g.fillText(txt, Math.min(R - txt.length * 13.5, X(hover.m) + 14), T + 24);
  }
  const last = P.octaves.at(-1)!;
  $('peakNote').innerHTML =
    `The peak of a(n)/n − 1/2 over each octave drops every time (${P.decreasing ? 'strictly, for every octave from m = 2' : 'not strictly'}), but slowly: ` +
    `peak·√m has settled near <b>${cFit.toFixed(3)}</b> (last eight octaves). From ${fmt(0.05)} at 2<sup>10</sup> it is still ${last.maxR.toFixed(4)} at 2<sup>${last.m}</sup>. ` +
    `If the √m law holds, ε = 1/50 would first be met for good around 2<sup>${Math.round((50 * cFit) ** 2)}</sup> — an extrapolation, not a result.`;
}
const peaksC = $<HTMLCanvasElement>('peaks');
peaksC.addEventListener('mousemove', (ev) => {
  const r = peaksC.getBoundingClientRect();
  const x = ((ev.clientX - r.left) * peaksC.width) / r.width;
  const y = ((ev.clientY - r.top) * peaksC.height) / r.height;
  let best: Oct | undefined;
  let bd = 30 * 30;
  for (const h of peakHit) {
    const d = (h.x - x) ** 2 + (h.y - y) ** 2;
    if (d < bd) [bd, best] = [d, h.o];
  }
  drawPeaks(best);
});
peaksC.addEventListener('mouseleave', () => drawPeaks());
drawPeaks();

// ---------- tables ----------
function epsTable(): void {
  const rows = P.eps
    .filter((e) => e.k <= P.settledUpTo + 3)
    .map((e) => {
      const st = !e.settled ? '<span class="warn">open</span>' : e.oeis === null ? '<span class="dim">new</span>' : e.oeis === e.last ? '<span class="ok">=</span>' : `<span class="ng">${fmt(e.oeis)}</span>`;
      return `<tr${e.k === 20 ? ' class="hl"' : ''}><td class="num">${e.k}</td><td class="num">${e.settled ? fmt(e.last) : '≥ ' + fmt(e.last)}</td><td class="num">${st}</td></tr>`;
    });
  $('epsTable').innerHTML = `<tr><th class="r">k</th><th class="r">last n (≥ 1/k)</th><th class="r">OEIS</th></tr>${rows.join('')}`;
}
epsTable();
$('octTable').innerHTML =
  `<tr><th class="r">m</th><th class="r">a(2<sup>m</sup>)</th><th class="r">peak a/n−½</th><th class="r">at n</th><th class="r">min 2a−n</th></tr>` +
  P.octaves
    .filter((o) => o.m >= 2)
    .map((o) => `<tr><td class="num">${o.m}</td><td class="num">${fmt(o.aAtPow)}</td><td class="num">${o.maxR.toFixed(5)}</td><td class="num">${fmt(o.argMaxR)}</td><td class="num">${o.minEInner}</td></tr>`)
    .join('');
$('oeisTable').innerHTML =
  `<tr><th>seq</th><th>what</th><th class="r">match</th></tr>` +
  P.verify.rows.map((r) => `<tr><td>${r.id}</td><td>${r.name}</td><td class="num ${r.match === r.terms ? 'ok' : 'ng'}">${fmt(r.match)}/${fmt(r.terms)}</td></tr>`).join('') +
  `<tr><td>A095899</td><td>last n for ε = 1/k</td><td class="num ng">${P.verify.a095899.filter((r) => r.match).length}/${P.verify.a095899.length}</td></tr>`;

const e20 = P.eps.find((e) => e.k === 20)!;
const checks = [
  { ok: e20.last === 1489, claim: "Mallows: the last n with |a(n)/n − 1/2| ≥ 1/20 is 1489", detail: `ours ${fmt(e20.last)}; so n₀ = 1490 and Conway's bound holds for every n ≥ 1490 up to ${pow2(P.M)}.` },
  {
    ok: false,
    claim: 'A095899 lists the last n for ε = 1/k',
    detail: `k = 2..30 match. ${mismatched.map((r) => `k=${r.k}: OEIS ${fmt(r.oeis)}, ours ${fmt(r.ours)}`).join('; ')}. Each of ours is a witness checked on a plain array, so the OEIS values are not the last misses; they look like searches cut off near 2^18..2^23.`,
  },
  { ok: P.forgues.aAtPow, claim: 'a(2^m) = 2^(m−1)', detail: `every m ≤ ${P.M}.` },
  { ok: P.forgues.runs, claim: 'Forgues: 2^(m−1) occurs exactly m times, n = 2^m − m + 1 .. 2^m', detail: `every m from 2 to ${P.M - 1}.` },
  { ok: P.forgues.positive, claim: 'Forgues: a(n) = n/2 only at powers of 2 (and a(n) ≥ n/2 always)', detail: `the minimum of 2a(n) − n inside every octave is 1, up to ${pow2(P.M)}.` },
  { ok: P.verify.engineAgrees, claim: 'bit-stream engine = plain array', detail: `identical a(n) checkpoints and ε tables at ${pow2(P.verify.L)}.` },
];
$('checks').innerHTML = checks
  .map((c) => `<div class="claim"><span class="${c.ok ? 'ok' : 'ng'}">${c.ok ? '✓' : '✗'}</span> ${c.claim}<div class="res">${c.detail}</div></div>`)
  .join('');

// ---------- run in the browser ----------
const runN = $<HTMLSelectElement>('runN');
for (let m = 20; m <= 28; m++) runN.add(new Option(`2^${m} = ${fmt(2 ** m)}`, String(2 ** m), false, m === 24));
let worker: Worker | null = null;
$('run').addEventListener('click', () => {
  worker?.terminate();
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const N = Number(runN.value);
  $('runStats').hidden = true;
  $('runOut').innerHTML = `<progress value="0" max="1"></progress>`;
  worker.onmessage = (ev) => {
    const d = ev.data;
    if (d.kind === 'progress') {
      $('runOut').innerHTML = `<progress value="${d.n / d.N}" max="1"></progress> n = ${fmt(d.n)} · ${(d.ms / 1000).toFixed(1)} s`;
      return;
    }
    const agree = d.lastGE.every((v: number, k: number) => {
      const e = P.eps.find((e) => e.k === k);
      return !e || v === e.last || e.last > N;
    });
    $('runOut').innerHTML =
      `${fmt(d.N)} terms in ${(d.ms / 1000).toFixed(2)} s (${((d.ms * 1e6) / d.N).toFixed(1)} ns/term). a(N) = ${fmt(d.aN)} = N/2. ` +
      `Last miss for 1/20: ${fmt(d.lastGE[20])}. ε table ${agree ? '<span class="ok">agrees with the Node run</span>' : '<span class="ng">differs from the Node run</span>'} for every k whose answer is ≤ N.`;
    const st = $('runStats');
    st.hidden = false;
    st.innerHTML =
      `<div><span class="k">bits stored</span><b>${(d.storedBits / 8 / 2 ** 20).toFixed(1)} MiB</b></div>` +
      `<div><span class="k">bits per term</span><b>${(d.storedBits / d.N).toFixed(2)}</b></div>` +
      `<div><span class="k">farthest read</span><b>${((100 * d.maxRead) / d.N).toFixed(1)}% of N</b></div>` +
      `<div><span class="k">a Uint32Array would be</span><b>${((4 * d.N) / 2 ** 20).toFixed(0)} MiB</b></div>`;
    worker?.terminate();
    worker = null;
  };
  worker.postMessage({ N });
});

// ?run=<log2 N> starts a run on load (handy for links and checks)
const autoRun = Number(new URLSearchParams(location.search).get('run'));
if (autoRun >= 20 && autoRun <= 28) {
  runN.value = String(2 ** autoRun);
  $('run').click();
}
