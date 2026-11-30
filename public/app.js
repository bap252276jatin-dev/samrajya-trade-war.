"use strict";
const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (x) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[x],
    );
const money = (n) =>
  "$" +
  Number(n).toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }) +
  "B";
const num = (n) => Number(n).toLocaleString("en-US");
const pct = (c) =>
  Math.abs(c) < 0.00005
    ? "– 0.00%"
    : (c > 0 ? "▲ +" : "▼ ") + (c * 100).toFixed(2) + "%";
let skew = 0; // server clock minus browser clock, so timers follow server time
const badge =
  '<span class="badge"><img src="/udyamita-logo.png" alt="Udyamita" onerror="this.parentNode.textContent=\'✺ Udyamita\'"></span>';
let sortBy = "composite",
  state,
  tab = "Overview",
  projector = false,
  key = "",
  epoch = 0,
  ver = 0,
  waiting = false,
  toastTimer;
const role = () =>
  location.hash === "#/admin"
    ? "admin"
    : location.hash === "#/display"
      ? "display"
      : "team";
const token = () => localStorage.getItem("samrajya-token") || "",
  pin = () => sessionStorage.getItem("samrajya-pin") || "";
async function api(path, data) {
  const r = await fetch(path, {
    method: data ? "POST" : "GET",
    cache: "no-store",
    headers: {
      "content-type": "application/json",
      ...(role() === "admin"
        ? { "x-admin-pin": pin() }
        : {
            authorization: "Bearer " + token(),
            ...(role() === "display" && pin() ? { "x-admin-pin": pin() } : {}),
          }),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  const serverDate = Date.parse(r.headers.get("date") || "");
  if (serverDate) skew = serverDate - Date.now();
  const v = await r.json();
  if (!r.ok && arguments[2] === true)
    return { error: v.error || "Request failed" };
  if (!r.ok)
    throw Object.assign(Error(v.error || "Request failed"), {
      status: r.status,
    });
  return v;
}
function toast(s) {
  $("#toast").textContent = s;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#toast").textContent = ""), 4000);
}
const options = (items) =>
  items
    .map((x) =>
      Array.isArray(x)
        ? '<option value="' + esc(x[0]) + '">' + esc(x[1]) + "</option>"
        : "<option>" + esc(x) + "</option>",
    )
    .join("");
const select = (name, label, items) =>
  "<label>" +
  esc(label) +
  '<select name="' +
  name +
  '">' +
  options(items) +
  "</select></label>";
const input = (name, label, type = "text", value = "", extra = "required") =>
  "<label>" +
  esc(label) +
  '<input name="' +
  name +
  '" type="' +
  type +
  '" value="' +
  esc(value) +
  '" ' +
  extra +
  "></label>";
const form = (type, title, fields, button, hint = "") =>
  '<form class="portal-card" data-command="' +
  type +
  '"><h3>' +
  esc(title) +
  "</h3>" +
  (hint ? "<p>" + esc(hint) + "</p>" : "") +
  fields +
  '<button class="button primary">' +
  esc(button) +
  "</button></form>";
const card = (title, body) =>
  '<article class="portal-card"><h3>' +
  esc(title) +
  "</h3>" +
  body +
  "</article>";
const metric = (l, v) =>
  '<div class="metric"><span>' +
  esc(l) +
  "</span><strong>" +
  esc(v) +
  "</strong></div>";
const names = ["Military", "Economy", "Tech", "Diplomacy", "Stability"];
const holdingsList = (inv) => {
  const held = Object.entries(inv || {}).filter(([, n]) => n > 0);
  return (
    '<div class="holdings"><span>Commodities</span>' +
    (held.length
      ? held
          .map(
            ([a, n]) =>
              '<span class="chip"><b>' + esc(a) + "</b> " + num(n) + "</span>",
          )
          .join("")
      : '<span class="chip empty">None held</span>') +
    "</div>"
  );
};
const groupHeld = (asset) =>
  state.members.reduce((n, t) => n + (t.inventory?.[asset] || 0), 0);
const groupCash = () => state.members.reduce((n, t) => n + t.treasury, 0);
const exchangeRows = (withHeld) =>
  state.prices
    .map((p) => {
      const held = withHeld ? groupHeld(p.asset) : 0;
      return (
        '<div class="metric"><span>' +
        esc(p.asset) +
        (held ? '<small class="held">you hold ' + num(held) + "</small>" : "") +
        '</span><strong>$' +
        num(p.price) +
        ' <em class="chg ' +
        (p.change > 0.00005 ? "up" : p.change < -0.00005 ? "down" : "") +
        '">' +
        pct(p.change) +
        "</em></strong></div>"
      );
    })
    .join("");
// One plain-language line telling a team what to do right now.
function nowCard() {
  const m = state.mode,
    ph = state.phase;
  let head, text, go;
  if (m === "Final Summit") {
    head = "Final Summit";
    text = "Trading is over. Settle with allies and repay your debt.";
    go = "Finance & UN";
  } else if (m === "War Phase") {
    head = "War Phase is live";
    text = "Choose one operation and a rival. Each costs $20B.";
    go = "War Room";
  } else if (ph === 3) {
    head = "Sealed card round";
    text = "Choose Honour or Betray. You can choose only once.";
    go = "Round actions";
  } else if (ph === 4) {
    head = "Shadow Files round";
    text = "Clear the quiz first, then enter your decryption code.";
    go = "Round actions";
  } else if (ph === 5) {
    head = "Lending and UN round";
    text = "Apply for a loan or grant, and cast your vote.";
    go = "Finance & UN";
  } else if (state.open) {
    head = "Market is open";
    text = "Buy or sell commodities in the Bazaar.";
    go = "Bazaar";
  } else {
    head = "Standing by";
    text = "Waiting for the organizers to open the next round.";
  }
  const offer = state.offers.some((o) => o.to === state.me.id);
  return (
    '<section class="now"><div class="kicker">What to do now</div><h3>' +
    esc(head) +
    "</h3><p>" +
    esc(text) +
    "</p>" +
    (offer
      ? '<p class="alert-line">You have a treaty offer waiting.</p><button type="button" class="btn2" data-tab="Diplomacy">Open Diplomacy</button> '
      : "") +
    (go
      ? '<button type="button" class="btn2 go" data-tab="' +
        esc(go) +
        '">Go to ' +
        esc(go) +
        " →</button>"
      : "") +
    "</section>"
  );
}
const buildStats = (t) =>
  card(
    t.flag + " " + (t.country || t.name),
    '<div class="kicker">' +
      esc(t.name) +
      "</div>" +
      metric("Cash", money(t.treasury)) +
      metric("Commodity holdings", money(t.holdings)) +
      metric("Debt", money(t.liabilities)) +
      metric("Net worth", money(t.net)) +
      holdingsList(t.inventory) +
      t.scores
        .map(
          (v, i) =>
            '<div class="metric">' +
            names[i] +
            '<meter min="0" max="100" value="' +
            v +
            '"></meter>' +
            v +
            "</div>",
        )
        .join(""),
  );
function login(admin, roster = []) {
  $("#app").innerHTML =
    '<div class="login-world"><div class="entry"><section class="entry-art"><div>' +
    badge +
    '<h1>SAMRAJYA</h1><h2>Trade &amp; War</h2></div><img class="palace-scene" src="/palace.svg" alt=""><div class="kicker art-foot">✦ &nbsp; Rise of Empires &nbsp; ✦</div></section><form class="entry-form"><div class="kicker">Royal Secretariat &nbsp; / &nbsp; Access</div><h2>' +
    (admin ? "Organizer access" : "Team Login Portal") +
    "</h2><p>" +
    (admin
      ? "Sign in to the control room."
      : "Select your delegation and enter your private team code.") +
    "</p>" +
    (admin
      ? ""
      : select(
          "name",
          "Delegation",
          roster.map((t) => t.name),
        )) +
    input(
      "code",
      admin ? "Admin PIN" : "Secret team code",
      "password",
      "",
      'required autocomplete="current-password"',
    ) +
    '<p class="auth-error" role="alert"></p><button class="button primary wide">' +
    (admin ? "Open Admin Panel" : "Enter War Room") +
    " &nbsp; →</button></form></div></div>";
  $(".entry-form").onsubmit = async (e) => {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(e.target));
    try {
      if (admin) {
        sessionStorage.setItem("samrajya-pin", b.code);
        await api("/api/admin/state");
      } else {
        const r = await api("/api/login", b);
        localStorage.setItem("samrajya-token", r.token);
      }
      tab = "Overview";
      key = "";
      await load(true);
    } catch (err) {
      if (admin) sessionStorage.removeItem("samrajya-pin");
      $(".auth-error").textContent = err.message;
    }
  };
}
function news() {
  return card(
    "News wire",
    state.news.length
      ? state.news
          .slice(0, 8)
          .map((n) => "<p>" + esc(n.text) + "</p>")
          .join("")
      : "<p>No bulletins yet.</p>",
  );
}
const teams = (other = false) =>
  state.roster
    .filter((t) => !other || t.id !== state.me?.id)
    .map((t) => [t.id, t.name + (t.country ? " · " + t.country : "")]);
const assets = () => state.prices.map((a) => a.asset);
const currentView = "admin",
  refresh = () => load(true),
  admin = () => {},
  paint = () => {},
  title = () => "",
  teamSummary = () => "",
  openLogin = () => route();
function overview() {
  let m = state.members;
  return (
    nowCard() +
    (m.length > 1
      ? '<section class="bloc"><div class="kicker">ALLIANCE BLOC ACTIVE</div><h3>' +
        m
          .map((x) => esc(x.flag + " " + (x.country || x.name)))
          .join(" &nbsp;·&nbsp; ") +
        "</h3>" +
        metric("Pooled cash", money(m.reduce((n, t) => n + t.treasury, 0))) +
        metric(
          "Combined power",
          m.reduce((n, t) => n + t.scores.reduce((a, b) => a + b, 0), 0),
        ) +
        "</section>"
      : '<div class="kicker">Individual command</div>') +
    '<div class="tiles">' +
    m.map(buildStats).join("") +
    "</div>" +
    news()
  );
}
function market() {
  return (
    '<div class="forms">' +
    card(
      "Live exchange",
      exchangeRows(true),
    ) +
    form(
      "trade",
      "Market order",
      select("side", "Side", ["buy", "sell"]) +
        select("asset", "Commodity", assets()) +
        input(
          "qty",
          "Units (multiples of 100)",
          "number",
          1000,
          'min="100" step="100" required',
        ) +
        '<div class="chips quick">' +
        [1000, 10000, 100000]
          .map(
            (n) =>
              '<button type="button" class="btn2" data-qty="' +
              n +
              '">' +
              num(n) +
              "</button>",
          )
          .join("") +
        '<button type="button" class="btn2" data-qty="max">Max</button></div><p class="estimate" aria-live="polite"></p>',
      "Place order",
    ) +
    form(
      "bid",
      state.members.length > 1 ? "Coordinated bloc bid" : "Market bid",
      select("asset", "Commodity", assets()) +
        input("qty", "Units", "number", 100, 'step="100" min="100" required') +
        input("limit", "Maximum unit price ($)", "number", 1000000),
      "Submit bid",
      "Fills at market price if within your limit.",
    ) +
    "</div>"
  );
}
function diplomacy() {
  let m = state.members;
  return (
    '<div class="forms">' +
    (m.length > 1
      ? form(
          "transfer",
          "Transfer to an ally",
          select(
            "target",
            "Recipient",
            m.filter((x) => x.id !== state.me.id).map((x) => [x.id, x.name]),
          ) +
            select("asset", "Resource", ["Cash", ...assets()]) +
            input("amount", "Amount ($B for cash)", "number", 1),
          "Transfer",
        ) +
        form("break", "Leave the alliance", "", "Dissolve alliance") +
        form(
          "betray",
          "Covert betrayal",
          "",
          "Request betrayal",
          "Seize part of the shared resources and dissolve the pact.",
        )
      : "") +
    form(
      "propose",
      "Propose a treaty",
      select(
        "target",
        "Solo delegation",
        teams(true).filter(
          ([id]) => !state.roster.find((x) => x.id === id).alliance,
        ),
      ),
      "Send proposal",
    ) +
    state.offers
      .filter((o) => o.to === state.me.id)
      .map((o) =>
        form(
          "accept",
          "Treaty from " + state.roster.find((t) => t.id === o.from).name,
          input("offer", "", "hidden", o.id),
          "Accept treaty",
        ),
      )
      .join("") +
    "</div>"
  );
}
function files() {
  return (
    '<div class="forms">' +
    state.files
      .map((f) =>
        f.intel
          ? form(
              "covert",
              "Shadow Vault · " + f.title,
              input("file", "", "hidden", f.id) +
                select("target", "Rival delegation", teams(true)),
              f.used ? "Operation spent" : "Execute operation",
              f.intel,
            )
          : form(
              "file",
              f.title,
              input("file", "", "hidden", f.id) +
                input(
                  "amount",
                  "Offer ($B)",
                  "number",
                  f.price,
                  'step=".1" min=".1" required',
                ),
              "Request file",
              "Encrypted · asking price " + money(f.price),
            ),
      )
      .join("") +
    (state.files.length
      ? ""
      : card("Shadow Vault", "<p>No files are on offer yet.</p>")) +
    "</div>"
  );
}
function finance() {
  return (
    '<div class="forms">' +
    form(
      "loan",
      "IMF loan",
      input("amount", "Principal ($B)", "number", 100),
      "Apply for loan",
    ) +
    form(
      "grant",
      "Development grant",
      input("amount", "Request ($B)", "number", 50),
      "Apply for grant",
      "One grant per team, subject to the configured cap.",
    ) +
    form(
      "repay",
      "Debt settlement",
      input("amount", "Repayment ($B)", "number", 50),
      "Repay debt",
    ) +
    state.bills
      .map((b) =>
        b.result
          ? card(b.title, esc(b.result))
          : form(
              "ballot",
              b.title,
              input("bill", "", "hidden", b.id) +
                select("choice", "Vote", ["FOR", "AGAINST", "ABSTAIN"]) +
                (state.members.length > 1
                  ? select("joint", "Representation", [
                      ["", "My country"],
                      ["yes", "Whole alliance"],
                    ])
                  : ""),
              b.voted ? "Vote recorded" : "Cast vote",
              b.effect,
            ),
      )
      .join("") +
    "</div>"
  );
}
function war() {
  return form(
    "war",
    "War Room",
    select("operation", "Operation", [
      "Mobilization",
      "Border skirmish",
      "Cyber attack",
      "Trade sanctions",
    ]) + select("target", "Rival", teams(true)),
    "Submit operation",
    "War phase only · $20B per operation. Allied military and tech scores contribute to attack and defense.",
  );
}
function standings() {
  return (
    '<button class="btn2" id="project">' +
    (projector ? "Exit projector view" : "Open projector view") +
    "</button> " +
    select("sort", "Rank by", [
      [sortBy, sortBy === "net" ? "Net worth" : "Composite score"],
      ...(sortBy === "net"
        ? [["composite", "Composite score"]]
        : [["net", "Net worth"]]),
    ]) +
    '<div class="tiles">' +
    state.board
      .slice()
      .sort((a, b) => b[sortBy] - a[sortBy])
      .map(
        (t, i) =>
          "<section><h3>#" +
          (i + 1) +
          " · " +
          esc(t.name) +
          "</h3>" +
          metric("Composite", t.composite.toFixed(2)) +
          metric("Alliance", t.alliance || "Solo") +
          buildStats(t) +
          card(
            "Loan breakdown",
            state.loans
              .filter((l) => l.borrower === t.id || l.lender === t.id)
              .map((l) =>
                metric(
                  l.kind + " · " + (l.borrower === t.id ? "borrowed" : "lent"),
                  money(l.balanceCents / 1e11),
                ),
              )
              .join("") || "No loans",
          ) +
          "</section>",
      )
      .join("") +
    "</div>"
  );
}
const teamSel = () => select("team", "Team", teams()),
  targetSel = () => select("target", "Target", teams());
function control() {
  return (
    '<div class="forms">' +
    form(
      "phase",
      "Game clock",
      select("chapter", "Round actions", [
        [state.phase, "Current chapter " + state.phase],
        [0, "None"],
        [3, "Betrayal cards"],
        [4, "Dossier clearance"],
        [5, "Lending"],
      ]) +
        select("mode", "Phase", [
          state.mode,
          ...["Normal", "Alliance Phase", "War Phase", "Final Summit"].filter(
            (x) => x !== state.mode,
          ),
        ]) +
        input("turn", "Round", "number", state.turn) +
        select(
          "open",
          "Market",
          state.open ? ["Open", "Closed"] : ["Closed", "Open"],
        ),
      "Apply phase",
    ) +
    form(
      "settle",
      "Final Summit",
      "",
      "Settle and lock results",
      "Close treaties and settle outstanding debt at the end of the summit.",
    ) +
    form(
      "news",
      "Issue a bulletin",
      input("text", "Headline") +
        select("asset", "Optional price shock", ["", ...assets()]) +
        input("shock", "Shock (%)", "number", 0),
      "Broadcast",
    ) +
    form(
      "alliance",
      "Alliance override",
      teamSel() +
        select("target", "Partner", [["", "Dissolve alliance"], ...teams()]),
      "Update alliance",
    ) +
    form(
      "settings",
      "Rules",
      Object.entries(state.settings)
        .map(([k, v]) =>
          input(
            k,
            {
              steal: "Betrayal theft (%)",
              penalty: "Betrayal diplomacy penalty",
              interest: "Interest per round (%)",
              defaultPenalty: "Default stability penalty",
              grantCap: "Grant cap ($B)",
              grantBoost: "Grant economy boost",
              grantStability: "Minimum stability for grants",
            }[k],
            "number",
            v,
          ),
        )
        .join(""),
      "Save rules",
    ) +
    form(
      "publishFile",
      "Create Shadow File",
      input("title", "Public title") +
        input("intel", "Private decrypted intel") +
        input("price", "Asking price ($B)", "number", 10),
      "Publish encrypted file",
    ) +
    form(
      "resolution",
      "Publish resolution",
      input("title", "Resolution title") +
        select("effect", "Effect", [
          "Trade embargo",
          "Arms freeze",
          "Stimulus",
          "Sanctions",
        ]) +
        input("amount", "Economic effect ($B)", "number", 10) +
        targetSel(),
      "Publish vote",
    ) +
    state.bills
      .filter((b) => !b.result)
      .map((b) =>
        form(
          "finalizeVote",
          b.title,
          input("id", "", "hidden", b.id),
          "Finalize ballot",
          b.count + " votes",
        ),
      )
      .join("") +
    "</div>"
  );
}
function editor() {
  const optional = (name, label, type = "number") =>
    input(name, label, type, "", "");
  return (
    '<div class="forms">' +
    form(
      "teamMode",
      "Team controls",
      teamSel() +
        select("mode", "Phase override", [
          ["", "Follow global phase"],
          "Normal",
          "Alliance Phase",
          "War Phase",
        ]) +
        select("market", "Trading override", [
          ["", "Follow global market"],
          "Open",
          "Closed",
        ]),
      "Save overrides",
    ) +
    form(
      "editor",
      "Edit delegation",
      teamSel() +
        select("country", "Country", ["", ...state.countries]) +
        optional("cash", "New cash ($B)") +
        select("asset", "Commodity", assets()) +
        optional("qty", "New quantity") +
        select(
          "parameter",
          "Parameter",
          names.map((v, i) => [i, v]),
        ) +
        optional("score", "New parameter score") +
        optional("judge", "Judges score") +
        optional("code", "Replacement 4-digit code", "password"),
      "Save delegation",
      "Leave optional fields empty to keep existing values.",
    ) +
    card(
      "Private team codes",
      '<button type="button" class="btn2" id="reveal-codes">Reveal access codes</button><div id="team-codes"></div>',
    ) +
    card(
      "State backup",
      '<button class="btn2" id="backup">Export private JSON backup</button>',
    ) +
    form(
      "reset",
      "Reset event",
      input("pin", "Re-enter admin PIN", "password") +
        input("confirm", "Type RESET"),
      "Reset game",
    ) +
    "</div>"
  );
}
function queue() {
  return (
    '<div class="forms">' +
    form(
      "auto",
      "Approval policy",
      select(
        "kind",
        "Request type",
        ["trade", "bid", "loan", "grant", "file", "betray", "war"].map((k) => [
          k,
          k + " · " + (state.auto[k] ? "Automatic" : "Manual"),
        ]),
      ) + select("open", "Decision mode", ["Manual", "Automatic"]),
      "Save policy",
    ) +
    state.requests
      .filter((q) => q.status === "Pending")
      .map((q) =>
        form(
          "decision",
          q.body.type + " · " + state.roster.find((x) => x.id === q.team).name,
          input("id", "", "hidden", q.id) +
            Object.entries(q.body)
              .filter(([k]) =>
                [
                  "qty",
                  "amount",
                  "limit",
                  "target",
                  "asset",
                  "operation",
                  "side",
                ].includes(k),
              )
              .map(([k, v]) => input(k, k, "text", v))
              .join("") +
            select("approve", "Decision", ["Approve", "Reject"]),
          "Apply decision",
        ),
      )
      .join("") +
    "</div>"
  );
}
const views = {
  "Round desk": () => '<div id="round-desk"></div>',
  "Round actions": () => court(),
  Overview: overview,
  Bazaar: market,
  Diplomacy: diplomacy,
  "Shadow Vault": files,
  "Finance & UN": finance,
  "War Room": war,
  Orders: () =>
    card(
      "Request history",
      state.requests.map((q) => metric(q.body.type, q.status)).join("") ||
        "No requests",
    ),
  "Master control": control,
  Approvals: queue,
  "Team editor": editor,
  "Standings / Screen": standings,
};
function draw() {
  if (role() === "display" && state.waiting) {
    $("#app").innerHTML =
      '<header class="portal-header">' +
      badge +
      '<h1>SAMRAJYA: TRADE &amp; WAR</h1></header><section class="content"><div class="kicker">Big screen</div><h2>Broadcast standby</h2><p>Sign in on this device to show the live dispatch.</p><a href="#/admin" class="button primary">Organizer access</a></section>';
    return;
  }
  const r = role(),
    admin = r === "admin",
    tabs = admin
      ? [
          "Master control",
          "Round desk",
          "Approvals",
          "Team editor",
          "Standings / Screen",
        ]
      : [
          "Overview",
          ...([3, 4, 5].includes(state.phase) ? ["Round actions"] : []),
          ...(state.mode !== "Final Summit" ? ["Bazaar"] : []),
          "Diplomacy",
          ...(state.files.length ? ["Shadow Vault"] : []),
          ...(state.phase === 5 ||
          state.bills.length ||
          state.me.liabilities > 0 ||
          state.mode === "Final Summit"
            ? ["Finance & UN"]
            : []),
          ...(state.mode === "War Phase" ? ["War Room"] : []),
          "Orders",
        ];
  if (!tabs.includes(tab)) tab = tabs[0];
  $("#app").innerHTML =
    '<div class="' +
    (projector ? "projector" : "") +
    '"><header class="portal-header">' +
    badge +
    '<div><div class="kicker">' +
    (admin
      ? "Organizer desk"
      : r === "display"
        ? "Public broadcast"
        : "Team command") +
    "</div><h1>SAMRAJYA: TRADE &amp; WAR</h1></div>" +
    (r === "display" ? "" : '<button id="logout">Logout</button>') +
    "</header>" +
    (r === "display"
      ? ""
      : '<nav class="tabs">' +
        tabs
          .map(
            (x) =>
              '<button class="' +
              (tab === x ? "selected" : "") +
              '" data-tab="' +
              esc(x) +
              '">' +
              esc(x) +
              "</button>",
          )
          .join("") +
        "</nav>") +
    '<section class="content"><div class="kicker">Round ' +
    state.turn +
    " · " +
    esc(state.mode) +
    " · Market " +
    (state.open ? "open" : "closed") +
    '<span id="clock"></span></div><h2>' +
    esc(
      r === "display"
        ? "The public dispatch"
        : tab === "Overview"
          ? state.me.country || state.me.name
          : tab,
    ) +
    "</h2>" +
    (r === "display"
      ? news() +
        card("Exchange", exchangeRows(false))
      : views[tab]()) +
    "</section></div>";
  if (tab === "Round desk" && admin) adminGame();
  if (tab === "Round actions" && !admin) wireCourt();
  if ($("#logout"))
    $("#logout").onclick = async () => {
      if (admin) sessionStorage.removeItem("samrajya-pin");
      else {
        await api("/api/logout", {});
        localStorage.removeItem("samrajya-token");
      }
      route();
    };
  document.querySelectorAll("[data-tab]").forEach(
    (btn) =>
      (btn.onclick = () => {
        tab = btn.dataset.tab;
        draw();
        clockTick();
        updateEstimate(document.querySelector("form[data-command=trade]"));
        scrollTo({ top: 0 });
      }),
  );
  if ($("[name=sort]"))
    $("[name=sort]").onchange = (e) => {
      sortBy = e.target.value;
      draw();
    };
  if ($("#project"))
    $("#project").onclick = () => {
      projector = !projector;
      draw();
    };
  if ($("#reveal-codes"))
    $("#reveal-codes").onclick = async (e) => {
      const box = $("#team-codes"),
        button = e.currentTarget;
      if (box.childElementCount) {
        box.replaceChildren();
        button.textContent = "Reveal access codes";
        return;
      }
      try {
        const data = await api("/api/admin/teams");
        if (!box.isConnected) return;
        box.innerHTML = data.teams.map((t) => metric(t.name, t.code)).join("");
        button.textContent = "Hide access codes";
      } catch (err) {
        toast(err.message);
      }
    };
  if ($("#backup"))
    $("#backup").onclick = async () => {
      const url = URL.createObjectURL(
          new Blob([JSON.stringify(await api("/api/admin/backup"))], {
            type: "application/json",
          }),
        ),
        a = document.createElement("a");
      a.href = url;
      a.download = "samrajya-backup.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
}
async function load(force = false) {
  const ticket = ++ver,
    r = role();
  try {
    const data = await api(
      r === "admin"
        ? "/api/admin/state"
        : r === "display"
          ? "/api/display"
          : "/api/state",
    );
    if (ticket !== ver || r !== role()) return;
    const sig = JSON.stringify(data);
    if (force || sig !== key) {
      // Keep the active draft during market ticks, but never carry it across
      // a membership change or into a different request or ballot.
      const field = document.activeElement;
      const draft =
        !force &&
        field?.form?.dataset.command &&
        state?.mode === data.mode &&
        JSON.stringify(state?.members?.map((x) => x.id)) ===
          JSON.stringify(data.members?.map((x) => x.id))
          ? {
              type: field.form.dataset.command,
              identity: [...field.form.querySelectorAll("[type=hidden]")]
                .map((x) => x.value)
                .join("|"),
              name: field.name,
              values: [...field.form.elements]
                .filter(
                  (x) => x.name && !["password", "hidden"].includes(x.type),
                )
                .map((x) => [x.name, x.value]),
            }
          : null;
      key = sig;
      state = data;
      if (r === "team") {
        state.me.game = state.private;
        state.board = state.roster;
      }
      draw();
      if (draft) {
        const f = [...document.querySelectorAll("form[data-command]")].find(
          (x) =>
            x.dataset.command === draft.type &&
            [...x.querySelectorAll("[type=hidden]")]
              .map((i) => i.value)
              .join("|") === draft.identity,
        );
        if (f) {
          for (const [name, value] of draft.values) {
            const el = f.elements.namedItem(name);
            if (
              el &&
              (!el.options || [...el.options].some((o) => o.value === value))
            )
              el.value = value;
          }
          f.elements.namedItem(draft.name)?.focus({ preventScroll: true });
        }
      }
      clockTick();
      updateEstimate(document.querySelector("form[data-command=trade]"));
    }
  } catch (e) {
    if (ticket !== ver) return;
    if (e.status === 401 || e.status === 403) {
      if (r === "admin") sessionStorage.removeItem("samrajya-pin");
      else localStorage.removeItem("samrajya-token");
      await route();
    } else toast(e.message);
  }
}
async function route() {
  const n = ++epoch;
  ++ver;
  state = null;
  key = "";
  projector = false;
  tab = "Overview";
  $("#app").innerHTML = "";
  const r = role();
  if (r === "team" && !token()) {
    const roster = await api("/api/roster");
    if (n === epoch) login(false, roster);
  } else if (r === "admin" && !pin()) login(true);
  else await load(true);
}
document.addEventListener("submit", async (e) => {
  const f = e.target,
    type = f.dataset.command;
  if (!type) return;
  e.preventDefault();
  if (waiting) return;
  let b = { type, ...Object.fromEntries(new FormData(f)) };
  if (
    ["reset", "settle", "betray", "break"].includes(type) &&
    !confirm("Confirm " + type + "?")
  )
    return;
  waiting = true;
  try {
    if (type === "settings")
      b = { type, values: Object.fromEntries(new FormData(f)) };
    if (type === "decision") {
      const { id, approve, type, ...patch } = b;
      b = { id, approve: approve === "Approve", type, patch };
    }
    if (type === "phase" || type === "auto")
      b.open = ["Open", "Automatic"].includes(b.open);
    if (type === "bid") b.side = "buy";
    let requestId = f.dataset.requestId || crypto.randomUUID();
    f.dataset.requestId = requestId;
    const result = await api(
      role() === "admin"
        ? type === "reset"
          ? "/api/admin/reset"
          : "/api/admin/control"
        : "/api/action",
      { ...b, requestId },
    );
    toast(result.status || "Saved");
    await load(true);
  } catch (err) {
    toast(err.message);
  } finally {
    waiting = false;
  }
});
function clockTick() {
  const c = $("#clock");
  if (!c) return;
  if (!state?.timerEnd) return void (c.textContent = "");
  const sec = Math.max(0, Math.round((state.timerEnd - Date.now() - skew) / 1000));
  c.textContent =
    " · ⏱ " + String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0");
}
setInterval(clockTick, 1000);
// Shows what an order will cost or earn before it is sent.
function updateEstimate(f) {
  const out = f?.querySelector(".estimate");
  if (!out) return;
  const p = state.prices.find((x) => x.asset === f.elements.asset.value),
    qty = Number(f.elements.qty.value),
    sell = f.elements.side.value === "sell";
  if (!p || !(qty >= 100)) return void (out.textContent = "");
  const value = (qty * p.price) / 1e9;
  let msg = (sell ? "You receive about " : "Estimated cost ") + money(value);
  out.className = "estimate";
  if (sell && qty > groupHeld(p.asset)) {
    msg += " · you only hold " + num(groupHeld(p.asset)) + " units";
    out.className = "estimate warn";
  } else if (!sell && value > groupCash()) {
    msg += " · not enough cash (" + money(groupCash()) + ")";
    out.className = "estimate warn";
  }
  out.textContent = msg;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-qty]");
  if (!b) return;
  const f = b.closest("form"),
    p = state.prices.find((x) => x.asset === f.elements.asset.value);
  let q = b.dataset.qty;
  if (q === "max")
    q =
      f.elements.side.value === "sell"
        ? groupHeld(p.asset)
        : Math.floor((groupCash() * 1e9) / p.price);
  f.elements.qty.value = Math.max(100, Math.floor(Number(q) / 100) * 100);
  updateEstimate(f);
});
for (const ev of ["input", "change"])
  document.addEventListener(ev, (e) => {
    const f = e.target.closest?.("form[data-command=trade]");
    if (f) updateEstimate(f);
  });
window.onhashchange = route;
let timer;
const stream = new EventSource("/events");
stream.onmessage = () => {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    if (state) load();
  }, 50);
};
stream.onopen = () => {
  if (state) load();
};
route().catch((e) => toast(e.message));

window.addEventListener("storage", (e) => {
  if (e.key === "samrajya-token") route();
});
