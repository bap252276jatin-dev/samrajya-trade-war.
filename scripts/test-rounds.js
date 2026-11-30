"use strict";
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const assert = require("assert/strict");
const crypto = require("crypto");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "samrajya-rounds-"));
const port = 20000 + crypto.randomInt(1000),
  pin = "synthetic-pin";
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
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(url, data, headers = {}) {
  const r = await fetch(base + url, {
    method: data ? "POST" : "GET",
    headers: { "content-type": "application/json", ...headers },
    body: data ? JSON.stringify(data) : undefined,
  });
  return r.json();
}
const admin = { "x-admin-pin": pin },
  post = (name, data) => call("/api/admin/" + name, data, admin),
  id = () => crypto.randomUUID();
async function run() {
  for (let i = 0; i < 100; i++) {
    try {
      await call("/api/state");
      break;
    } catch {
      if (i === 99) throw Error("Server failed to start");
      await wait(50);
    }
  }
  const info = await call("/api/admin/teams", null, admin),
    countries = [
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
  for (const t of info.teams)
    assert.equal(
      (
        await post("team", {
          ...t,
          country: countries[t.id - 1],
          alliance: "A" + Math.ceil(t.id / 3),
          share: 1 / 3,
        })
      ).ok,
      true,
    );
  const tokens = [];
  for (const t of info.teams)
    tokens.push(
      (await call("/api/login", { name: t.name, code: t.code })).token,
    );
  const action = (i, type, data = {}) =>
    call(
      "/api/game/action",
      { requestId: id(), type, ...data },
      { authorization: "Bearer " + tokens[i] },
    );
  assert.equal(
    (await action(0, "card", { choice: "honour" })).status,
    "ROUND CLOSED",
  );
  assert.equal(
    (
      await post("powers", {
        powers: Array.from({ length: 4 }, (_, i) => ({
          name: "Power " + i,
          description: "Test effect",
          benefit: 30 + i,
        })),
      })
    ).ok,
    true,
  );
  const configured = await call("/api/admin/game", null, admin);
  configured.outcomes[0].honourMoney = 21;
  configured.outcomes[3].betrayDiplomacy = -1000;
  assert.equal(
    (await post("outcomes", { outcomes: configured.outcomes })).ok,
    true,
  );
  assert.equal(
    (await post("round", { round: "Betrayal", minutes: 15, phase: 3 })).ok,
    true,
  );
  assert.equal(
    (await post("game-switch", { action: "card", open: true })).ok,
    true,
  );
  assert.equal(
    (await post("game-switch", { action: "power", open: true })).ok,
    true,
  );
  assert.equal(
    (await action(0, "power", { choice: 0 })).status,
    "NOT ELIGIBLE",
  );
  assert.equal((await action(2, "power", { choice: 0 })).status, "ACCEPTED");
  const selection = [
    "honour",
    "betray",
    "honour",
    "honour",
    "honour",
    "honour",
    "betray",
    "betray",
    "honour",
    "honour",
    "honour",
    "honour",
  ];
  const cards = await Promise.all(
    selection.map((choice, i) => action(i, "card", { choice })),
  );
  assert.ok(cards.every((o) => o.status === "ACCEPTED"));
  assert.equal(
    (await action(0, "card", { choice: "betray" })).status,
    "ALREADY TAKEN",
  );
  const pub = await call("/api/state", null, {
      authorization: "Bearer " + tokens[0],
    }),
    adminView = await call("/api/admin/game", null, admin);
  assert.equal(pub.game.cardCount, 12);
  assert.equal(pub.game.reveal, null);
  assert.ok(!JSON.stringify(pub).includes('"honour"'));
  assert.ok(!JSON.stringify(adminView).includes('"honour"'));
  assert.ok((await post("reveal-cards", {})).error);
  assert.equal(
    (
      await post("forced-betrayal", {
        alliance: "A4",
        forced: true,
        reason: "Card leaked",
      })
    ).ok,
    true,
  );
  assert.equal(
    (await post("game-switch", { action: "card", open: false })).ok,
    true,
  );
  assert.equal((await post("reveal-cards", {})).ok, true);
  assert.ok((await post("reveal-cards", {})).error);
  assert.equal(
    (
      await post("resolve-power", {
        team: 3,
        triggered: false,
        reason: "Did not trigger",
      })
    ).ok,
    true,
  );
  assert.ok(
    (
      await post("resolve-power", {
        team: 3,
        triggered: false,
        reason: "Again",
      })
    ).error,
  );
  const revealed = await call("/api/admin/state", null, admin);
  assert.deepEqual(
    revealed.game.reveal.map((x) => x.name),
    [
      "The Lone Defector",
      "The Unbroken Oath",
      "The Fallen Pact",
      "The Empty Throne",
    ],
  );
  const team1 = revealed.board.find((t) => t.id === 1);
  assert.equal(team1.treasury, 985);
  assert.equal(revealed.board.find((t) => t.id === 4).treasury, 1021);
  assert.equal(team1.scores[3], 83);
  assert.equal(revealed.board.find((t) => t.id === 2).treasury, 1040);
  assert.equal(revealed.board.find((t) => t.id === 3).treasury, 1010);
  assert.equal(revealed.board.find((t) => t.id === 10).treasury, 975);
  assert.equal(revealed.board.find((t) => t.id === 10).eliminated, true);
  const questions = Array.from({ length: 5 }, (_, i) => ({
    question: "Question " + i,
    answer: "answer " + i,
  }));
  assert.equal(
    (
      await post("puzzle", {
        team: 1,
        targetId: 2,
        questions,
        story: "A [[hidden]] word",
        code: "OMEGA",
        secret: "Secret payload",
        hints: ["Look closely"],
      })
    ).ok,
    true,
  );
  assert.ok(
    (
      await post("puzzle", {
        team: 3,
        targetId: 2,
        questions,
        story: "Another story",
        code: "OMEGA",
        secret: "Other",
        hints: [],
      })
    ).error,
  );
  assert.equal(
    (await post("round", { round: "Shadow Files", minutes: 30, phase: 4 })).ok,
    true,
  );
  for (const a of ["quiz", "code", "hint", "leak"])
    assert.equal(
      (await post("game-switch", { action: a, open: true })).ok,
      true,
    );
  let puzzleState = (
    await call("/api/state", null, { authorization: "Bearer " + tokens[0] })
  ).private.puzzle;
  assert.equal(puzzleState.story, null);
  assert.ok(
    !JSON.stringify(await call("/api/state")).includes("Secret payload"),
  );
  assert.ok(
    !JSON.stringify(
      await call("/api/state", null, { authorization: "Bearer " + tokens[1] }),
    ).includes("Secret payload"),
  );
  assert.equal(
    (
      await action(0, "quiz", {
        answers: ["wrong", "wrong", "wrong", "wrong", "wrong"],
      })
    ).status,
    "INCORRECT",
  );
  assert.equal(
    (await action(0, "quiz", { answers: questions.map((q) => q.answer) }))
      .status,
    "NOT ELIGIBLE",
  );
  assert.equal(
    (await post("reset-quiz", { team: 1, reason: "Retry after interruption" }))
      .ok,
    true,
  );
  assert.equal(
    (await action(0, "quiz", { answers: questions.map((q) => q.answer) }))
      .status,
    "ACCEPTED",
  );
  for (let i = 0; i < 4; i++)
    assert.equal(
      (await action(0, "code", { code: "wrong" })).status,
      "INCORRECT",
    );
  assert.equal((await action(0, "hint")).status, "ACCEPTED");
  assert.equal((await action(0, "code", { code: "OMEGA" })).status, "ACCEPTED");
  puzzleState = (
    await call("/api/state", null, { authorization: "Bearer " + tokens[0] })
  ).private.puzzle;
  assert.equal(puzzleState.secret, "Secret payload");
  assert.equal((await action(0, "leak")).status, "ACCEPTED");
  assert.equal((await action(0, "leak")).status, "ALREADY TAKEN");
  const afterLeak = await call("/api/admin/state", null, admin);
  assert.equal(afterLeak.game.leaks[0].secret, "Secret payload");
  assert.equal(afterLeak.board.find((t) => t.id === 2).scores[3], 62);
  assert.equal(afterLeak.board.find((t) => t.id === 1).treasury, 972);
  const ctl = (type, b = {}) => post("control", { type, ...b }),
    cmd = (i, type, b = {}) =>
      call(
        "/api/action",
        { requestId: id(), type, ...b },
        { authorization: "Bearer " + tokens[i] },
      ),
    read = (i) =>
      call("/api/state", null, { authorization: "Bearer " + tokens[i] });
  assert.ok((await call("/api/state")).error);
  assert.deepEqual(await call("/api/display"), { waiting: true });
  const roster = await call("/api/roster");
  assert.equal(roster.length, 12);
  assert.ok(roster.every((t) => Object.keys(t).sort().join(",") === "id,name"));
  for (const route of [
    "/api/admin/backup",
    "/api/admin/state",
    "/api/admin/teams",
  ]) {
    const response = await fetch(base + route, {
      headers: { authorization: "Bearer " + tokens[0] },
    });
    assert.equal(response.status, 403);
  }
  const backup = await call("/api/admin/backup", null, admin);
  assert.ok(backup.teams.every((t) => !Object.hasOwn(t, "code")));
  const screen = await call("/api/display", null, {
    authorization: "Bearer " + tokens[0],
  });
  assert.ok(screen.prices.length && !screen.board && !screen.members);
  assert.ok(!(await read(0)).members.some((t) => t.id === 4));
  assert.equal((await read(0)).board, undefined);
  assert.equal((await ctl("alliance", { team: 1 })).status, "Saved");
  assert.equal((await read(0)).members.length, 1);
  assert.equal((await cmd(0, "propose", { target: 2 })).status, "Accepted");
  const offer = (await read(1)).offers[0];
  assert.equal(
    (await cmd(1, "accept", { offer: offer.id })).status,
    "Accepted",
  );
  assert.equal(
    (await cmd(0, "transfer", { target: 2, asset: "Cash", amount: 10 })).status,
    "Accepted",
  );
  const queue = async (type, approve, patch = {}) => {
    const st = await call("/api/admin/state", null, admin);
    const q = st.requests.find(
      (q) => q.body.type === type && q.status === "Pending",
    );
    assert.ok(q, type);
    assert.equal(
      (await ctl("decision", { id: q.id, approve, patch })).status,
      "Saved",
    );
  };
  assert.equal((await cmd(0, "loan", { amount: 100 })).status, "Pending");
  assert.equal((await read(0)).me.liabilities, 0);
  await queue("loan", true, { amount: 80 });
  assert.equal((await read(0)).me.liabilities, 80);
  assert.equal((await cmd(0, "grant", { amount: 10 })).status, "Pending");
  await queue("grant", false);
  assert.equal(
    (
      await ctl("publishFile", {
        title: "Market report",
        intel: "Vault private",
        price: 2,
      })
    ).status,
    "Saved",
  );
  const f = (await read(0)).files[0];
  assert.equal(f.intel, undefined);
  await cmd(0, "file", { file: f.id, amount: 2 });
  await queue("file", true);
  assert.equal((await read(0)).files[0].intel, "Vault private");
  assert.equal((await read(1)).files[0].intel, undefined);
  assert.equal(
    (await cmd(0, "covert", { file: f.id, target: 4 })).status,
    "Accepted",
  );
  assert.ok((await cmd(0, "covert", { file: f.id, target: 4 })).error);
  assert.equal(
    (
      await ctl("resolution", {
        title: "Stimulus",
        effect: "Stimulus",
        amount: 5,
        target: 1,
      })
    ).status,
    "Saved",
  );
  const bill = (await read(0)).bills[0];
  await cmd(0, "ballot", { bill: bill.id, joint: true, choice: "FOR" });
  assert.ok((await read(1)).bills[0].voted);
  let before = (await read(0)).me.treasury;
  await ctl("finalizeVote", { id: bill.id });
  assert.equal((await read(0)).me.treasury, before + 5);
  assert.equal((await cmd(0, "betray")).status, "Pending");
  await queue("betray", true);
  assert.equal((await read(1)).members.length, 1);
  assert.ok(
    (await cmd(0, "transfer", { target: 2, asset: "Cash", amount: 1 })).error,
  );
  await ctl("phase", { turn: 2, mode: "War Phase", open: true });
  assert.equal((await read(0)).me.liabilities, 66.4);
  assert.equal(
    (await cmd(0, "war", { operation: "Cyber attack", target: 4 })).status,
    "Pending",
  );
  await queue("war", true);
  await ctl("phase", { turn: 2, mode: "Final Summit", open: false });
  assert.ok(
    (await cmd(0, "trade", { asset: "Gold", side: "buy", qty: 100 })).error,
  );
  await ctl("settle");
  assert.equal((await read(0)).me.liabilities, 0);
  assert.ok((await ctl("news", { text: "late" })).error);
  await call("/api/logout", {}, { authorization: "Bearer " + tokens[0] });
  assert.ok((await read(0)).error);
  assert.ok((await post("reset", { pin: "wrong", confirm: "RESET" })).error);
  assert.ok((await read(1)).me);
  assert.ok((await post("reset", { pin, confirm: "RESET" })).ok);
  assert.ok((await read(1)).error);
  console.log(
    "Passed scoped access, legacy cards/dossiers, alliance revocation, funding, vault, UN, conflict, settlement, and logout.",
  );
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    child.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  });
