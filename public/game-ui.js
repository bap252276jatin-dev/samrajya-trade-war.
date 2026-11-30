"use strict";
const gameLabels = {
  card: "Submit card",
  power: "Choose power",
  quiz: "Quiz",
  code: "Submit code",
  hint: "Buy hint",
  leak: "Pay leak fee",
  lend: "Lend to team",
};
function resultBlock() {
  const g = state.game;
  return `${g.leaks.length ? `<section class="panel"><div class="eyebrow">PUBLIC LEAKS</div><h3>Shadow Files</h3>${g.leaks.map((l) => `<div class="market-row"><span class="row-name"><strong>${esc(l.country)}</strong><small>${esc(l.secret)}</small></span></div>`).join("")}</section>` : ""}${g.reveal ? `<section class="panel"><div class="eyebrow">THE REVEAL</div><h3>Alliance outcomes</h3>${g.reveal.map((a) => `<div class="market-row"><span class="row-name"><strong>${esc(a.alliance)} · ${esc(a.name)}</strong><small>${a.forced ? "Early leak · alliance counts as Betray" : a.members.map((m) => `${esc(state.board.find((t) => t.id === m.team)?.name)}: ${esc(m.card)}`).join(" · ")}</small></span></div>`).join("")}</section>` : ""}${
    g.voteResult
      ? `<section class="panel" style="margin-top:16px"><div class="eyebrow">UN VOTE</div><h3>Resolution ${esc(g.voteResult.winner)}</h3><p class="hint">${esc(g.resolutions[g.voteResult.winner])} · ${Object.entries(
          g.voteResult.totals,
        )
          .map(([k, v]) => `${esc(k)}: ${v}`)
          .join(
            " · ",
          )}</p><p class="hint">Archived ballot from the earlier event format.</p></section>`
      : ""
  }`;
}
function court() {
  const m = state.me,
    g = state.game;
  if (!m)
    return `${title("YOUR COURT", "Enter the game", "Sign in to make decisions for your team.")}<section class="panel"><button class="button primary" id="court-login">Team login ↗</button></section>`;
  let content = "";
  if (g.phase === 3) {
    content = `<div class="two-col"><section class="panel form-panel"><div class="eyebrow">CHAPTER 03</div><h3>Choose your card</h3><p class="hint">Your choice stays sealed until the organizer reveals all cards.</p>${m.game.cardSubmitted ? '<div class="notice">Your card is sealed.</div>' : `<div class="segmented"><button id="honour-card" ${g.switches.card ? "" : "disabled"}>Honour</button><button id="betray-card" ${g.switches.card ? "" : "disabled"}>Betray</button></div>`}<p class="hint">${g.switches.card ? "Submissions are open." : "Submissions are closed."} ${g.cardCount}/12 cards sealed.</p>${m.role === "Power House" ? `<h3 style="margin-top:24px">Choose your power</h3>${m.game.selectedPower !== null ? `<p class="hint">Selected: ${esc(m.game.powers[m.game.selectedPower].name)}</p>` : m.game.powers.map((p, i) => (p.name ? `<div class="market-row"><span class="row-name"><strong>${esc(p.name)}</strong><small>${esc(p.description)}</small></span><button class="button secondary power-choice" data-choice="${i}" ${g.switches.power ? "" : "disabled"}>Choose</button></div>` : "")).join("") || '<p class="hint">Powers have not been configured yet.</p>'}` : ""}</section><section class="panel"><div class="eyebrow">THE HIDDEN INTENT</div><h3>Four possible outcomes</h3>${["The Unbroken Oath · no betrayers", "The Lone Defector · one betrayer", "The Fallen Pact · two betrayers", "The Empty Throne · three betrayers"].map((x) => `<div class="market-row">${esc(x)}</div>`).join("")}</section></div>`;
  } else if (g.phase === 4) {
    const p = m.game.puzzle;
    content = !p
      ? '<section class="panel"><h3>Shadow Files</h3><p class="hint">Your dossier has not been configured yet.</p></section>'
      : `<div class="two-col"><section class="panel form-panel"><div class="eyebrow">CHAPTER 04</div><h3>Security clearance</h3>${p.cleared ? '<p class="hint up">Clearance complete.</p>' : p.locked ? '<div class="notice">Clearance locked. Ask an organizer to reset it.</div>' : `${p.questions.map((q, i) => `<label for="quiz-${i}">${esc(q)}</label><input id="quiz-${i}" maxlength="200">`).join("")}<button class="button primary" id="submit-quiz" ${g.switches.quiz ? "" : "disabled"}>Submit answers ↗</button>`}</section><section class="panel form-panel"><div class="eyebrow">CLASSIFIED</div><h3>Decryption</h3>${p.cleared ? `<p class="dossier-story">${esc(p.story).replace(/\[\[([^\]]+)\]\]/g, "<mark>$1</mark>")}</p><label for="dossier-code">Enter code</label><input id="dossier-code" maxlength="100"><button class="button primary" id="submit-code" ${g.switches.code && !p.unlocked ? "" : "disabled"}>Submit code ↗</button> <button class="button secondary" id="buy-hint" ${g.switches.hint ? "" : "disabled"}>Buy hint ↗</button><p class="hint">Wrong attempts: ${p.wrong}. ${p.hints.map((h) => esc(h)).join(" · ")}</p>${p.unlocked ? `<div class="notice"><strong>${esc(p.target)}'s secret</strong><p>${esc(p.secret)}</p></div><button class="button secondary" id="leak-secret" ${g.switches.leak && !p.leaked ? "" : "disabled"}>Publish secret ↗</button>` : ""}` : '<p class="hint">Complete security clearance to open your story.</p>'}</section></div>`;
  } else if (g.phase === 5) {
    content = `<section class="panel form-panel"><h3>Lend to a team</h3><label for="lend-team">Borrower</label><select id="lend-team">${state.board
      .filter((t) => t.id !== m.id && t.country)
      .map(
        (t) =>
          `<option value="${t.id}">${esc(t.name)} · ${esc(t.country)}</option>`,
      )
      .join(
        "",
      )}</select><label for="lend-amount">Amount in $B</label><input id="lend-amount" type="number" min="0.1" step="0.1" value="150"><label for="lend-rate">Negotiated interest (%)</label><input id="lend-rate" type="number" min="0" max="100" step="0.1" value="0"><button class="button secondary" id="lend" ${g.switches.lend ? "" : "disabled"}>Lend ↗</button><p class="hint">Repay outstanding balances in Finance &amp; UN.</p></section>`;
  } else
    content =
      '<section class="panel"><h3>Your next move</h3><p class="hint">The organizer will open actions for the current chapter when they are ready.</p></section>';
  return `${title("YOUR COURT", "Your next move", "Make decisions for your country.")} ${teamSummary()}<div id="game-message" class="notice" role="status" hidden></div><div id="pending-game"></div>${content}<div style="margin-top:16px">${resultBlock()}</div>`;
}
function wireCourt() {
  if (!state.me) {
    $("#court-login").onclick = openLogin;
    return;
  }
  const key = "samrajya-game-pending-" + state.me.id;
  let pending;
  try {
    pending = JSON.parse(sessionStorage.getItem(key) || "null");
  } catch {
    pending = null;
  }
  const showPending = () => {
    const el = $("#pending-game");
    el.innerHTML = pending
      ? '<div class="notice">A previous action needs confirmation. <button class="button secondary" id="retry-game">Retry action ↗</button></div>'
      : "";
    if (pending) $("#retry-game").onclick = () => send(pending);
  };
  async function send(body) {
    const msg = $("#game-message");
    if (pending && body !== pending) {
      msg.hidden = false;
      msg.textContent = "Retry the pending action first.";
      return;
    }
    pending = body;
    sessionStorage.setItem(key, JSON.stringify(body));
    try {
      const result = await api("/api/game/action", body);
      pending = null;
      sessionStorage.removeItem(key);
      await refresh(false);
      paint();
      const target = $("#game-message");
      target.hidden = false;
      target.textContent = result.status || result.error;
    } catch {
      msg.hidden = false;
      msg.textContent = "Connection lost. Retry the pending action.";
      showPending();
    }
  }
  const submit = (type, params = {}) =>
    send({ requestId: crypto.randomUUID(), type, ...params });
  showPending();
  document.querySelectorAll(".power-choice").forEach(
    (btn) =>
      (btn.onclick = () => {
        if (confirm("Choose this power?"))
          submit("power", { choice: Number(btn.dataset.choice) });
      }),
  );
  for (const choice of ["honour", "betray"]) {
    const btn = $("#" + choice + "-card");
    if (btn)
      btn.onclick = () => {
        if (
          confirm(
            `Seal your ${choice.toUpperCase()} card? You cannot change it.`,
          )
        )
          submit("card", { choice });
      };
  }
  if ($("#submit-quiz"))
    $("#submit-quiz").onclick = () =>
      submit("quiz", {
        answers: Array.from({ length: 5 }, (_, i) => $("#quiz-" + i).value),
      });
  if ($("#submit-code"))
    $("#submit-code").onclick = () =>
      submit("code", { code: $("#dossier-code").value });
  if ($("#buy-hint")) $("#buy-hint").onclick = () => submit("hint");
  if ($("#leak-secret"))
    $("#leak-secret").onclick = () => {
      if (confirm("Pay the leak fee and publish this secret?")) submit("leak");
    };
  if ($("#lend"))
    $("#lend").onclick = () =>
      submit("lend", {
        amount: $("#lend-amount").value,
        counterparty: $("#lend-team").value,
        rate: $("#lend-rate").value,
      });
}
async function adminGame() {
  const g = await api("/api/admin/game", null, true);
  if (
    g.error ||
    role() !== "admin" ||
    tab !== "Round desk" ||
    !$("#round-desk")
  )
    return;
  const section = document.createElement("section");
  section.className = "panel form-panel table-wrap";
  section.style.marginTop = "16px";
  section.innerHTML = `<div class="eyebrow">ROUND ACTIONS</div><h3>Betrayal & funding controls</h3><p class="hint">${g.cardCount}/12 cards sealed. Choices remain hidden until revealed.</p><div class="segmented action-switches">${Object.entries(
    gameLabels,
  )
    .map(
      ([k, v]) =>
        `<button class="game-switch" data-action="${k}" data-open="${!!g.switches[k]}">${esc(v)}: ${g.switches[k] ? "open" : "closed"}</button>`,
    )
    .join(
      "",
    )}</div><p class="hint">Switches only open during their matching round and close when the round changes.</p><div class="two-col"><div><h3>Sealed cards</h3><button class="button secondary" id="reveal-cards">Reveal cards ↗</button><label for="forced-alliance">Alliance with an early leak</label><select id="forced-alliance">${["A1", "A2", "A3", "A4"].map((a) => `<option>${a}</option>`).join("")}</select><label for="forced-reason">Reason</label><input id="forced-reason" maxlength="300"><button class="button secondary" id="forced-on">Mark forced betrayal</button> <button class="button secondary" id="forced-off">Clear mark</button><p class="hint">Marked: ${
    Object.entries(g.forced)
      .filter(([, v]) => v)
      .map(([k]) => esc(k))
      .join(", ") || "none"
  }</p></div><div><h3>Finance &amp; UN</h3><p>Publish and finalize resolutions or adjust lending rules in Master control.</p></div></div><h3 style="margin-top:24px">Power House powers</h3><table><thead><tr><th>Name</th><th>Description</th><th>Benefit $B</th></tr></thead><tbody>${g.powers.map((p, i) => `<tr data-power="${i}"><td><input data-field="name" aria-label="Power ${i + 1} name" value="${esc(p.name)}"></td><td><input data-field="description" aria-label="Power ${i + 1} description" value="${esc(p.description)}"></td><td><input type="number" data-field="benefit" aria-label="Power ${i + 1} benefit" value="${p.benefit}"></td></tr>`).join("")}</tbody></table><button class="button secondary" id="save-powers">Save powers</button><label for="power-team">Resolve selected power</label><select id="power-team">${Object.entries(
    g.powerChoices,
  )
    .map(
      ([id, choice]) =>
        `<option value="${id}">${esc(state.board.find((t) => t.id === Number(id))?.name)} · ${esc(g.powers[choice]?.name)}</option>`,
    )
    .join(
      "",
    )}</select><label for="power-reason">Reason</label><input id="power-reason" maxlength="300"><button class="button secondary" id="power-triggered">Triggered</button> <button class="button secondary" id="power-failed">Failed (compensation)</button><h3 style="margin-top:24px">Betrayal outcome table</h3><table><thead><tr><th>Outcome</th><th>Honour $B</th><th>Honour diplomacy</th><th>Betray $B</th><th>Betray diplomacy</th></tr></thead><tbody>${g.outcomes.map((o, i) => `<tr data-outcome="${i}"><td>${esc(o.name)}</td>${["honourMoney", "honourDiplomacy", "betrayMoney", "betrayDiplomacy"].map((k) => `<td><input type="number" data-key="${k}" aria-label="${esc(o.name + " " + k)}" value="${o[k]}"></td>`).join("")}</tr>`).join("")}</tbody></table><button class="button secondary" id="save-outcomes">Save outcomes</button><h3 style="margin-top:24px">Chapter settings</h3><div class="guide-grid">${[
    ["imfRate", "IMF interest %"],
    ["imfCeiling", "IMF ceiling $B"],
    ["smallGrant", "Small grant cap $B"],
    ["largeGrant", "Large grant cap $B"],
    ["nuclearLimit", "Nuclear funding limit $B"],
    ["lendingUnit", "Lending points bracket $B"],
    ["hintCost", "Hint cost $B"],
    ["leakFee", "Leak fee $B"],
    ["freeAttempts", "Free wrong attempts"],
    ["wrongFee", "Extra wrong attempt fee $B"],
    ["powerCompensation", "Power compensation $B"],
  ]
    .map(
      ([k, label]) =>
        `<div><label for="setting-${k}">${label}</label><input id="setting-${k}" type="number" min="0" value="${g.settings[k]}"></div>`,
    )
    .join(
      "",
    )}</div><button class="button secondary" id="save-game-settings">Save funding settings</button><div id="game-admin-message" class="notice" role="status" hidden></div>`;
  $("#round-desk").append(section);
  const post = async (path, body) => {
    const r = await api("/api/admin/" + path, body, true);
    if (r.error) {
      $("#game-admin-message").hidden = false;
      $("#game-admin-message").textContent = r.error;
      return;
    }
    await refresh(false);
    admin();
  };
  section.querySelectorAll(".game-switch").forEach(
    (btn) =>
      (btn.onclick = () =>
        post("game-switch", {
          action: btn.dataset.action,
          open: btn.dataset.open !== "true",
        })),
  );
  $("#reveal-cards").onclick = () => {
    if (confirm("Reveal all cards and apply outcomes?"))
      post("reveal-cards", {});
  };
  for (const [id, forced] of [
    ["forced-on", true],
    ["forced-off", false],
  ])
    $("#" + id).onclick = () =>
      post("forced-betrayal", {
        alliance: $("#forced-alliance").value,
        reason: $("#forced-reason").value,
        forced,
      });
  $("#save-powers").onclick = () =>
    post("powers", {
      powers: [...section.querySelectorAll("[data-power]")].map((row) =>
        Object.fromEntries(
          [...row.querySelectorAll("input")].map((x) => [
            x.dataset.field,
            x.value,
          ]),
        ),
      ),
    });
  for (const [id, triggered] of [
    ["power-triggered", true],
    ["power-failed", false],
  ])
    $("#" + id).onclick = () =>
      post("resolve-power", {
        team: $("#power-team").value,
        reason: $("#power-reason").value,
        triggered,
      });
  $("#save-outcomes").onclick = () =>
    post("outcomes", {
      outcomes: [...section.querySelectorAll("[data-outcome]")].map((row) =>
        Object.fromEntries(
          [...row.querySelectorAll("input")].map((x) => [
            x.dataset.key,
            x.value,
          ]),
        ),
      ),
    });
  $("#save-game-settings").onclick = () =>
    post(
      "game-settings",
      Object.fromEntries(
        [
          "imfRate",
          "imfCeiling",
          "smallGrant",
          "largeGrant",
          "nuclearLimit",
          "lendingUnit",
          "hintCost",
          "leakFee",
          "freeAttempts",
          "wrongFee",
          "powerCompensation",
        ].map((k) => [k, $("#setting-" + k).value]),
      ),
    );
  adminPuzzle();
}
function adminPuzzle() {
  const section = document.createElement("section");
  section.className = "panel form-panel";
  section.style.marginTop = "16px";
  section.innerHTML = `<div class="eyebrow">CHAPTER 04</div><h3>Shadow Files editor</h3><p class="hint">Configure one private dossier per team. Wrap story words in [[double brackets]] to highlight them. Targets and codes must be unique.</p><div class="two-col"><div><label for="puzzle-team">Dossier team</label><select id="puzzle-team">${state.board
    .slice()
    .sort((a, b) => a.id - b.id)
    .map((t) => `<option value="${t.id}">${esc(t.name)}</option>`)
    .join(
      "",
    )}</select><button class="button secondary" id="load-puzzle">Load dossier</button><label for="puzzle-target">Target team</label><select id="puzzle-target">${state.board
    .slice()
    .sort((a, b) => a.id - b.id)
    .map(
      (t) =>
        `<option value="${t.id}">${esc(t.name)} · ${esc(t.country || "unassigned")}</option>`,
    )
    .join(
      "",
    )}</select>${Array.from({ length: 5 }, (_, i) => `<label for="question-${i}">Question ${i + 1}</label><input id="question-${i}" maxlength="300"><label for="answer-${i}">Answer ${i + 1}</label><input id="answer-${i}" maxlength="200">`).join("")}</div><div><label for="puzzle-story">Story</label><textarea id="puzzle-story" rows="8" maxlength="5000"></textarea><label for="puzzle-code">Decryption code</label><input id="puzzle-code" maxlength="100"><label for="puzzle-secret">Target secret</label><textarea id="puzzle-secret" rows="4" maxlength="1000"></textarea><label for="puzzle-hints">Hints, one per line</label><textarea id="puzzle-hints" rows="4"></textarea><button class="button primary" id="save-puzzle">Save dossier ↗</button><label for="reset-reason">Reason for resetting locked clearance</label><input id="reset-reason" maxlength="300"><button class="button secondary" id="reset-quiz">Reset clearance</button></div></div><div id="puzzle-admin-message" class="hint" role="status"></div>`;
  $("#round-desk").append(section);
  const field = (id) => section.querySelector("#" + id),
    message = section.querySelector("#puzzle-admin-message");
  field("load-puzzle").onclick = async () => {
    const r = await api(
        "/api/admin/puzzle?team=" +
          encodeURIComponent(field("puzzle-team").value),
        null,
        true,
      ),
      p = r.puzzle;
    if (!p) {
      message.textContent = "No dossier configured for this team.";
      return;
    }
    field("puzzle-target").value = p.targetId;
    p.questions.forEach((q, i) => {
      field("question-" + i).value = q.question;
      field("answer-" + i).value = q.answer;
    });
    field("puzzle-story").value = p.story;
    field("puzzle-code").value = p.code;
    field("puzzle-secret").value = p.secret;
    field("puzzle-hints").value = p.hints.join("\n");
    message.textContent = "Dossier loaded.";
  };
  field("save-puzzle").onclick = async () => {
    const r = await api(
      "/api/admin/puzzle",
      {
        team: field("puzzle-team").value,
        targetId: field("puzzle-target").value,
        questions: Array.from({ length: 5 }, (_, i) => ({
          question: field("question-" + i).value,
          answer: field("answer-" + i).value,
        })),
        story: field("puzzle-story").value,
        code: field("puzzle-code").value,
        secret: field("puzzle-secret").value,
        hints: field("puzzle-hints")
          .value.split("\n")
          .map((x) => x.trim())
          .filter(Boolean),
      },
      true,
    );
    message.textContent = r.error || "Dossier saved.";
  };
  field("reset-quiz").onclick = async () => {
    const r = await api(
      "/api/admin/reset-quiz",
      { team: field("puzzle-team").value, reason: field("reset-reason").value },
      true,
    );
    message.textContent = r.error || "Clearance reset.";
  };
}
