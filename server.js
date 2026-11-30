"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Pool } = require("pg");
const game = require("./game");
const portal = require("./portal");

const PORT = process.env.PORT || 3000;
const PIN = process.env.ADMIN_PIN;
const FILE = path.join(
  process.env.DATA_DIR || path.join(__dirname, "data"),
  "state.json",
);
const ASSETS = [
  ["Gold", 2000000, [0, 0, 0, 0]],
  ["Silver", 200000, [0, 0, 0, 0]],
  ["Oil", 800000, [0, 0, 0, 0]],
  ["Semiconductor", 1200000, [0, 0, 0, 250000]],
  ["Crypto", 1000000, [0, 0, 0, 0]],
  ["Food Basket", 100000, [3000000, 0, 0, 0]],
  ["Cotton", 400000, [0, 0, 750000, 0]],
  ["Green Tech", 300000, [0, 1000000, 0, 0]],
];
const COUNTRIES = [
  ["Brazil", "🇧🇷", "Information Hub", [65, 72, 40, 88, 80]],
  ["China", "🇨🇳", "Resource Capital", [82, 86, 65, 70, 55]],
  ["Egypt", "🇪🇬", "Power House", [75, 70, 65, 82, 68]],
  ["Germany", "🇩🇪", "Resource Capital", [62, 80, 72, 75, 90]],
  ["India", "🇮🇳", "Resource Capital", [88, 90, 60, 55, 72]],
  ["Iran", "🇮🇷", "Information Hub", [88, 70, 45, 55, 65]],
  ["Israel", "🇮🇱", "Information Hub", [90, 88, 40, 45, 25]],
  ["Japan", "🇯🇵", "Power House", [68, 78, 85, 82, 88]],
  ["Russia", "🇷🇺", "Power House", [86, 72, 80, 42, 68]],
  ["Saudi Arabia", "🇸🇦", "Power House", [78, 75, 68, 62, 70]],
  ["UK", "🇬🇧", "Information Hub", [75, 72, 58, 85, 86]],
  ["USA", "🇺🇸", "Resource Capital", [90, 88, 40, 45, 85]],
];
const ALLIANCES = ["A1", "A2", "A3", "A4"];
const fresh = () => ({
  teams: Array.from({ length: 12 }, (_, i) => ({
    id: i + 1,
    name: `Team ${i + 1}`,
    code: String(1000 + crypto.randomInt(9000)),
    country: "",
    alliance: "",
    bid: 0,
    share: 0,
  })),
  events: [],
  orders: [],
  audit: [],
  open: false,
  round: "Waiting to begin",
  timerEnd: 0,
  seq: 0,
  profitCredited: false,
  tradingStarted: false,
});
let state = fresh();
let pool;
const clients = new Set();
const sessions = new Map();
const attempts = new Map();
let queue = Promise.resolve();
const clone = (x) => JSON.parse(JSON.stringify(x));
function normalize(s) {
  return {
    ...fresh(),
    ...s,
    audit: s.audit || [],
    events: s.events || [],
    orders: s.orders || [],
    tradingStarted:
      s.tradingStarted ??
      (s.open || (s.orders || []).some((o) => o.status === "ACCEPTED")),
  };
}
function push() {
  for (const res of clients) res.write("data: tick\n\n");
}
setInterval(() => {
  for (const res of clients) res.write(": heartbeat\n\n");
}, 25000).unref();
function writeFile(s) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const temp = `${FILE}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(s), { mode: 0o600 });
  fs.renameSync(temp, FILE);
}
async function init() {
  if (process.env.DATABASE_URL) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl:
        process.env.PGSSLMODE === "disable"
          ? false
          : { rejectUnauthorized: false },
    });
    await pool.query(
      fs.readFileSync(
        path.join(__dirname, "migrations", "001_game_state.sql"),
        "utf8",
      ),
    );
    // Preserve the earlier prototype's PostgreSQL state when upgrading.
    const legacyTable = await pool.query(
      "SELECT to_regclass('public.kv') AS name",
    );
    if (legacyTable.rows[0].name) {
      const legacy = await pool.query("SELECT v FROM kv WHERE k='s'");
      if (legacy.rows[0]) state = normalize(legacy.rows[0].v);
    }
    await pool.query(
      "INSERT INTO game_state (id,state) VALUES (1,$1) ON CONFLICT (id) DO NOTHING",
      [JSON.stringify(state)],
    );
    state = normalize(
      (await pool.query("SELECT state FROM game_state WHERE id=1")).rows[0]
        .state,
    );
  } else {
    try {
      state = normalize(JSON.parse(fs.readFileSync(FILE, "utf8")));
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
      writeFile(state);
    }
  }
}
// All writes, including round switches, use the same queue. Postgres also locks the game row.
function mutate(fn) {
  const run = async () => {
    let client, draft;
    try {
      if (pool) {
        client = await pool.connect();
        await client.query("BEGIN");
        draft = normalize(
          (
            await client.query(
              "SELECT state FROM game_state WHERE id=1 FOR UPDATE",
            )
          ).rows[0].state,
        );
      } else draft = clone(state);
      const result = fn(draft);
      if (client) {
        await client.query("UPDATE game_state SET state=$1 WHERE id=1", [
          JSON.stringify(draft),
        ]);
        await client.query("COMMIT");
      } else writeFile(draft);
      state = draft;
      push();
      return result;
    } catch (e) {
      if (client) await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      if (client) client.release();
    }
  };
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}
function migrateInventory(s) {
  if (s.inventoryVersion) return;
  for (const t of s.teams) t.inventory = {};
  for (const [index, id] of ALLIANCES.entries()) {
    const oldMembers = s.teams.filter((t) => t.alliance === id),
      members = oldMembers.length
        ? oldMembers
        : s.teams.slice(index * 3, index * 3 + 3);
    if (!members.length) continue;
    const allocate = (amount, credit) => {
      let remaining = amount;
      const total = members.reduce((n, t) => n + t.share, 0);
      members.forEach((t, i) => {
        const portion =
          i === members.length - 1
            ? remaining
            : Math.floor(
                amount * (total ? t.share / total : 1 / members.length),
              );
        credit(t, portion);
        remaining -= portion;
      });
    };
    for (const [asset] of ASSETS)
      allocate(holdings(s, id, asset), (t, n) => {
        t.inventory[asset] = (t.inventory[asset] || 0) + n;
      });
    allocate(cashCents(s, id), (t, n) => {
      t.cashDeltaCents = (t.cashDeltaCents || 0) + n;
    });
  }
  s.inventoryVersion = 1;
}
const accepted = (o) => o.status === "ACCEPTED";
function net(s, asset) {
  return s.orders.reduce(
    (n, o) =>
      accepted(o) && o.asset === asset
        ? n + (o.side === "buy" ? o.qty : -o.qty)
        : n,
    0,
  );
}
function price(s, asset) {
  const base = ASSETS.find((x) => x[0] === asset)[1];
  const event = [...s.events].reverse().find((e) => e.asset === asset);
  return (
    Math.round(
      Math.min(
        base * 3,
        Math.max(
          base * 0.2,
          base *
            (1 + (event?.shock || 0)) *
            (1 + (0.5 * net(s, asset)) / 2000000),
        ),
      ) * 100,
    ) / 100
  );
}
function prices(s) {
  return ASSETS.map(([asset, base]) => {
    const p = price(s, asset);
    return { asset, base, price: p, change: p / base - 1, net: net(s, asset) };
  });
}
function holdings(s, alliance, asset) {
  const a = ASSETS.find((x) => x[0] === asset);
  return s.orders.reduce(
    (n, o) =>
      accepted(o) && o.alliance === alliance && o.asset === asset
        ? n + (o.side === "buy" ? o.qty : -o.qty)
        : n,
    a[2][ALLIANCES.indexOf(alliance)] || 0,
  );
}
// Costs are stored as integer cents, avoiding floating point balance drift.
function cashCents(s, alliance) {
  return s.orders.reduce(
    (n, o) =>
      accepted(o) && o.alliance === alliance
        ? n +
          (o.side === "sell" ? 1 : -1) *
            (o.costCents ?? Math.round(o.cost * 1e11))
        : n,
    0,
  );
}
function audit(s, actor, action, before, after) {
  s.audit.push({
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    actor,
    action,
    before,
    after,
  });
}
function json(res, status, data) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  res.end(JSON.stringify(data));
}
function body(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 16000) {
        reject(new Error("Body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        const parsed = JSON.parse(data || "{}");
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
          throw Error();
        resolve(parsed);
      } catch {
        const err = new Error("Invalid JSON body");
        err.status = 400;
        reject(err);
      }
    });
    req.on("error", reject);
  });
}
function limited(key, limit) {
  const now = Date.now(),
    list = (attempts.get(key) || []).filter((t) => now - t < 60000);
  if (list.length >= limit) return true;
  list.push(now);
  attempts.set(key, list);
  return false;
}
function me(req) {
  const token = (req.headers.authorization || "").replace(/^Bearer /, "");
  const session = sessions.get(token);
  return session && state.teams.find((t) => t.id === session);
}
function adminAuth(req) {
  const supplied = Buffer.from(String(req.headers["x-admin-pin"] || ""));
  const expected = Buffer.from(PIN || "");
  return (
    expected.length > 0 &&
    supplied.length === expected.length &&
    crypto.timingSafeEqual(supplied, expected)
  );
}
function safeTeam(t) {
  const { code, ...rest } = t;
  return { ...rest, codeChanged: !!code };
}
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, "http://localhost").pathname,
      ip = req.socket.remoteAddress;
    if (u === "/events" && req.method === "GET") {
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
      });
      res.write("retry: 2000\n\n");
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }
    const ctx = { prices, countries: COUNTRIES };
    if (u === "/api/roster" && req.method === "GET")
      return json(
        res,
        200,
        state.teams.map(({ id, name }) => ({ id, name })),
      );
    if (u === "/api/display" && req.method === "GET")
      return json(
        res,
        200,
        me(req) || adminAuth(req)
          ? portal.view(state, ctx, "display")
          : { waiting: true },
      );
    if (u === "/api/logout" && req.method === "POST") {
      sessions.delete((req.headers.authorization || "").slice(7));
      return json(res, 200, { ok: true });
    }
    if (u === "/api/state" && req.method === "GET") {
      const t = me(req);
      return t
        ? json(res, 200, portal.view(state, ctx, "team", t.id))
        : json(res, 401, { error: "Login required" });
    }
    if (u === "/api/login" && req.method === "POST") {
      const b = await body(req);
      if (
        limited(
          `login:${ip}:${String(b.name || "")
            .trim()
            .toLowerCase()
            .slice(0, 50)}`,
          8,
        )
      )
        return json(res, 429, { error: "Too many tries. Wait a minute." });
      const t = state.teams.find(
        (x) =>
          x.name.toLowerCase() ===
            String(b.name || "")
              .trim()
              .toLowerCase() && x.code === String(b.code || "").trim(),
      );
      if (!t) return json(res, 401, { error: "Wrong team or code" });
      for (const [token, id] of sessions)
        if (id === t.id) sessions.delete(token);
      const token = crypto.randomBytes(32).toString("hex");
      sessions.set(token, t.id);
      return json(res, 200, { token, team: t.name });
    }
    if (
      ["/api/order", "/api/action", "/api/game/action"].includes(u) &&
      req.method === "POST"
    ) {
      const b = await body(req),
        t = me(req);
      if (!t) return json(res, 401, { error: "Login required" });
      if (limited("orders:" + t.id, 90))
        return json(res, 429, { error: "Please wait a minute" });
      return json(
        res,
        200,
        await mutate((s) => {
          if (!me(req))
            throw Object.assign(Error("Session expired"), { status: 401 });
          if (u === "/api/game/action") {
            if (
              portal.init(s).locked ||
              portal.init(s).mode === "Final Summit" ||
              ![
                "quiz",
                "code",
                "hint",
                "leak",
                "power",
                "card",
                "lend",
              ].includes(b.type)
            )
              return { status: "ROUND CLOSED" };
            if (
              ["quiz", "code"].includes(b.type) &&
              limited("puzzle:" + t.id, 8)
            )
              return { status: "Too many attempts" };
            return game.act(s, t.id, b, COUNTRIES);
          }
          const result = portal.command(
            s,
            t.id,
            u === "/api/order" ? { ...b, type: "trade" } : b,
            ctx,
          );
          audit(s, "team:" + t.id, b.type || "trade", null, result);
          return result;
        }),
      );
    }
    if (u.startsWith("/api/admin/")) {
      if (!adminAuth(req) && limited(`admin:${ip}`, 8))
        return json(res, 429, { error: "Too many requests" });
      if (!adminAuth(req))
        return json(res, 403, {
          error: PIN ? "Wrong PIN" : "Set ADMIN_PIN on the server first",
        });
      const k = u.slice(11);
      if (k === "state" && req.method === "GET")
        return json(res, 200, portal.view(state, ctx, "admin"));
      if (k === "backup" && req.method === "GET") {
        const copy = clone(state);
        for (const t of copy.teams) delete t.code;
        return json(res, 200, copy);
      }
      if (k === "puzzle" && req.method === "GET") {
        const id = Number(
          new URL(req.url, "http://localhost").searchParams.get("team"),
        );
        if (!state.teams.some((t) => t.id === id))
          return json(res, 400, { error: "Unknown team" });
        return json(res, 200, {
          puzzle: game.ensure(state).puzzles[id] || null,
        });
      }
      if (k === "game" && req.method === "GET") {
        const g = game.ensure(state);
        return json(res, 200, {
          ...game.publicGame(state),
          outcomes: g.outcomes,
          settings: g.settings,
          forced: g.forced,
          powers: g.powers,
          powerChoices: g.powerChoices,
          chargedRounds: g.chargedRounds,
        });
      }
      if (k === "teams" && req.method === "GET")
        return json(res, 200, {
          teams: state.teams,
          countries: COUNTRIES.map((c) => c[0]),
          orders: state.orders.slice(-40).reverse(),
        });
      if (req.method !== "POST")
        return json(res, 405, { error: "Method not allowed" });
      const b = await body(req);
      const result = await mutate((s) => {
        if (k === "reset") {
          if (b.pin !== PIN || b.confirm !== "RESET")
            return { error: "PIN and RESET required" };
          Object.keys(s).forEach((k) => delete s[k]);
          Object.assign(s, fresh());
          migrateInventory(s);
          return { ok: true };
        }
        if (portal.init(s).locked) return { error: "Results locked" };
        if (k === "control") {
          const r = portal.admin(s, b, ctx);
          audit(s, "admin", b.type, null, r);
          return r;
        }
        const gameResult = game.admin(s, k, b, COUNTRIES);
        if (gameResult) return gameResult;
        if (k === "team") {
          if (s.open || s.profitCredited)
            return { error: "Team setup is locked during and after trading" };
          const t = s.teams.find((x) => x.id === Number(b.id));
          if (!t) return { error: "Unknown team" };
          const before = safeTeam(t);
          const name = String(b.name || "").trim(),
            code = String(b.code || "").trim(),
            country = String(b.country || ""),
            allianceId = String(b.alliance || ""),
            bid = Number(b.bid),
            share = Number(b.share);
          if (
            !name ||
            name.length > 50 ||
            !/^\d{4}$/.test(code) ||
            !Number.isFinite(bid) ||
            bid < 0 ||
            bid > 1000 ||
            !Number.isFinite(share) ||
            share < 0 ||
            share > 1 ||
            !["", ...ALLIANCES].includes(allianceId) ||
            !["", ...COUNTRIES.map((c) => c[0])].includes(country)
          )
            return { error: "Check team details" };
          if (
            s.teams.some(
              (x) =>
                x.id !== t.id &&
                (x.name.toLowerCase() === name.toLowerCase() ||
                  (country && x.country === country)),
            )
          )
            return { error: "Team name or country already assigned" };
          Object.assign(t, {
            name,
            code,
            country,
            alliance: allianceId,
            bid,
            share,
          });
          audit(s, "admin", "team", before, safeTeam(t));
        } else if (k === "round") {
          const name = String(b.round || "").trim(),
            minutes = Number(b.minutes);
          if (
            !name ||
            name.length > 80 ||
            !Number.isFinite(minutes) ||
            minutes < 0 ||
            minutes > 240
          )
            return { error: "Invalid round or timer" };
          const g = game.ensure(s),
            phase = b.phase === undefined ? g.phase : Number(b.phase);
          if (!Number.isInteger(phase) || phase < 0 || phase > 7)
            return { error: "Invalid round" };
          if (phase !== g.phase && s.open)
            return { error: "Close the market before changing rounds" };
          const before = {
            round: s.round,
            timerEnd: s.timerEnd,
            phase: g.phase,
          };
          if (phase !== g.phase) g.switches = {};
          g.phase = phase;
          s.round = name;
          s.timerEnd = minutes ? Date.now() + minutes * 60000 : 0;
          audit(s, "admin", "round", before, {
            round: s.round,
            timerEnd: s.timerEnd,
            phase,
          });
        } else if (k === "event") {
          const shock = Number(b.shock);
          if (
            !ASSETS.some((a) => a[0] === b.asset) ||
            !Number.isFinite(shock) ||
            shock < -1 ||
            shock > 10
          )
            return { error: "Invalid price event" };
          const event = {
            ts: Date.now(),
            asset: b.asset,
            shock,
            headline: String(b.headline || "")
              .trim()
              .slice(0, 160),
          };
          s.events.push(event);
          audit(s, "admin", "price event", null, event);
        } else return { error: "Unknown action" };
        return { ok: true };
      });
      if (!result.error) {
        if (k === "reset") sessions.clear();
        if (
          (k === "control" && b.type === "editor" && b.code) ||
          k === "team"
        ) {
          for (const [token, id] of sessions)
            if (id === Number(b.team || b.id)) sessions.delete(token);
        }
      }
      return json(res, result.error ? 400 : 200, result);
    }
    if (req.method !== "GET") return json(res, 404, { error: "Not found" });
    const file = path.join(__dirname, "public", u === "/" ? "index.html" : u);
    if (!file.startsWith(path.join(__dirname, "public") + path.sep))
      return json(res, 404, { error: "Not found" });
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        return res.end("Not found");
      }
      res.writeHead(200, {
        "content-type":
          {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "text/javascript; charset=utf-8",
            ".png": "image/png",
            ".svg": "image/svg+xml",
          }[path.extname(file)] || "application/octet-stream",
        "x-content-type-options": "nosniff",
      });
      res.end(data);
    });
  } catch (err) {
    if (!err.status) console.error(err);
    if (!res.headersSent)
      json(res, err.status || 500, {
        error: err.status ? err.message : "Server error",
      });
    else res.end();
  }
});
init()
  .then(() => (state.inventoryVersion ? null : mutate(migrateInventory)))
  .then(() => server.listen(PORT, () => console.log(`Samrajya on :${PORT}`)))
  .catch((err) => {
    console.error("Could not initialize storage:", err);
    process.exit(1);
  });
