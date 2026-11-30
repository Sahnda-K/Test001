// 공통 서버 파일 (Cloudflare) — 고치지 않고 그대로 올립니다.
// 하는 일: 기록 저장 · 랭킹 조회 · 방 상태 공유(동시 게임 · 대결)
// 필요한 설정: Cloudflare 프로젝트 → 설정 → 바인딩 → D1 데이터베이스를 변수 이름 DB 로 연결
//
//  POST /api/records   { app, name, score, data }      기록 1건 저장
//  GET  /api/records?app=이름&order=desc&limit=10      랭킹 (order: desc 높은 점수순 · asc 낮은 점수순 · new 최신순)
//  POST /api/room      { app, room, data }             방 상태 저장 (덮어쓰기)
//  GET  /api/room?app=이름&room=방이름                 방 상태 읽기

const json = (d, status = 200) =>
  new Response(JSON.stringify(d), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
const cut = (v, n) => String(v ?? "").slice(0, n);
let ready = false;

async function init(db) {
  if (ready) return;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS records (id INTEGER PRIMARY KEY AUTOINCREMENT, app TEXT, name TEXT, score REAL, data TEXT, at TEXT)"),
    db.prepare("CREATE TABLE IF NOT EXISTS rooms (app TEXT, room TEXT, data TEXT, at TEXT, PRIMARY KEY (app, room))"),
  ]);
  ready = true;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    if (!env.DB) return json({ ok: false, error: "DB 연결 없음 — 설정 → 바인딩에서 D1을 변수 이름 DB 로 연결한 뒤 다시 배포" }, 500);
    try {
      await init(env.DB);
      const now = new Date().toISOString();
      let body = {};
      if (req.method === "POST") body = await req.json().catch(() => ({}));

      if (url.pathname === "/api/records" && req.method === "POST") {
        const app = cut(body.app, 40), name = cut(body.name, 20) || "이름 없음";
        const score = Number(body.score) || 0, data = cut(JSON.stringify(body.data ?? null), 2000);
        if (!app) return json({ ok: false, error: "app 이 비었음" }, 400);
        await env.DB.prepare("INSERT INTO records (app, name, score, data, at) VALUES (?, ?, ?, ?, ?)").bind(app, name, score, data, now).run();
        const better = await env.DB.prepare("SELECT COUNT(*) AS c FROM records WHERE app = ? AND score > ?").bind(app, score).first();
        const total = await env.DB.prepare("SELECT COUNT(*) AS c FROM records WHERE app = ?").bind(app).first();
        return json({ ok: true, rank: better.c + 1, total: total.c });
      }
      if (url.pathname === "/api/records" && req.method === "GET") {
        const app = cut(url.searchParams.get("app"), 40);
        const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit")) || 10, 1), 100);
        const o = url.searchParams.get("order");
        const order = o === "asc" ? "score ASC, id ASC" : o === "new" ? "id DESC" : "score DESC, id ASC";
        const r = await env.DB.prepare(`SELECT name, score, data, at FROM records WHERE app = ? ORDER BY ${order} LIMIT ?`).bind(app, limit).all();
        return json({ ok: true, list: r.results.map((x) => ({ ...x, data: JSON.parse(x.data || "null") })) });
      }
      if (url.pathname === "/api/room" && req.method === "POST") {
        const app = cut(body.app, 40), room = cut(body.room, 40);
        const data = JSON.stringify(body.data ?? null);
        if (!app || !room) return json({ ok: false, error: "app 또는 room 이 비었음" }, 400);
        if (data.length > 8000) return json({ ok: false, error: "data 가 너무 큼 (8000자까지)" }, 400);
        await env.DB.prepare("INSERT INTO rooms (app, room, data, at) VALUES (?, ?, ?, ?) ON CONFLICT (app, room) DO UPDATE SET data = excluded.data, at = excluded.at").bind(app, room, data, now).run();
        return json({ ok: true, at: now });
      }
      if (url.pathname === "/api/room" && req.method === "GET") {
        const app = cut(url.searchParams.get("app"), 40), room = cut(url.searchParams.get("room"), 40);
        const r = await env.DB.prepare("SELECT data, at FROM rooms WHERE app = ? AND room = ?").bind(app, room).first();
        return json({ ok: true, data: r ? JSON.parse(r.data) : null, at: r ? r.at : null });
      }
      return json({ ok: false, error: "없는 주소" }, 404);
    } catch (e) {
      return json({ ok: false, error: String(e && e.message || e) }, 500);
    }
  },
};
