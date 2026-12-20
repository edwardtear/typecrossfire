// Replay a Daily run and work out its real score.
// log: words are [t, square, square, ...] (t = ms since the start, square = row * 8 + col),
// a junk drip is 0. Must match the game's Daily rules (DAILY_* and dailyGap in prototype.html).
import { Board, DICT, COLS, ROWS, MIN_LEN, MAX_LEN } from "./core.mjs";

export const DAILY_START = Date.UTC(2026, 11, 14);
const DAILY_MS = 180000, NORMAL = [9000, 3200, 28];
const dailyGap = ms => { const [a, z, k] = NORMAL; return Math.max(z, a - (ms / 1000) * k); };
const DRIP_SLACK = 400;     // a drip lands on the first frame after it's due
const MS_PER_LETTER = 60;   // faster than any person can enter a word

export function dailySeed(n) {
  const d = new Date(DAILY_START + (n - 1) * 864e5), y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate();
  return [...`tc-daily-${y}-${m + 1}-${day}`].reduce((a, ch) => (Math.imul(a ^ ch.charCodeAt(0), 16777619)) >>> 0, 2166136261);
}

export function replayDaily(n, log) {
  const bad = reason => ({ ok: false, reason });
  if (!Number.isInteger(n) || n < 1) return bad("day");
  if (!Array.isArray(log) || log.length > 600) return bad("log");
  const B = new Board(dailySeed(n));
  const due = [];   // when each drip was due
  for (let t = dailyGap(0); t < DAILY_MS; t += dailyGap(t)) due.push(t);
  let drips = 0, lastT = 0;
  for (const ev of log) {
    if (B.lost) break;
    if (ev === 0) {
      if (drips >= due.length) return bad("extra drip");
      drips++; B.junkify(1);
      continue;
    }
    if (!Array.isArray(ev) || ev.length < 1 + MIN_LEN || ev.length > 1 + MAX_LEN) return bad("event");
    const [t, ...cells] = ev;
    if (!Number.isInteger(t) || t < lastT || t > DAILY_MS + 1000) return bad("time");
    // every drip due well before this word must already have happened
    if (drips < due.length && due[drips] <= t - DRIP_SLACK) return bad("missing drip");
    if (t - lastT < cells.length * MS_PER_LETTER && lastT) return bad("too fast");
    const path = [], seen = new Set();
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (!Number.isInteger(c) || c < 0 || c >= ROWS * COLS || seen.has(c)) return bad("square");
      if (i && (Math.abs((c / COLS | 0) - (cells[i - 1] / COLS | 0)) > 1 || Math.abs(c % COLS - cells[i - 1] % COLS) > 1)) return bad("not touching");
      const tile = B.at(c / COLS | 0, c % COLS);
      if (!tile) return bad("junk square");
      seen.add(c); path.push(tile);
    }
    const word = path.map(x => x.ch).join("");
    if (!DICT.has(word)) return bad("not a word");
    B.clear(word, path, t);
    lastT = t;
  }
  return { ok: true, score: B.score, words: B.cleared, longest: B.longest, combo: B.bestChain };
}
