// Type Crossfire web leaderboard.
// GET  /api/lb  -> { players: [...] }   public bests of every player
// POST /api/lb  -> save my bests        body: { id, key, nick, av, ...bests }
// DELETE /api/lb -> remove my row        body: { id, key }
// Each player has a public id and a secret key kept in their browser.
// The first save stores a hash of the key; later saves must match it,
// so nobody else can overwrite your row.
import { getStore } from "@netlify/blobs";
import { replayDaily } from "../../lib/replay.mjs";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS, ...extra } });

const DAILY_START = Date.UTC(2026, 11, 14);
const num = (v, max) => (Number.isFinite(v) && v >= 0 ? Math.min(Math.floor(v), max) : 0);
const PUBLIC = ["nick", "av", "soloSlow", "soloNormal", "soloFast", "longest", "longestLen", "bestChain",
  "winsEasy", "winsNormal", "winsHard", "winsOnline", "wins", "dailyN", "dailyScore", "dailyWords", "t"];

async function sha(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
function clean(b) {
  const nick = String(b.nick ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 14) || "Player";
  const longest = typeof b.longest === "string" && /^[a-z]{2,12}$/.test(b.longest) ? b.longest : "";
  const r = {
    nick, av: Number.isInteger(b.av) && b.av >= 0 && b.av < 12 ? b.av : 0,
    soloSlow: num(b.soloSlow, 500000), soloNormal: num(b.soloNormal, 500000), soloFast: num(b.soloFast, 500000),
    longest, longestLen: longest.length, bestChain: Math.max(1, num(b.bestChain, 50)),
    winsEasy: num(b.winsEasy, 1e6), winsNormal: num(b.winsNormal, 1e6), winsHard: num(b.winsHard, 1e6), winsOnline: num(b.winsOnline, 1e6),
  };
  r.wins = r.winsEasy + r.winsNormal + r.winsHard + r.winsOnline;
  return r;
}

export default async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const store = getStore({ name: "players", consistency: "strong" });

  if (req.method === "GET") {
    const { blobs } = await store.list();
    const rows = await Promise.all(blobs.slice(0, 500).map(async ({ key }) => {
      const d = await store.get(key, { type: "json" }).catch(() => null);
      if (!d) return null;
      const out = { id: key };
      for (const k of PUBLIC) if (d[k] !== undefined) out[k] = d[k];
      return out;
    }));
    return json({ players: rows.filter(Boolean) }, 200, { "Cache-Control": "public, max-age=10" });
  }

  if (req.method !== "POST" && req.method !== "DELETE") return json({ error: "method" }, 405);
  let b;
  try { const text = await req.text(); if (text.length > 64000) throw 0; b = JSON.parse(text); } catch { return json({ error: "bad body" }, 400); }
  if (typeof b?.id !== "string" || !/^[a-z0-9]{12}$/.test(b.id) || typeof b.key !== "string" || !/^[a-z0-9]{24}$/.test(b.key))
    return json({ error: "bad id" }, 400);

  const keyHash = await sha(b.key);
  const cur = await store.get(b.id, { type: "json" });
  if (cur && cur.keyHash !== keyHash) return json({ error: "not yours" }, 403);
  if (req.method === "DELETE") { // take yourself off the leaderboard
    if (cur) await store.delete(b.id);
    return json({ ok: true });
  }
  if (cur && Date.now() - (cur.t || 0) < 2000) return json({ error: "slow down" }, 429);

  const next = clean(b);
  // Daily: the score is never taken from the phone. The server replays the run
  // (every word and junk drip) on the same seeded board and uses its own result.
  // Each player's first checked run for a day is the one that counts.
  let dailyError = null;
  if (cur?.dailyN) { next.dailyN = cur.dailyN; next.dailyScore = cur.dailyScore; next.dailyWords = cur.dailyWords; }
  const n = b.dailyN, todayN = Math.floor((Date.now() - DAILY_START) / 864e5) + 1;
  if (Number.isInteger(n) && Array.isArray(b.dailyLog) && n >= todayN - 2 && n <= todayN + 1 && !(cur?.dailyN >= n)) {
    const r = replayDaily(n, b.dailyLog);
    if (r.ok) { next.dailyN = n; next.dailyScore = r.score; next.dailyWords = r.words; }
    else dailyError = r.reason;
  }
  if (cur) { // never lower a best
    for (const k of ["soloSlow", "soloNormal", "soloFast", "bestChain", "winsEasy", "winsNormal", "winsHard", "winsOnline"]) next[k] = Math.max(next[k], num(cur[k], 1e9));
    if ((cur.longestLen || 0) > next.longestLen) { next.longest = cur.longest; next.longestLen = cur.longestLen; }
    next.wins = next.winsEasy + next.winsNormal + next.winsHard + next.winsOnline;
  }
  next.keyHash = keyHash; next.t = Date.now();
  await store.setJSON(b.id, next);
  return json({ ok: true, dailyScore: next.dailyN === n ? next.dailyScore : undefined, dailyError });
};

export const config = { path: "/api/lb" };
