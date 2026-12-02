# Sea import tenders and exchange rate page — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Carriers price sea imports per lane inside Freight Desk, the system calculates totals from one admin-edited DKK/USD rate, and that rate page replaces the Carriers page.

**Architecture:** Lanes, sea bids and the rate are JSON documents stored through `Documents` as numbered files, the same pattern as `ShipmentBasisService` (`apps/api/src/tenders/basis.ts`) and `BidService`. The stored `tenderSchema` is not changed. A pure, integer-only calculation lives in `packages/shared`. New API routes go in a new file so the user's uncommitted edits in `freight/routes.ts` stay small.

**Tech Stack:** TypeScript, Fastify, zod, exceljs 4.4.0, React + Vite, vitest, biome.

**Spec:** `docs/superpowers/specs/2026-12-02-sea-import-tenders-design.md`

## Global Constraints

- Money and rates are integers: USD in cents, DKK in øre, rate in ten-thousandths of a DKK per USD (7.3 is `73000`). No floats in stored data or calculation.
- Limits (keep every product below 2^53): quantity per type ≤ 10,000; lanes per tender ≤ 200; USD price ≤ 1,000,000 cents; each DKK charge ≤ 10,000,000 øre; rate within 10,000 to 999,999. Multiply with `BigInt` inside the calculation.
- Round half up once per lane total per type. Container types use the container charges; LCL uses only the per-cbm charges. TAD adds 1 per 20' and 2 per 40' (DC or HC) container and is not charged on LCL. B/L and customs are not charged on LCL.
- Roles: `carrier`, `consultant`, `master`. Only `master` writes the exchange rate. Only staff write lanes. Only invited carriers write bids.
- Sealed bids: no staff or other carrier sees sea prices before the tender is closed.
- Never revert the user's uncommitted edits (`basis.ts`, `TenderWorkspace.tsx`, `freight/routes.ts` and others). `git status` first; add to those files minimally.
- UI text is added to `apps/app/src/i18n.ts` in both Danish and English.
- Do not commit unless the user asks. Each task's "Commit" step is skipped by default; stage nothing.
- Checks before done: `npx vitest run`, `npx tsc -b`, `npx biome check .`.

## Review Focus

- No exchange rate set yet: opening a sea tender is refused with a clear message; the rate page says "not set".
- Rate changes while the tender is open change totals; after close the frozen rate is used even if the admin changes the rate again.
- Duplicate lane "DE / hamburg " vs "DE / Hamburg" is rejected; city with accents or Chinese characters is accepted and stored trimmed.
- A carrier submitting prices for a lane id that is not in the tender, or omitting a lane, is rejected; a blank price on a type with quantity above 0 marks the bid incomplete.
- Largest allowed inputs (10,000 units, 200 lanes, maximum prices and rate) calculate without losing precision.

---

## File Structure

- Create `packages/shared/src/sea-import.ts` (+ `sea-import.test.ts`): countries, schemas, calculation. Export from `packages/shared/src/index.ts`.
- Create `apps/api/src/tenders/exchangeRate.ts` (+ test): `ExchangeRateService`.
- Create `apps/api/src/tenders/seaLanes.ts` (+ test): `SeaLanesService`.
- Create `apps/api/src/tenders/seaBids.ts` (+ test): `SeaBidService` (bids, frozen rate, comparison, readiness check).
- Create `apps/api/src/tenders/seaWorkbook.ts` (+ test): workbook output.
- Create `apps/api/src/freight/seaRoutes.ts` (+ test): all sea and rate routes.
- Modify `apps/api/src/freight/services.ts`, `apps/api/src/freight/routes.ts` (wire, open/close hooks).
- Create `apps/app/src/features/exchange/ExchangeRatePage.tsx`; modify `apps/app/src/app.tsx`, `apps/app/src/components/AppShell.tsx`; delete `apps/app/src/features/carriers/` (only `app.tsx` imports it).
- Create under `apps/app/src/features/tenders/sea/`: `SeaLanesPanel.tsx`, `SeaPriceTable.tsx`, `SeaComparison.tsx`, `seaApi.ts`; modify `TenderForm.tsx`, `TenderWorkspace.tsx`, `TenderComparison.tsx`, `apps/app/src/i18n.ts`.

---

### Task 1: Shared sea model and calculation

**Files:**
- Create: `packages/shared/src/sea-import.ts`, `packages/shared/src/sea-import.test.ts`
- Modify: `packages/shared/src/index.ts` (add `export * from "./sea-import.ts";`)

**Interfaces:**
- Produces:
  - `COUNTRY_CODES: readonly string[]` (ISO 3166-1 alpha-2, all assigned codes, uppercase)
  - `seaLaneInputSchema`, `seaLaneSchema` (adds `id: uuid`), `seaLanePriceSchema`, `seaBidInputSchema`, `seaBidSchema`, `exchangeRateInputSchema`
  - types `SeaLaneInput { countryCode; city; quantities: { dc20; dc40; hc40; lclCbm } }`, `SeaLane`, `SeaLanePrice { laneId; usdCents: { dc20; dc40; hc40; lcl } (each `number | null`); charges: { terminalPerCbm; tadPer20ft; terminalPerContainer; blFee; customs; deliveryPerCbm; deliveryPerContainer } }`, `SeaBidInput { carrierName; departureFrequency; transitTime; lanes: SeaLanePrice[] }`
  - `calculateSeaLane(lane: SeaLane, price: SeaLanePrice | undefined, rate: number): SeaLaneResult` where `SeaLaneResult = { laneId; perUnitOre: { dc20; dc40; hc40; lcl }; totalOre: { dc20; dc40; hc40; lcl }; laneTotalOre: number; missing: ("dc20"|"dc40"|"hc40"|"lcl")[] }` (each per-type value `number | null`; `null` when the carrier offered no price for that type)
  - `calculateSeaBid(lanes: SeaLane[], bid: SeaBidInput, rate: number): { lanes: SeaLaneResult[]; totalOre: number; complete: boolean }`

- [ ] **Step 1: Write the failing tests** in `sea-import.test.ts`, with these names and assertions:
  - `"calculates a 20' DC cost per unit"`: rate `73000`, `usdCents.dc20 = 100_000`, `terminalPerContainer = 50_000`, `blFee = 20_000`, `customs = 10_000`, `deliveryPerContainer = 30_000`, `tadPer20ft = 5_000` → `perUnitOre.dc20 = 7_300_000 + 115_000 = 7_415_000`; with quantity 3, `totalOre.dc20 = 22_245_000`.
  - `"adds TAD twice for a 40' HC and uses the HC price"`.
  - `"charges LCL only the per-cbm items"`: `usdCents.lcl = 10_000`, `terminalPerCbm = 1_000`, `deliveryPerCbm = 2_000`, `blFee = 99_999`, `customs = 99_999`, rate `73000` → `perUnitOre.lcl = 73_000 + 3_000 = 76_000`.
  - `"treats a null price as not offered and reports it missing when quantity is above zero"` (`missing` lists the type, `complete` false; zero quantity with null price is complete).
  - `"rounds half up once per lane total"`: a case where `qty × usdCents × rate / 10000` ends in .5 øre rounds up.
  - `"matches the maximum inputs exactly"`: 200 lanes, all quantities 10,000, max prices/charges, rate `999_999`; compare `totalOre` with a `BigInt` reference computed in the test.
  - `"rejects duplicate-looking input at the schema"` is not here (lanes are validated in Task 3); here test `seaLaneInputSchema` rejects `countryCode: "XX"` (unassigned), `"de"`, city `""` and 101 characters, quantity 10_001, and accepts `city: " 上海 "` returning `"上海"` (trimmed); `exchangeRateInputSchema` rejects `9_999` and `1_000_000`.

- [ ] **Step 2: Run** `npx vitest run packages/shared/src/sea-import.test.ts`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement** the schemas and functions in `sea-import.ts` per the Interfaces and Global Constraints. All schemas `.strict()`. Per-unit value: `round(usdCents × rate / 10000) + fixed charges` (display value); type total: `roundHalfUp(qty × (usdCents × rate + fixedOre × 10000) / 10000)` computed in `BigInt`, converted to `number` at the end.

- [ ] **Step 4: Run** the same command. Expected: PASS. Then `npx tsc -b` and `npx biome check packages/shared`.

---

### Task 2: Exchange rate service and routes

**Files:**
- Create: `apps/api/src/tenders/exchangeRate.ts`, `apps/api/src/tenders/exchangeRate.test.ts`, `apps/api/src/freight/seaRoutes.ts` (rate routes only in this task), `apps/api/src/freight/seaRoutes.test.ts`
- Modify: `apps/api/src/freight/services.ts`, `apps/api/src/freight/routes.ts` (add `exchangeRates: ExchangeRateService` to `FreightDependencies`; call `registerSeaRoutes(app, deps, guarded)` next to `registerBasisRoutes`)

**Interfaces:**
- Consumes: `Documents` (`putJson`, `list`, `readJson`), `AccessContext`, `exchangeRateInputSchema` from Task 1, `guarded` from `registerFreightRoutes`.
- Produces:
  - `type ExchangeRate = { revision: number; dkkPerUsdTenThousandths: number; updatedAtUtc: string; updatedByUserId: string; history: { revision: number; from: number | null; to: number; changedAtUtc: string; changedByUserId: string }[] }`
  - `class ExchangeRateService { constructor(deps: { documents: Documents }); get(context: AccessContext): Promise<ExchangeRate | null>; set(context: AccessContext, input: { dkkPerUsdTenThousandths: number; expectedRevision: number }): Promise<ExchangeRate> }`
  - `class ExchangeRateAccessError extends Error`
  - Routes `GET /api/exchange-rate` (any signed-in role, returns `ExchangeRate | null`) and `PUT /api/exchange-rate` (body `{ dkkPerUsdTenThousandths, expectedRevision }`; `master` only → 403 otherwise).
  - Storage: files `exchange-rate-r{n}.json` in `{ kind: "tenders" }`; the latest revision wins; `set` writes revision `expectedRevision + 1`, so a stale `expectedRevision` is a storage conflict (409). First set uses `expectedRevision: 0`.

- [ ] **Step 1: Write failing tests** in `exchangeRate.test.ts` using `createMemoryStorage` and `Documents` as `basis.test.ts` does: `"returns null before a rate is set"`, `"master sets the first rate with expectedRevision 0"` (revision 1, history length 1, `from: null`), `"a second set appends history and bumps the revision"`, `"a consultant cannot set the rate"` (throws `ExchangeRateAccessError`), `"a stale expectedRevision is a conflict"`, `"a carrier can read the rate"`, `"rejects 9_999 and 1_000_000"`. In `seaRoutes.test.ts`, follow `apps/api/src/freight/routes.test.ts` helpers: `"GET /api/exchange-rate is 200 for a carrier and PUT is 403"`, `"PUT as master returns the new revision"`.

- [ ] **Step 2: Run** `npx vitest run apps/api/src/tenders/exchangeRate.test.ts apps/api/src/freight/seaRoutes.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** `ExchangeRateService` (parse stored files with a zod schema; ignore names not matching `/^exchange-rate-r(\d+)\.json$/`), `registerSeaRoutes` with the two routes, and the wiring. Map `ExchangeRateAccessError` to 403 by adding it to the `FRIENDLY` table in `routes.ts` with the message "Only an admin can change the exchange rate."

- [ ] **Step 4: Run** the same command. Expected: PASS.

---

### Task 3: Lanes service and routes

**Files:**
- Create: `apps/api/src/tenders/seaLanes.ts`, `apps/api/src/tenders/seaLanes.test.ts`
- Modify: `apps/api/src/freight/seaRoutes.ts`, `apps/api/src/freight/services.ts`, `apps/api/src/freight/routes.ts` (deps)

**Interfaces:**
- Consumes: `TenderService.get`, `Documents`, `seaLaneInputSchema`, `seaLaneSchema` (Task 1).
- Produces:
  - `type SeaLanes = { tenderId: string; revision: number; updatedAtUtc: string; lanes: SeaLane[] }`
  - `class SeaLanesService { constructor(deps: { documents: Documents; tenders: TenderService }); get(context: AccessContext, tenderId: string): Promise<SeaLanes | null>; save(context: AccessContext, tenderId: string, lanes: SeaLaneInput[], expectedRevision: number): Promise<SeaLanes> }`
  - `class SeaLanesError extends Error` (invalid state or duplicates → 422 "Some of the information is not valid.")
  - Routes `GET /api/tenders/:id/sea-lanes` (staff, or a carrier invited to the tender, via `tenders.get`), `PUT /api/tenders/:id/sea-lanes` (body `{ lanes, expectedRevision }`, staff only).
  - Storage: `sea-lanes-{tenderId}-r{n}.json` in `{ kind: "tender", tenderId }`; `save` writes `expectedRevision + 1` (conflict if stale). Lane ids: server assigns `randomUUID()` to lanes that are new; existing ids are kept by matching `countryCode + lowercase(city)` against the previous revision.

- [ ] **Step 1: Write failing tests** `"staff saves lanes on a draft tender and gets ids"`, `"rejects the same country and city ignoring case and surrounding spaces"` (`DE`/`Hamburg` vs `DE`/` hamburg `), `"accepts the same city name in two countries"`, `"accepts accented and Chinese city names"`, `"rejects more than 200 lanes"`, `"refuses to save once the tender is open"`, `"a carrier cannot save"`, `"an invited carrier can read; an uninvited carrier cannot"`, `"keeps a lane id when its country and city are unchanged"`.
- [ ] **Step 2: Run** `npx vitest run apps/api/src/tenders/seaLanes.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the service and routes. Use the status on `(await tenders.get(...)).tender.status === "draft"` for the draft check, and `transportMode === "sea"` (reject other modes).
- [ ] **Step 4: Run** the test file. Expected: PASS.

---

### Task 4: Sea bids, frozen rate, readiness and comparison

**Files:**
- Create: `apps/api/src/tenders/seaBids.ts`, `apps/api/src/tenders/seaBids.test.ts`
- Modify: `apps/api/src/freight/seaRoutes.ts`, `services.ts`, `routes.ts` (open and close hooks, deps)

**Interfaces:**
- Consumes: `SeaLanesService.get`, `ExchangeRateService.get`, `TenderService.get`, `seaBidInputSchema`, `calculateSeaBid` (Tasks 1 to 3); `assertOpen` style checks as in `bidService.ts`.
- Produces:
  - `class SeaBidService { constructor(deps: { documents: Documents; tenders: TenderService; lanes: SeaLanesService; rates: ExchangeRateService }); submit(context, tenderId, input: SeaBidInput): Promise<{ versionNumber: number }>; mine(context, tenderId): Promise<(SeaBidInput & { versionNumber: number }) | null>; assertReadyToOpen(context, tenderId): Promise<void>; freezeRate(context, tenderId): Promise<void>; compare(context, tenderId): Promise<SeaComparison> }`
  - `type SeaComparison = { tenderId: string; rateTenThousandths: number; lanes: SeaLane[]; candidates: { carrierCompanyId: string; carrierName: string; result: ReturnType<typeof calculateSeaBid> }[] }` (candidates sorted by `result.totalOre` ascending, incomplete bids last)
  - `class SeaBidError extends Error`
  - Routes: `PUT /api/tenders/:id/sea-bid` (carrier), `GET /api/tenders/:id/sea-bid` (own bid), `GET /api/tenders/:id/sea-comparison` (staff, closed or later only), `GET /api/tenders/:id/sea-workbook` is added in Task 5.
  - Storage: `sea-bid-{organisationId}-v{n}.json` and `sea-rate-{tenderId}.json` (`{ rateTenThousandths, frozenAtUtc }`) in `{ kind: "tender", tenderId }`.
  - Hooks in `routes.ts` open handler: before `deps.tenders.open`, read the tender; if `transportMode === "sea"`, `await deps.seaBids.assertReadyToOpen(context, id)` (requires a rate and at least one lane). Close handler: after `deps.tenders.close`, if sea, `await deps.seaBids.freezeRate(context, id)` (idempotent: an existing file is not overwritten).

- [ ] **Step 1: Write failing tests**: `"an invited carrier submits a bid covering every lane"`, `"rejects a bid with an unknown lane id or a missing lane"`, `"rejects a bid when the tender is not open"`, `"a second submit becomes version 2 and the carrier reads it back"`, `"staff cannot read the comparison while the tender is open"` (sealed), `"another carrier cannot read someone else's bid"`, `"assertReadyToOpen fails without a rate and without lanes with distinct messages"`, `"freezeRate stores the rate at close and compare uses it after the admin changes the rate"`, `"an incomplete bid is flagged and sorted last"`, `"freezeRate is idempotent"`.
- [ ] **Step 2: Run** `npx vitest run apps/api/src/tenders/seaBids.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** service, routes, hooks. Map `SeaBidError` to 422 and reuse existing `BidAccessError`-style 403 for non-invited carriers via `tenders.get` (throws `TenderAccessError`).
- [ ] **Step 4: Run** the test file plus `npx vitest run apps/api/src/freight`. Expected: PASS except the pre-existing `basis.test.ts` failure (note it; do not fix here).

---

### Task 5: Workbook output

**Files:**
- Create: `apps/api/src/tenders/seaWorkbook.ts`, `apps/api/src/tenders/seaWorkbook.test.ts`
- Modify: `apps/api/src/freight/seaRoutes.ts`

**Interfaces:**
- Consumes: `SeaComparison`, `SeaLane` (Tasks 1, 4); `exceljs`.
- Produces: `buildSeaWorkbook(input: { tenderName: string; comparison: SeaComparison }): Promise<Buffer>`; route `GET /api/tenders/:id/sea-workbook` (staff, closed or later) returning `.xlsx`.
- Layout: one sheet per origin country named by the English country name (max 31 characters, invalid characters removed); title cell B2 `Sea transportation - Import - {country}`; header rows 13 and 14 as in the originals (columns B to AJ); one row per lane per carrier starting at row 15; values only (numbers in DKK, øre divided by 100), total row at the end; carrier name, frequency and transit time in AH to AJ.

- [ ] **Step 1: Write the failing test** `"writes one sheet per country with a title, lane rows and totals"`: build from a fixture comparison with two countries, read it back with exceljs, assert sheet names, `B2` title, a known lane total cell value, and the total row.
- [ ] **Step 2: Run** `npx vitest run apps/api/src/tenders/seaWorkbook.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** with `ExcelJS.Workbook`; stream via Fastify reply with the `.xlsx` content type, following how `exports.ts` returns downloads.
- [ ] **Step 4: Run** the test. Expected: PASS.

---

### Task 6: Exchange rate page replaces the Carriers page

**Files:**
- Create: `apps/app/src/features/exchange/ExchangeRatePage.tsx`, `apps/app/src/features/exchange/ExchangeRatePage.test.tsx` (use the existing component test setup if present; otherwise a pure test of a `formatRate`/`parseRate` helper exported from the page file)
- Modify: `apps/app/src/app.tsx` (route `/carriers` → `ExchangeRatePage`; remove the `CarrierPortal` import), `apps/app/src/components/AppShell.tsx` (one nav link to `/carriers` labelled `copy.exchangeRate`, for every role), `apps/app/src/i18n.ts`
- Delete: `apps/app/src/features/carriers/` (first run `grep -rn "features/carriers" apps/app/src` and confirm only `app.tsx` imports it; also remove copy keys used only by it, `carrierPortal`, if nothing else uses them)

**Interfaces:**
- Consumes: `apiFetch`, `GET/PUT /api/exchange-rate` (Task 2), `PageHeader`/`TableFrame` from `components/OperationalUI`.
- Produces: `parseRate(input: string): number | null` (accepts `7.3`, `7,3`; returns ten-thousandths, `null` outside 1.0000 to 99.9999) and `formatRate(tenThousandths: number, locale: Locale): string` (four decimals), used again in Tasks 7 and 8.

- [ ] **Step 1: Write failing tests** for `parseRate`: `"7.3" → 73000`, `"7,3" → 73000`, `"7.31234" → null` (more than four decimals), `"0.5" → null`, `"100" → null`, `"abc" → null`; for `formatRate(73000, "en") === "7.3000"` and `"da"` uses a comma.
- [ ] **Step 2: Run** the test file. Expected: FAIL.
- [ ] **Step 3: Implement** the helpers and the page: current rate and last change for everyone; "not set yet" state; an edit form shown only when `role === "master"` (read the role from `useAuth` as `AppShell` does) sending `expectedRevision` from the loaded rate and showing the server's message on a 409 ("Someone else changed this. Reload and try again."); a history table. Add Danish and English copy.
- [ ] **Step 4: Run** the page tests, `npx tsc -b`, `npx biome check apps/app`. Expected: PASS and clean.
- [ ] **Step 5: Browser check** (Playwright MCP if available, else say not done): log in as `admin@freight.local`, set a rate, reload, see it; log in as `north@freight.local`, see it read-only; the menu has no "Carriers".

---

### Task 7: Sea tender setup and lanes panel

**Files:**
- Create: `apps/app/src/features/tenders/sea/seaApi.ts`, `apps/app/src/features/tenders/sea/SeaLanesPanel.tsx`, `apps/app/src/features/tenders/sea/seaLanes.test.ts`
- Modify: `apps/app/src/features/tenders/TenderForm.tsx` (when `transportMode === "sea"`, hide the express/economy delivery-type field), `apps/app/src/features/tenders/TenderWorkspace.tsx` (render `SeaLanesPanel` for staff on sea tenders; this file has uncommitted user edits, add the smallest possible branch), `apps/app/src/i18n.ts`

**Interfaces:**
- Consumes: `GET/PUT /api/tenders/:id/sea-lanes` (Task 3), `COUNTRY_CODES` and `SeaLaneInput` (Task 1).
- Produces:
  - `seaApi.ts`: `loadSeaLanes(tenderId: string): Promise<SeaLanes | null>`, `saveSeaLanes(tenderId: string, lanes: SeaLaneInput[], expectedRevision: number): Promise<SeaLanes>`, `loadSeaBid`, `saveSeaBid`, `loadSeaComparison`, `loadRate` (the last four are used in Tasks 8 and 9).
  - `countryOptions(locale: Locale): { code: string; name: string }[]` (sorted by localized name using `Intl.DisplayNames`), and `laneKey(countryCode: string, city: string): string` (country code + `|` + lowercase trimmed city) used for client-side duplicate highlighting.

- [ ] **Step 1: Write failing tests** in `seaLanes.test.ts`: `countryOptions("en")` includes `{ code: "DK", name: "Denmark" }` and is sorted; `countryOptions("da")` has `Danmark` for `DK`; `laneKey("DE", " Hamburg ") === laneKey("DE", "hamburg")`.
- [ ] **Step 2: Run** the test. Expected: FAIL.
- [ ] **Step 3: Implement** helpers, API wrappers, the panel (country `<select>`, city text input, four quantity number inputs for 20' DC, 40' DC, 40' HC and LCL cbm, add and remove row, save button, inline duplicate marking, read-only once the tender is not a draft), and the form change. A pre-open warning shows "Set the exchange rate first" with a link to `/carriers` when `GET /api/exchange-rate` returns null.
- [ ] **Step 4: Run** the tests, `npx tsc -b`, `npx biome check apps/app`. Expected: PASS and clean.
- [ ] **Step 5: Browser check** as staff: create a sea tender, add lanes (DE Hamburg, CN Shanghai), save, reload, they persist; a duplicate row is flagged; open is refused without a rate, then works after the admin sets one.

---

### Task 8: Carrier price table

**Files:**
- Create: `apps/app/src/features/tenders/sea/SeaPriceTable.tsx`, `apps/app/src/features/tenders/sea/seaPrice.test.ts`
- Modify: `apps/app/src/features/tenders/TenderWorkspace.tsx` (render for carriers on open sea tenders), `apps/app/src/i18n.ts`

**Interfaces:**
- Consumes: `calculateSeaBid`, `SeaBidInput`, `SeaLane` (Task 1); `loadSeaLanes`, `loadSeaBid`, `saveSeaBid`, `loadRate` (Task 7).
- Produces: `parseUsd(input: string): number | null | "invalid"` (decimal text to cents; empty means `null`), `parseDkk(input: string): number | "invalid"` (decimal text to øre; empty is 0), `formatMoney(minor: number, locale: Locale): string`.

- [ ] **Step 1: Write failing tests**: `parseUsd("1250.5") === 125050`, `parseUsd("") === null`, `parseUsd("12,5") === 1250`, `parseUsd("-1") === "invalid"`, `parseUsd("10000.01") === "invalid"` (above 1,000,000 cents); `parseDkk("") === 0`, `parseDkk("0.005") === "invalid"` (sub-øre); `formatMoney(7_415_000, "en")` equals `"74,150.00"`.
- [ ] **Step 2: Run** the test. Expected: FAIL.
- [ ] **Step 3: Implement** the table: one row per lane showing country, city and the quantities read-only; inputs for the four USD prices and seven DKK charges; the calculated per-unit and lane totals shown read-only using `calculateSeaBid` with the loaded rate; a "missing price" marker where quantity is above zero and the price is blank; carrier name, departure frequency, transit time inputs; a submit button that sends one bid for all lanes; shows the rate in use and the current bid version. Submitting is disabled while any field is "invalid".
- [ ] **Step 4: Run** the tests, `npx tsc -b`, `npx biome check apps/app`. Expected: PASS and clean.
- [ ] **Step 5: Browser check** as `north@freight.local`: fill prices, see totals change, submit, reload, see version 1; change the admin rate and see totals move while the tender is open.

---

### Task 9: Comparison and workbook download

**Files:**
- Create: `apps/app/src/features/tenders/sea/SeaComparison.tsx`
- Modify: `apps/app/src/features/tenders/TenderComparison.tsx` (render `SeaComparison` when `record.tender.transportMode === "sea"`), `apps/app/src/i18n.ts`

**Interfaces:**
- Consumes: `loadSeaComparison` (Task 7), `SeaComparison` response (Task 4), the existing award action in `TenderComparison.tsx`, `GET /api/tenders/:id/sea-workbook` (Task 5).
- Produces: `SeaComparison` component `({ tenderId, locale }: { tenderId: string; locale: Locale })`.

- [ ] **Step 1: Write the failing test** `seaComparison.test.ts` for a pure helper `cheapestPerLane(comparison: SeaComparison): Map<string, string>` (lane id to carrier company id; ignores incomplete carriers and carriers with no price for the lane).
- [ ] **Step 2: Run** the test. Expected: FAIL.
- [ ] **Step 3: Implement** the helper and component: the rate used shown at the top, one table per lane (rows carriers, columns per type totals and lane total, cheapest highlighted), an overall total per carrier, incomplete carriers marked and not awardable, a download button for the workbook; hook the existing award button to the cheapest complete carrier selection used for road tenders.
- [ ] **Step 4: Run** the test, `npx tsc -b`, `npx biome check apps/app`. Expected: PASS and clean.
- [ ] **Step 5: Browser check** as staff after closing the tender: comparison shows frozen rate; change the admin rate; reload; figures do not change; download opens in Excel with a sheet per country.

---

### Task 10: Whole-feature verification and notes

**Files:**
- Modify: `docs/BUSINESS_RULES.md` (one short "Sea import" section: lanes, charges, rate, rounding, sealing), `docs/EXCEL_TEMPLATE_CONTRACTS.md` (note the six sea workbooks are references for the generated output, not registered templates)

- [ ] **Step 1: Run** `npx vitest run`, `npx tsc -b`, `npx biome check .`, `npm run build`. Expected: all pass except the known pre-existing `basis.test.ts` failure; report any other failure.
- [ ] **Step 2: End-to-end path** (Playwright MCP if available): admin sets rate, staff create sea tender with two lanes, invite two carriers, open, both submit, staff close, compare, award, download. If a browser is unavailable, say so and run the API path with the route tests.
- [ ] **Step 3: Review** `git diff --stat` for unintended files; confirm none of the user's uncommitted edits were reverted (`git diff` on `basis.ts`, `TenderWorkspace.tsx`).
- [ ] **Step 4: Report** what changed, check results, the open S&A questions still on defaults (TAD, `/compare` tariffs), and remaining limits (no carrier workbook upload).
