# Sea import tenders and the exchange rate page

Status: draft for approval, 2026-12-02. Nothing here is built yet.

## Intent

S&A has six near-identical workbooks, `docs/Prisskabelon - Import Sea {BD,CN,IN,JP,MY,TH}.xlsx`,
used to collect sea import prices per origin port. Carriers should price sea
imports inside Freight Desk instead. Staff choose any origin country from a
dropdown and type the city or port. Carriers enter only their own prices and
charges. The system applies the exchange rate and calculates every total. The
exchange rate is one shared DKK/USD value that only the admin can change.

The `/carriers` page (the tariff editor, `CarrierPortal`) shows nothing S&A finds
valuable, so the exchange rate page takes its place.

## Goals

- A tender with `transportMode: "sea"` has a list of lanes. A lane is a country
  (dropdown, any country), a free-text city, and 12-month quantities.
- Carriers fill in per lane: USD price per unit, DKK local and destination
  charges, carrier name, departure frequency, transit time. Nothing else.
- Totals per unit, per type and per lane, and the carrier's yearly total, are
  calculated by the system from the current exchange rate. Carriers cannot enter
  or override a total or the rate.
- One DKK-per-USD exchange rate. Everyone signed in can read it. Only the
  `master` role can change it. Each change records who, when, old and new value.
- The exchange rate page replaces `/carriers` in the route table and the menu.
- Sea tenders can be compared per lane and overall, and awarded through the
  existing flow.
- Staff can download a workbook in the same layout as the originals, generated
  from the stored data.

## Non-goals

- No carrier upload of the six workbooks, and no registration of them as fixed
  templates. Uploading a filled workbook can come later.
- No change to road/express tenders, to the existing tariff services or to
  `/compare`. Only the `/carriers` page and its menu entry are removed.
- No exchange rates for other currencies, no live rate feed, no rate per tender.
- No per-lane carrier targeting or multiple carrier options per lane.

## Anti-goals

- Copying the workbooks' formulas. They contain `#REF!` errors (40' HC total,
  yearly cost) and an inconsistent LCL rule (row 15 omits the exchange rate,
  later rows include it). A silent default of 7.3 is also out.
- A carrier-visible way to change the rate or a total.

## Constraints

- PostgreSQL is metadata-only (`README`, `docs/DATA_MODELS.md`). Lanes, bids and
  the rate history are stored as documents through the existing storage layer,
  like tenders, not as database tables.
- Money and rates use integers, not floats (`docs/DATA_MODELS.md`). The rate is
  stored as an integer in ten-thousandths of a DKK per USD (7.3 is `73000`).
- Roles: `carrier`, `consultant`, `master`. The admin is `master`.
- Sealed-bid rules still apply to sea bids exactly as to road bids.
- The working tree has uncommitted work by the user in `basis.ts`,
  `TenderWorkspace.tsx` and other files. Do not revert it; build around it.
- UI text exists in Danish and English (`apps/app/src/i18n.ts`); add both.

## Approaches considered

- **A. Native sea import in the app, with a generated workbook (chosen).** Lanes
  and prices live in the app; the Excel file is an output. Supports any country
  and any city. Most work.
- **B. Register the six workbooks as fixed templates.** Least work, but ports are
  fixed per file, which contradicts "any country, any city". Rejected.
- **C. One generic workbook rebuilt per tender, uploaded back.** A's work plus a
  workbook generator and parser. Rejected for now.

## Design

### Exchange rate

Numbered files `exchange-rate-r{n}.json` in the `tenders` storage folder (a new
file per change, so a concurrent edit is a storage conflict): current rate (`dkkPerUsdTenThousandths`),
revision, and an append-only history of `{ changedAtUtc, changedByUserId, from, to }`.
API: `GET /api/exchange-rate` (any signed-in role), `PUT /api/exchange-rate`
(`master` only, expected revision required, value must be a positive integer
within 1.0000 to 99.9999). The change is recorded in the document's history;
the project has no audit-log writer yet, so none is added here. There is no default: until the admin sets a rate, a sea tender cannot
be opened and the page says so.

The page at `/carriers` (menu label "Exchange rate" / "Valutakurs") shows the
current rate and last change to everyone, a form for `master`, and the history.

### Lanes

On a sea tender, staff manage lanes: ISO 3166-1 alpha-2 country code, city
(trimmed, 1 to 100 characters), quantities: 20' DC, 40' DC, 40' HC (containers
per 12 months) and LCL (cbm per 12 months). A country and city pair must be
unique within the tender, compared case-insensitively. Country names come from
a constant list of codes, shown through `Intl.DisplayNames` in the active
locale, so no dependency is added. Lanes are editable while the tender is a
draft and frozen once it opens. They are part of the tender document.

### Carrier prices (per lane, one bid per carrier per tender)

USD per unit: 20' DC, 40' DC, 40' HC, LCL per cbm. DKK charges: terminal fee per
cbm, TAD per 20'-equivalent container, terminal fee per container, B/L fee,
customs clearance, delivery to Køge per cbm, delivery to Køge per container.
Free text: carrier name (defaults to the company name), departure frequency,
transit time. Charges are non-negative integers in øre-style minor units, USD
prices likewise in cents, following the money convention. A blank price means
"not offered" for that unit type.

### Calculation (shared pure function, used by API and UI)

For a lane and a bid, with rate R (DKK per USD):

- Container cost per unit, type T in {20' DC, 40' DC, 40' HC}:
  `usd(T) * R + terminalPerContainer + bl + customs + deliveryPerContainer`.
  This is the pattern the original rows 15 and 17+ share for containers.
- LCL cost per cbm: `usdLcl * R + terminalPerCbm + deliveryPerCbm`. B/L and
  customs are not charged on LCL.
- Lane total per type: cost per unit times the lane's quantity for that type.
  Lane total is the sum over the types the carrier offered.
- Carrier total: the sum of its lane totals. A carrier that leaves a quantified
  type blank on any lane is flagged incomplete and cannot be awarded (the
  comparison shows what is missing).
- TAD per 20'-equivalent: added per container as 1 for 20' and 2 for 40' (DC or
  HC); not charged on LCL.

Rounding: calculate in integers, round half up once per lane total.

### Exchange rate and bids

Totals follow the current rate while the tender is open. When the tender is
closed, the rate in force is copied onto the tender (`exchangeRateAtClose`) and
all comparison and award figures use that frozen value. The comparison shows the
rate used.

### Comparison and award

A sea branch of the existing comparison shows, per lane, each carrier's total
per type and the cheapest, and an overall total per carrier. Award uses the
existing award flow and records the winning carrier.

### Workbook output

A download for staff and the awarded result, generated with `exceljs`, laid out
like the originals (title "Sea transportation - Import - {country}", one sheet
per origin country, columns B to AJ). Values are written, not formulas, so the
file always matches the system's numbers.

### UI

- `TenderForm`: choosing transport mode "sea" shows the sea setup instead of the
  road express/economy options.
- Tender workspace, sea tender: staff see a lanes table (country select, city
  input, four quantity inputs, add/remove). Invited carriers see the lanes
  read-only and a price table with the calculated per-unit cost and lane totals
  updating as they type, with the exchange rate shown.
- Menu: the "Carriers" entry becomes "Exchange rate". `/carriers` renders the new
  page. `CarrierPortal` and files used only by it are removed from the app
  routes; backend tariff services stay.

## Confirmed by S&A (2026-12-02)

- **40' DC and 40' HC are separate types** (HC is the taller high-cube
  container), each with its own price and its own 12-month quantity. The
  originals' single "40' DC / 40' HC" quantity and the `#REF!` in the HC total
  were a deleted column.
- **A shipment is either a container (20' DC, 40' DC, 40' HC) or LCL per cbm.**
  Container charges (terminal fee per container, B/L, customs, Køge delivery per
  container, and TAD) apply to containers. LCL uses only the per-cbm charges
  (terminal fee per cbm, Køge delivery per cbm).

## Open questions for S&A (the builder should implement the stated default)

1. **TAD.** The originals collect "TAD per container 20' equivalent" but no
   formula uses it. Default: container-only, added per container as 1 for a 20'
   and 2 for a 40' (DC or HC).
2. **`/compare`.** It reads tariffs that were entered on the old Carriers page.
   Removing the page means no screen enters those tariffs any more. Default:
   leave `/compare` and the backend untouched and report the effect.

## Left to the builder

- Exact file split, component structure, and API shapes, following the existing
  patterns in `apps/api/src/tenders`, `apps/app/src/features/tenders` and
  `packages/shared/src`.
- Schema changes for lanes and sea bids, with a stored-data read that tolerates
  existing tenders that have no lanes.
- Test plan: unit tests for the calculation (each type, blank prices, rounding,
  rate change), exchange-rate permissions and concurrency, lane uniqueness,
  sealed-bid behaviour for sea bids, and an end-to-end path from lanes to award.
