<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:6c11ded9f11fc4dd0f4061414009599d174f758c9d68435fbd4506c7698f1e71 -->

# Samrajya: Trade & War

Samrajya is a live competition for twelve delegations. The team portal, organizer console and broadcast screen share a game engine, with separate views of its state.

## Start an event

Requires Node 18 or later. Run `npm ci`, configure a private `ADMIN_PIN` and a stable random `SESSION_SECRET` in the server environment, then run `npm start`. The default address is http://localhost:3000. The first start creates twelve teams with random four-digit codes. Open `/#/admin`, sign in, and use **Team editor → Reveal access codes** to distribute the codes privately. Assign countries and set opening portfolios there. Replacing a code, logging out, signing in on another device, or resetting the event invalidates the old team token. Refreshing the page preserves it.

| Route | Audience and contents |
| --- | --- |
| `/` | Signed-out visitors see only the login portal. Signed-in players see their country, and active allies when applicable. |
| `/#/admin` | PIN-protected operator controls. **Standings / Screen** compares all twelve teams by composite score or net worth. Its projector toggle hides the console navigation. |
| `/#/display` | Standby before sign-in. A signed-in device can show news and commodity prices. This route never shows standings. |

## Run a round

- **Master control:** Select the chapter, round number, global phase and market status. Advance one round at a time; advancing charges interest, collects an IMF installment and applies the configured missed-payment penalty. Publish news, commodity price shocks, encrypted Shadow Files and UN resolutions here.
- **Diplomacy and Bazaar:** Solo delegations trade from their own accounts. Treaty acceptance or an organizer override enables pooled trading, bids, transfers, bloc votes and joint conflict strength. Joint orders use the acting team's funds or goods first and credit that team with the purchase or sale proceeds. An approved betrayal transfers the configured share from allies, applies the diplomacy penalty, announces the event and dissolves the pact. Dissolution ends shared access and cancels the members' pending requests.
- **Shadow Vault:** A team submits an offer at or above the asking price. Approval charges the team and unlocks its own copy of the intel and a single covert operation. **Round desk** separately operates the sealed cards, powers and private puzzle dossiers in chapters 3 and 4.
- **Finance & UN:** Loan and grant applications follow the approval policy. The organizer can set interest, default penalties, grant amount cap, stability threshold and economy boost. A bloc ballot uses each member's vote once. On finalization a resolution passes when FOR exceeds AGAINST; abstentions do not count toward either side. Passing applies its stimulus, sanctions, trading embargo or arms freeze.
- **War Room:** During War Phase, delegations choose one of four simulated actions. Each costs $20B. Combined military and tech scores determine the result; the game applies the selected action's costs and parameter changes and publishes a report.
- **Approvals:** Review pending trades, bids, funding, Shadow File offers, betrayals and conflict actions. Amend applicable order fields before approval, reject a request, or enable automatic decisions by category.
- **Final Summit:** Trading and new conflict stop. Teams can negotiate treaties, transfer resources to allies and repay debt. **Settle** uses available cash toward outstanding debt, cancels pending applications and locks the final standings. Unpaid balances remain liabilities. Composite scoring weights relative net worth at 50%, average parameters at 30% and the judge's score at 20%.
- **Backup/reset:** Team editor can export a private JSON snapshot without team access codes. Reset requires both the admin PIN and the literal confirmation RESET. Export is for inspection and record keeping; use database or filesystem backups for restoration.

## Storage and deployment

Without a database, state is saved in `data/state.json`; `DATA_DIR` overrides the directory. Set `DATABASE_URL` for PostgreSQL. The server uses the migration in `migrations/` and serializes changes to the stored game document. Older shared inventories are allocated to individual team portfolios when first opened by this version. Back up existing state before upgrading. The Render Blueprint configures the database, PIN and secret.

Run one application instance: sessions, rate limits and live event notifications are held in memory. A server restart requires teams to sign in again. Preserve the vault encryption key across restarts: it is derived from `SESSION_SECRET` or, in local development without a secret, from the admin PIN. Protect storage and backups; the state contains private organizer and team data. The bundled Udyamita wordmark can be replaced by uploading the official artwork to `public/udyamita-logo.png`.

## Verification

Run `node scripts/test-rounds.js` for role access, alliance, approval, vault, ballot, conflict, settlement and reset checks on temporary file storage. To exercise PostgreSQL, set `TEST_DATABASE_URL` to a **fresh disposable database** before running the same command. Run `DURATION_MS=300000 node scripts/simulate.js` for the five-minute market contention test with twelve synthetic teams.


<!-- /coderabbit-ai-generated:v1 -->