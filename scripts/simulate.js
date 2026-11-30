"use strict";
// Run with DURATION_MS=300000 for the event's five-minute concurrency check.
const { spawn } = require("child_process");
const { mkdtempSync, rmSync } = require("fs");
const { tmpdir } = require("os");
const path = require("path");
const assert = require("assert/strict");
const crypto = require("crypto");
const dir = mkdtempSync(path.join(tmpdir(), "samrajya-test-"));
const port = 19000 + Math.floor(Math.random() * 1000),
  pin = "test-only-pin";
const child = spawn(process.execPath, ["server.js"], {
  cwd: path.join(__dirname, ".."),
  env: {
    ...process.env,
    PORT: String(port),
    ADMIN_PIN: pin,
    DATA_DIR: dir,
    DATABASE_URL: process.env.TEST_DATABASE_URL || "",
  },
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(url, data, headers = {}) {
  const r = await fetch(base + url, {
    method: data ? "POST" : "GET",
    headers: { "content-type": "application/json", ...headers },
    body: data ? JSON.stringify(data) : undefined,
  });
  return r.json();
}
async function run() {
  for (let i = 0; i < 100; i++) {
    try {
      await call("/api/state");
      break;
    } catch {
      if (i === 99) throw Error("Server failed to start");
      await delay(50);
    }
  }
  const admin = { "x-admin-pin": pin };
  const details = await call("/api/admin/teams", null, admin);
  const countries = [
    "Brazil",
    "China",
    "Egypt",
    "UK",
    "Germany",
    "Japan",
    "Iran",
    "India",
    "Russia",
    "Israel",
    "USA",
    "Saudi Arabia",
  ];
  for (const t of details.teams) {
    const result = await call(
      "/api/admin/team",
      {
        ...t,
        country: countries[t.id - 1],
        alliance: "A" + Math.ceil(t.id / 3),
        share: 1 / 3,
      },
      admin,
    );
    assert.equal(result.ok, true, JSON.stringify(result));
  }
  assert.equal(
    (
      await call(
        "/api/admin/control",
        { type: "phase", turn: 1, mode: "Normal", open: true },
        admin,
      )
    ).status,
    "Saved",
  );
  const tokens = [];
  for (const t of details.teams) {
    const login = await call("/api/login", { name: t.name, code: t.code });
    assert.ok(login.token);
    tokens.push(login.token);
  }
  const newLogin = await call("/api/login", {
    name: details.teams[0].name,
    code: details.teams[0].code,
  });
  assert.ok(newLogin.token);
  assert.equal(
    (
      await call(
        "/api/order",
        {
          requestId: crypto.randomUUID(),
          asset: "Gold",
          side: "buy",
          qty: 100,
        },
        { authorization: "Bearer " + tokens[0] },
      )
    ).error,
    "Login required",
  );
  tokens[0] = newLogin.token;
  const id = crypto.randomUUID(),
    headers = { authorization: "Bearer " + tokens[0] };
  const dup = await Promise.all(
    Array.from({ length: 4 }, () =>
      call(
        "/api/order",
        { requestId: id, asset: "Food Basket", side: "sell", qty: 100 },
        headers,
      ),
    ),
  );
  assert.ok(dup.every((o) => o.status === "Accepted"));
  const race = await Promise.all(
    tokens
      .slice(0, 3)
      .map((token) =>
        call(
          "/api/order",
          {
            requestId: crypto.randomUUID(),
            asset: "Food Basket",
            side: "sell",
            qty: 2999900,
          },
          { authorization: "Bearer " + token },
        ),
      ),
  );
  assert.equal(
    race.filter((o) => o.status === "Accepted").length,
    1,
    "Competing sales must not double fill",
  );
  assert.equal(race.filter((o) => o.error === "NO HOLDINGS").length, 2);
  const duration = Number(process.env.DURATION_MS || 300000);
  const until = Date.now() + duration;
  let count = 0;
  const assets = ["Food Basket", "Green Tech", "Cotton", "Semiconductor"];
  while (Date.now() < until) {
    const orders = tokens.map((token, i) =>
      call(
        "/api/order",
        {
          requestId: crypto.randomUUID(),
          asset: assets[Math.floor(i / 3)],
          side: count % 2 ? "buy" : "sell",
          qty: 100,
        },
        { authorization: "Bearer " + token },
      ),
    );
    const filled = await Promise.all(orders);
    assert.ok(
      filled.every(
        (o) =>
          o.status === "Accepted" ||
          ["NO HOLDINGS", "NO FUNDS"].includes(o.error),
      ),
    );
    count++;
    await delay(1000);
  }
  const state = await call("/api/admin/state", null, admin);
  assert.equal(state.board.length, 12);
  for (const t of state.board) {
    assert.ok(t.treasury >= 0);
    assert.ok(Object.values(t.inventory).every((q) => q >= 0));
  }
  for (let i = 1; i < 12; i++)
    assert.ok(state.board[i - 1].composite >= state.board[i].composite);
  assert.ok((await call("/api/state")).error);
  const own = await call("/api/state", null, headers);
  assert.equal(own.board, undefined);
  assert.ok(own.members.every((x) => x.alliance === own.me.alliance));
  assert.equal((await call("/api/display")).board, undefined);
  console.log(
    `Passed: ${count * 12 + 7} concurrent submissions over ${duration}ms, idempotency, session invalidation, balances, holdings, leaderboard and public privacy.`,
  );
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    child.kill();
    rmSync(dir, { recursive: true, force: true });
  });
