// Browser tests for upload, carrier tariffs and comparison against the test server.
// All files are generated here from synthetic rows.

import { expect, type Page, test } from "@playwright/test";
import ExcelJS from "exceljs";
import { buildSeaTemplate } from "./support/seaTemplate";

const shipmentsCsv = [
  "Forsendelsesnr;Fra postnr;Til postnr;Vægt (kg)",
  "S-1;8300;2680;250",
  "S-2;8300;2700;abc",
  "S-1;8300;2680;100",
].join("\n");

const PASSWORD = "correct horse battery staple";

async function logIn(page: Page, email: string) {
  await page.goto("/login");
  await expect(page.getByLabel("E-mail")).toBeVisible();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  const loginResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/auth/login") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Log in" }).click();
  expect((await loginResponse).ok()).toBe(true);
  await expect(page.getByRole("button", { name: "Log ud" })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await logIn(page, "staff@example.test");
});

test("public homepage shows labelled sample numbers", async ({ page }) => {
  await page.getByRole("button", { name: "Log ud" }).click();
  await expect(page.getByLabel("E-mail")).toBeVisible();
  await page.goto("/");

  await expect(page.getByText("Eksempelvisning")).toBeVisible();
  await expect(
    page.getByText("Eksempeldata · ikke rigtige tilbud"),
  ).toBeVisible();
  await expect(page.getByText("1.172.500 DKK").first()).toBeVisible();

  await page.getByRole("tab", { name: "Grundlag" }).click();
  await expect(page.getByText("12.400")).toBeVisible();
  await page.getByRole("tab", { name: "Tilbud" }).click();
  await expect(page.getByText("Modtaget 14.03")).toBeVisible();
});

test("staff lands on the empty tender workspace", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveURL(/\/tenders$/);
  await expect(
    page.getByRole("heading", { name: "Udbud og tilbud" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Der er ingen udbud endnu" }),
  ).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\/tenders$/);
  await expect(
    page.getByRole("heading", { name: "Der er ingen udbud endnu" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Udbud", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Overblik")).toHaveCount(0);
  await expect(page.getByText("Fakturakontrol")).toHaveCount(0);
  await expect(page.getByText("Prisberegner")).toHaveCount(0);
});

test("staff creates, refreshes and edits a tender draft", async ({ page }) => {
  await page.goto("/tenders");
  await page.getByRole("link", { name: "Opret udbud" }).click();
  await page.getByLabel("Navn på udbud").fill("Jylland 2027");
  await page.getByLabel("Kundereference").fill("SA-2027-01");
  await page.getByLabel("Visningstidszone").fill("Europe/Copenhagen");
  await page.getByLabel("Valuta").selectOption("DKK");
  await page.getByLabel("Måleenhed").selectOption("LDM");
  await page.getByLabel("Transporttype").selectOption("sea");
  await page.getByRole("button", { name: "Opret udbud" }).click();

  await expect(page).toHaveURL(/\/tenders\/[0-9a-f-]+$/);
  await expect(
    page.getByRole("heading", { name: "Jylland 2027" }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByText("Sø", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Jylland 2027" }),
  ).toBeVisible();

  await page.getByLabel("Land").click();
  const list = page.getByRole("listbox");
  expect((await list.boundingBox())?.height).toBeLessThanOrEqual(170);
  await page.getByLabel("Land").fill("kina");
  await page.getByRole("option", { name: "Kina", exact: true }).click();
  await expect(page.getByLabel("Land")).toHaveValue("Kina");
  await page
    .getByRole("button", { name: "Tilføj skabelonens havne for landet" })
    .click();
  await expect(page.getByLabel("By / havn")).toHaveCount(20);
  await page.getByRole("button", { name: "Gem oprindelser" }).click();
  await expect(page.getByText("Gemt.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("By / havn").first()).toHaveValue("Shanghai");

  await page.getByRole("link", { name: "Rediger udbud" }).click();
  await page.getByLabel("Navn på udbud").fill("Jylland 2027 opdateret");
  await page.getByRole("button", { name: "Gem ændringer" }).click();
  await expect(
    page.getByRole("heading", { name: "Jylland 2027 opdateret" }),
  ).toBeVisible();
});

test("workspace stays usable at desktop, tablet and mobile widths", async ({
  page,
}) => {
  const routes = ["/tenders", "/upload", "/compare", "/files"];
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    for (const route of routes) {
      await page.goto(route);
      await expect(page.locator("main")).toBeVisible();
      const width = await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      );
      expect(width, `${route} overflows at ${viewport.width}px`).toBe(true);
    }
  }

  await page.keyboard.press("Tab");
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.tagName))
    .not.toBe("BODY");
});

test("carrier sees invited tenders and cannot open staff tools", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Log ud" }).click();
  await expect(page.getByLabel("E-mail")).toBeVisible();
  await logIn(page, "dana@bluefjord.test");
  await page.goto("/");

  await expect(page).toHaveURL(/\/tenders$/);
  await expect(
    page.getByRole("heading", { name: "Inviterede udbud", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Du har ingen inviterede udbud" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Upload" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sammenlign" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Filer" })).toHaveCount(0);

  await page.goto("/compare");
  await expect(page).toHaveURL(/\/tenders$/);

  await page.goto("/files");
  await expect(page).toHaveURL(/\/tenders$/);
});

test("upload: map columns, process, see issues and download", async ({
  page,
}) => {
  await page.goto("/upload");
  await page.locator("#shipment-file").setInputFiles({
    name: "shipments.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(shipmentsCsv),
  });

  await expect(
    page.getByRole("heading", { name: "Er kolonnerne rigtige?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Tjek eksempel" }).click();
  await expect(
    page.getByText("I eksemplet er 2 af 3 rækker ikke i orden."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Behandl hele filen" }).click();
  await expect(
    page.getByRole("heading", { name: "Filen er behandlet" }),
  ).toBeVisible();
  await expect(page.getByText("Dublet: 1")).toBeVisible();
  await expect(page.getByText("Ugyldig: 1")).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download resultat" }).click();
  expect((await download).suggestedFilename()).toBe("shipments-processed.xlsx");

  await page
    .getByRole("button", { name: "Gem i virksomhedens lagring" })
    .click();
  await expect(page.getByText("Gemt i virksomhedens lagring.")).toBeVisible();
});

test("upload: draft is saved and can be reopened", async ({ page }) => {
  await page.goto("/upload");
  await page.locator("#shipment-file").setInputFiles({
    name: "draft.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(shipmentsCsv),
  });
  await page.getByRole("button", { name: "Gem kladde" }).click();
  await expect(
    page.getByText("Kladden er gemt i virksomhedens lagring."),
  ).toBeVisible();

  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Gemte kladder" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Åbn" }).first().click();
  await expect(
    page.getByRole("heading", { name: "Er kolonnerne rigtige?" }),
  ).toBeVisible();
});

test("staff navigation stays available from the tenders page", async ({
  page,
}) => {
  await page.goto("/tenders");

  await expect(
    page.getByRole("link", { name: "Upload" }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Sammenlign" }).first(),
  ).toBeVisible();
  await page.getByRole("link", { name: "Filer" }).first().click();
  await expect(
    page.getByRole("heading", {
      name: "Forsendelsesfiler i virksomhedens lagring",
    }),
  ).toBeVisible();
});

test("compare: shows the calculated price and marks reliability as not available", async ({
  page,
}) => {
  await page.goto("/compare");
  await page.getByLabel("Fra postnummer").fill("8300");
  await page.getByLabel("Til postnummer").fill("2680");
  await page.getByLabel("Vægt (kg)").fill("250");
  await page.getByRole("button", { name: "Sammenlign priser" }).click();

  await expect(page.getByText("Blue Fjord", { exact: true })).toBeVisible();
  await expect(page.getByText("500,00 DKK").first()).toBeVisible();
  await expect(page.getByText("Ikke tilgængelig").first()).toBeVisible();
  await expect(page.getByText(/%/)).toHaveCount(0);
});

test("compare: a shipment to another country is not priced from Danish zones", async ({
  page,
}) => {
  await page.goto("/compare");
  await page.getByLabel("Til land").selectOption("SE");
  await page.getByLabel("Fra postnummer").fill("8300");
  await page.getByLabel("Til postnummer").fill("2680");
  await page.getByLabel("Vægt (kg)").fill("250");
  await page.getByRole("button", { name: "Sammenlign priser" }).click();

  await expect(
    page.getByText("Transportørens tarif dækker ikke det valgte land.").first(),
  ).toBeVisible();
  await expect(page.getByText("500,00 DKK")).toHaveCount(0);
});

const XLSX_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

test("upload: a sea import Excel creates the tender with its ports", async ({
  page,
}) => {
  await page.goto("/upload");
  await expect(page.getByLabel("Forsendelsesliste")).toBeChecked();
  await expect(page.locator("#shipment-file")).toHaveCount(1);

  await page.getByLabel("Nyt søfragt-udbud (import)").check();
  await expect(page.locator("#shipment-file")).toHaveCount(0);
  await page.getByLabel("Vælg Excel-fil (.xlsx)").setInputFiles({
    name: "Sea import China 2027.xlsx",
    mimeType: XLSX_TYPE,
    buffer: await buildSeaTemplate([
      { city: "Shanghai", cells: { D: 5 } },
      { city: "Ningbo-Zhoushan", cells: { D: 2 } },
    ]),
  });
  await expect(page.getByLabel(/^Udbuddets titel/)).toHaveValue(
    "Sea import China 2027",
  );
  await page.getByRole("button", { name: "Opret udbud fra Excel" }).click();

  await expect(page).toHaveURL(/\/tenders\/[0-9a-f-]+$/);
  await expect(
    page.getByRole("heading", { name: "Sea import China 2027" }),
  ).toBeVisible();
  await expect(page.getByLabel("By / havn").first()).toHaveValue("Shanghai");
});

test("upload: a basis Excel creates an express tender with its shipment rows", async ({
  page,
}) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("DK-SE");
  sheet.getCell("B14").value = "0-1 kg";
  sheet.getCell("E14").value = 250;
  sheet.getCell("J14").value = 0.25;

  await page.goto("/upload");
  await page.getByLabel("Nyt express-udbud").check();
  await page.getByLabel("Vælg Excel-fil (.xlsx)").setInputFiles({
    name: "Express basis 2027.xlsx",
    mimeType: XLSX_TYPE,
    buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
  });
  await page.getByRole("button", { name: "Opret udbud fra Excel" }).click();

  await expect(
    page.getByRole("heading", { name: "Express basis 2027" }),
  ).toBeVisible();
  await expect(page.getByText("Express", { exact: true })).toBeVisible();
});

test("upload: staff put a carrier's price sheet on an open tender", async ({
  page,
}) => {
  await createOpenTender(page, "Price sheet 2027");
  await page.goto("/upload");
  await page.getByLabel("Transportørens prisark").check();
  await page
    .getByRole("combobox", { name: "Åbent udbud" })
    .selectOption({ label: "Price sheet 2027" });
  await page.getByRole("combobox", { name: "Transportør" }).selectOption({
    label: "Blue Fjord",
  });
  await page
    .getByLabel("Vælg Excel-fil (.xlsx)")
    .setInputFiles(`${decodeURIComponent(FIXTURES)}carrier-north-valid.xlsx`);
  await page.getByRole("button", { name: "Upload prisark" }).click();
  await expect(
    page.getByText("Tilbuddet er uploadet for transportøren."),
  ).toBeVisible();
});

test("an administrator can rename an open tender and move it to any status", async ({
  page,
}) => {
  await createOpenTender(page, "Status 2027");
  await expect(page.getByText("Det er åbent, fordi")).toBeVisible();

  await page.getByRole("link", { name: "Rediger udbud" }).click();
  await expect(page.getByLabel("Valuta")).toBeDisabled();
  await page.getByLabel("Navn på udbud").fill("Status 2027 omdøbt");
  await page.getByRole("button", { name: "Gem ændringer" }).click();
  await expect(
    page.getByRole("heading", { name: "Status 2027 omdøbt" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Luk udbud" }).click();
  await expect(page.getByText("Det er lukket, fordi")).toBeVisible();
  await page.getByRole("button", { name: "Genåbn udbud" }).click();
  await page.getByRole("button", { name: "Sæt tilbage til kladde" }).click();
  await expect(page.getByText("Det er en kladde, fordi")).toBeVisible();
  await page.getByRole("button", { name: "Åbn udbud" }).click();
  await expect(page.getByRole("button", { name: "Luk udbud" })).toBeVisible();
});

test("staff find a tender by the name of an invited carrier from any page", async ({
  page,
}) => {
  await createOpenTender(page, "Search target 2027");
  await page.goto("/compare");
  await page.getByLabel("Søg udbud eller transportør").fill("blue fj");
  const hit = page.getByRole("link", { name: /Search target 2027/ });
  await expect(hit).toContainText("Blue Fjord");
  await hit.click();
  await expect(page).toHaveURL(/\/tenders\/[0-9a-f-]+$/);
  await expect(
    page.getByRole("heading", { name: "Search target 2027" }),
  ).toBeVisible();
});

test("inviting carriers lists who is invited, who is not, and explains what happens", async ({
  page,
}) => {
  await page.goto("/tenders/new");
  await page.getByLabel("Navn på udbud").fill("Invite lists 2027");
  await page.getByLabel("Kundereference").fill("SA-INV-01");
  await page.getByLabel("Visningstidszone").fill("Europe/Copenhagen");
  await page.getByLabel("Valuta").selectOption("DKK");
  await page.getByLabel("Leveringstype").selectOption("express");
  await page.getByLabel("Måleenhed").selectOption("LDM");
  await page.getByRole("button", { name: "Opret udbud" }).click();
  await expect(page).toHaveURL(/\/tenders\/[0-9a-f-]+$/);

  const panel = page.locator(".invitation-panel");
  await expect(
    panel.getByText("Ingen transportører er inviteret endnu."),
  ).toBeVisible();
  await expect(panel.getByText("Der sendes ingen e-mail.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^Inviter valgte \(0\)/ }),
  ).toBeDisabled();

  await panel.getByLabel("Blue Fjord").check();
  await page.getByRole("button", { name: "Inviter valgte (1)" }).click();
  await expect(page.getByText("Transportørerne er inviteret.")).toBeVisible();
  await expect(panel.locator(".invited-list")).toContainText("Blue Fjord");
  await expect(panel.getByLabel("Blue Fjord")).toHaveCount(0);
  await expect(panel.getByLabel("Second Haul")).toBeVisible();
});

test("a consultant can open and close a tender but not move it back", async ({
  page,
}) => {
  await signInAs(page, "consultant@example.test");
  await createOpenTender(page, "Consultant status 2027");
  await page.getByRole("button", { name: "Luk udbud" }).click();
  await expect(page.getByText("Det er lukket, fordi")).toBeVisible();
  await expect(page.getByRole("button", { name: "Genåbn udbud" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Sæt tilbage til kladde" }),
  ).toHaveCount(0);
});

test("a consultant creates a tender, invites carriers and opens it", async ({
  page,
}) => {
  await signInAs(page, "consultant@example.test");
  await createOpenTender(page, "Consultant 2027");
  await openBidsTab(page);
  await expect(page.getByText(/Priserne er lukkede/)).toBeVisible();
  await expect(page.getByText("Ikke afsendt endnu")).toHaveCount(2);
});

test("admin uploads a carrier's prices, closes the tender and compares", async ({
  page,
}) => {
  await createOpenTender(page, "Staff upload 2027");
  await openBidsTab(page);
  const row = page.locator(".bid-status-list li", { hasText: "Blue Fjord" });
  await row
    .getByLabel("Upload prisark Blue Fjord")
    .setInputFiles(`${decodeURIComponent(FIXTURES)}carrier-north-valid.xlsx`);
  await row
    .getByRole("button", { name: "Upload prisark", exact: true })
    .click();
  await expect(
    row.getByText("Tilbuddet er uploadet for transportøren."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Overblik", exact: true }).click();
  await saveBasis(page, "DE", "100");
  await page.getByRole("button", { name: "Luk udbud" }).click();
  await openBidsTab(page);
  await page.getByRole("button", { name: "Sammenlign", exact: true }).click();
  await expect(
    page
      .locator(".comparison-table")
      .first()
      .getByRole("row", { name: /Test Carrier North/ }),
  ).toContainText("5500.00 DKK");

  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download alle rækker (Excel)" })
    .click();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(await (await download).path());
  expect(workbook.getWorksheet("Carrier prices")?.getCell("A2").value).toBe(
    "Test Carrier North",
  );
  expect(workbook.getWorksheet("Shipment basis")?.getCell("C2").value).toBe(
    100,
  );
});

async function createOpenTender(page: Page, name: string): Promise<string> {
  await page.goto("/tenders/new");
  await page.getByLabel("Navn på udbud").fill(name);
  await page.getByLabel("Kundereference").fill("SA-LIFE-01");
  await page.getByLabel("Visningstidszone").fill("Europe/Copenhagen");
  await page.getByLabel("Valuta").selectOption("DKK");
  await page.getByLabel("Leveringstype").selectOption("express");
  await page.getByLabel("Måleenhed").selectOption("LDM");
  await page.getByRole("button", { name: "Opret udbud" }).click();
  await expect(page).toHaveURL(/\/tenders\/[0-9a-f-]+$/);
  const tenderId = page.url().split("/").pop() ?? "";
  await page.getByLabel("Blue Fjord").check();
  await page.getByLabel("Second Haul").check();
  await page.getByRole("button", { name: /^Inviter valgte/ }).click();
  await expect(page.getByText("Transportørerne er inviteret.")).toBeVisible();
  await page.getByRole("button", { name: "Åbn udbud" }).click();
  await expect(page.getByRole("button", { name: "Luk udbud" })).toBeVisible();
  return tenderId;
}

const FIXTURES = new URL(
  "./../fixtures/express/",
  import.meta.url,
).pathname.replace(/^\/([A-Z]:)/, "$1");

async function submitBid(page: Page, fileName: string) {
  await page
    .getByLabel("Vælg prisark (.xlsx)")
    .setInputFiles(decodeURIComponent(FIXTURES) + fileName);
  await page.getByRole("button", { name: "Send tilbud" }).click();
}

async function openBidsTab(page: Page) {
  await page.getByRole("button", { name: "Bud", exact: true }).click();
}

async function saveBasis(page: Page, country: string, shipments: string) {
  await page.getByLabel("Land").selectOption(country);
  await page.getByLabel(`${country} 0-1 kg Antal forsendelser`).fill(shipments);
  await page.getByRole("button", { name: "Gem grundlag" }).click();
  await expect(page.getByText("Grundlag gemt.")).toBeVisible();
}

async function signInAs(page: Page, email: string) {
  await page.getByRole("button", { name: "Log ud" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await logIn(page, email);
}

test("tender lifecycle: carriers upload real workbooks, staff compare and export", async ({
  page,
}) => {
  await createOpenTender(page, "Lifecycle bid 2027");

  await signInAs(page, "dana@bluefjord.test");
  await page.getByRole("link", { name: "Lifecycle bid 2027" }).click();
  await submitBid(page, "invalid-missing-price.xlsx");
  await expect(page.getByText(/DK-DE.*0-1 kg/)).toBeVisible();
  await submitBid(page, "carrier-north-valid.xlsx");
  await expect(page.getByText("Sendt til godkendelse.")).toBeVisible();

  await signInAs(page, "erik@secondhaul.test");
  await page.getByRole("link", { name: "Lifecycle bid 2027" }).click();
  await submitBid(page, "invalid-wrong-sheets.xlsx");
  await expect(page.getByText(/No DK country sheets/)).toBeVisible();
  await submitBid(page, "carrier-south-valid.xlsx");
  await expect(page.getByText("Sendt til godkendelse.")).toBeVisible();

  await signInAs(page, "staff@example.test");
  await page.getByRole("link", { name: "Lifecycle bid 2027" }).click();
  await saveBasis(page, "DE", "100");
  await page.getByRole("button", { name: "Luk udbud" }).click();
  await openBidsTab(page);
  await page.getByRole("button", { name: "Sammenlign", exact: true }).click();
  const results = page.locator(".comparison-table").first();
  const north = results.getByRole("row", { name: /Test Carrier North/ });
  await expect(north).toContainText("5500.00 DKK");
  await expect(north).toContainText("Billigst");
  await expect(
    results.getByRole("row", { name: /Test Carrier South/ }),
  ).toContainText("5525.00 DKK");

  const pickup = page.getByRole("region", { name: "Prisoversigt" });
  await expect(pickup.getByRole("row", { name: /^0-1 kg/ })).toContainText(
    "21.00",
  );

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download resultat Excel" }).click();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(await (await download).path());
  expect(workbook.worksheets[0]?.getCell("A2").value).toBe(
    "Test Carrier North",
  );
  expect(workbook.getWorksheet("Per country")?.getCell("A2").value).toBe("DE");

  await north.getByRole("button", { name: "Tildel" }).click();
  await expect(page.getByText("Udbuddet er tildelt.")).toBeVisible();
  await expect(north).toContainText("Tildelt");

  await signInAs(page, "dana@bluefjord.test");
  await page.getByRole("link", { name: "Lifecycle bid 2027" }).click();
  // Carriers get the outcome by e-mail from a master, never in the app.
  await expect(page.getByText(/Tillykke|tildelt en anden/)).toHaveCount(0);
});

test("tender workspace: staff saves a price and it survives a reload", async ({
  page,
}) => {
  await createOpenTender(page, "Lifecycle workspace 2027");
  await page.getByRole("link", { name: "Tilbudsskabelon" }).click();
  await page.getByRole("tab", { name: "Express price workbook" }).click();
  await page.getByRole("tab", { name: /^DK-BE/ }).click();
  await page.getByRole("textbox", { name: /DK-BE/ }).first().fill("12,5");
  await page.getByRole("button", { name: "Gem ændringer" }).click();
  await expect(page.getByText("Kladde gemt")).toBeVisible();

  await page.reload();
  await page.getByRole("tab", { name: "Express price workbook" }).click();
  await page.getByRole("tab", { name: /^DK-BE/ }).click();
  await expect(
    page.getByRole("textbox", { name: /DK-BE/ }).first(),
  ).toHaveValue("12,5");
});

const NAV_BY_ROLE: [string, string, string[]][] = [
  [
    "staff",
    "staff@example.test",
    ["/tenders", "/upload", "/files", "/compare"],
  ],
  ["carrier", "dana@bluefjord.test", ["/tenders"]],
];

for (const [role, email, routes] of NAV_BY_ROLE) {
  test(`${role}: sign in from the homepage button and open every page`, async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Log ud" }).click();
    await expect(page.getByLabel("E-mail")).toBeVisible();
    await page.goto("/");
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("response", (response) => {
      if (response.status() >= 500) problems.push(response.url());
    });

    await page.getByRole("link", { name: "Log ind" }).first().click();
    await expect(page.getByLabel("E-mail")).toBeVisible();
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page).toHaveURL(/\/tenders$/);

    for (const route of routes) {
      await page.goto(route);
      await expect(page.locator("main h1").first()).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${route}$`));
    }
    expect(problems).toEqual([]);
  });
}

test("a wrong password shows an error and stays on the login page", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Log ud" }).click();
  await expect(page.getByLabel("E-mail")).toBeVisible();
  await page.getByLabel("E-mail").fill("staff@example.test");
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test("signing out returns to the login page and blocks the app", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Log ud" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/tenders");
  await expect(page.getByLabel("E-mail")).toBeVisible();
});

test("carriers fill the express workbook in the app and staff compare the result", async ({
  page,
}) => {
  await createOpenTender(page, "Online pricing 2027");

  await signInAs(page, "dana@bluefjord.test");
  await page.getByRole("link", { name: "Online pricing 2027" }).click();
  await page.getByRole("link", { name: "Tilbudsskabelon" }).click();
  await expect(
    page.getByRole("tab", { name: "Express price workbook" }),
  ).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "Customer bidding workbook" }),
  ).toHaveCount(0);

  await page.getByRole("tab", { name: /^DK-DE/ }).click();
  await page.getByLabel("Leverandørnavn").fill("Blue Fjord Online");
  const cells = page.getByRole("textbox", { name: /^DK-DE / });
  for (const cell of await cells.all()) await cell.fill("10");
  await page.getByRole("button", { name: "Gem ændringer" }).click();
  await expect(page.getByText("Kladde gemt")).toBeVisible();
  await page.getByRole("button", { name: "Send tilbud" }).click();
  await expect(page.getByText("Sendt til godkendelse.")).toBeVisible();

  await signInAs(page, "staff@example.test");
  await page.getByRole("link", { name: "Online pricing 2027" }).click();
  await saveBasis(page, "DE", "100");
  await page.getByRole("button", { name: "Luk udbud" }).click();
  await openBidsTab(page);
  await page.getByRole("button", { name: "Sammenlign", exact: true }).click();
  await expect(
    page
      .locator(".comparison-table")
      .first()
      .getByRole("row", { name: /Blue Fjord Online/ }),
  ).toContainText("1000.00 DKK");
});

test("staff see a carrier's bid after a reload, with no prices", async ({
  page,
  browser,
}) => {
  await createOpenTender(page, "Live status 2027");
  await openBidsTab(page);
  const status = page.getByRole("region", { name: "Tilbudsstatus" });
  await expect(status.getByText("Ikke afsendt endnu")).toHaveCount(2);

  const carrierPage = await (await browser.newContext()).newPage();
  await carrierPage.goto("/login");
  await carrierPage.getByLabel("E-mail").fill("dana@bluefjord.test");
  await carrierPage.getByLabel("Password").fill(PASSWORD);
  await carrierPage.getByRole("button", { name: "Log in" }).click();
  await carrierPage.getByRole("link", { name: "Live status 2027" }).click();
  await submitBid(carrierPage, "carrier-north-valid.xlsx");
  await expect(carrierPage.getByText("Sendt til godkendelse.")).toBeVisible();

  await page.reload();
  await openBidsTab(page);
  await expect(status.getByText(/Afsendt v1/)).toBeVisible();
  await expect(status.getByText("Ikke afsendt endnu")).toHaveCount(1);
  await expect(page.getByText("5500.00")).toHaveCount(0);
});

test("an expired session sends the user back to the login page", async ({
  page,
}) => {
  const nav = page.getByRole("navigation", { name: "Primær navigation" });
  await nav.getByRole("link", { name: "Filer" }).waitFor();
  await page.context().clearCookies();
  await nav.getByRole("link", { name: "Filer" }).click();
  await expect(page.getByLabel("E-mail")).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test("a signed-out visitor to a deep link gets the login page, then the page", async ({
  browser,
}) => {
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/tenders/new");
  await expect(visitor.getByLabel("E-mail")).toBeVisible();
  await visitor.getByLabel("E-mail").fill("staff@example.test");
  await visitor.getByLabel("Password").fill(PASSWORD);
  await visitor.getByRole("button", { name: "Log in" }).click();
  await expect(visitor.getByLabel("Navn på udbud")).toBeVisible();
});

test("an administrator adds a carrier and invites a user who can then sign in", async ({
  page,
}) => {
  await page.getByRole("link", { name: "Brugere" }).click();
  await page.getByLabel("Firmanavn").fill("New Haul ApS");
  await page.getByRole("button", { name: "Tilføj transportør" }).click();
  await expect(page.locator("li", { hasText: "New Haul ApS" })).toBeVisible();

  await page.getByLabel("E-mail", { exact: true }).fill("kim@newhaul.test");
  await page.getByLabel("Navn", { exact: true }).fill("Kim Haul");
  await page.locator("select").last().selectOption({ label: "New Haul ApS" });
  await page.getByRole("button", { name: "Inviter bruger" }).click();
  const link = await page.getByLabel("Engangslink").last().inputValue();
  expect(link).toContain("/accept-invitation?token=");

  await page.getByRole("button", { name: "Log ud" }).click();
  const url = new URL(link);
  await page.goto(url.pathname + url.search);
  await page.getByLabel("New password").fill("a-Long-Enough-Passphrase-1");
  await page
    .getByLabel("Repeat the password")
    .fill("a-Long-Enough-Passphrase-1");
  await page.getByRole("button", { name: "Save password" }).click();
  await page.goto("/login");
  await page.getByLabel("E-mail").fill("kim@newhaul.test");
  await page.getByLabel("Password").fill("a-Long-Enough-Passphrase-1");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/tenders$/);
  await expect(page.getByRole("link", { name: "Brugere" })).toHaveCount(0);
});

test("only an administrator can open the user screen", async ({ page }) => {
  await signInAs(page, "dana@bluefjord.test");
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/tenders$/);
});

test("staff import a shipment basis from the express workbook", async ({
  page,
}) => {
  await createOpenTender(page, "Basis import 2027");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("DK-SE");
  sheet.getCell("B14").value = "0-1 kg";
  sheet.getCell("E14").value = 250;
  sheet.getCell("J14").value = 0.25;
  const file = Buffer.from(await workbook.xlsx.writeBuffer());
  await page.locator('input[type="file"][hidden]').setInputFiles({
    name: "volumes.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: file,
  });
  await expect(page.getByText(/Grundlag hentet fra Excel/)).toBeVisible();
  await page.getByLabel("Land").selectOption("SE");
  await expect(page.getByLabel("SE 0-1 kg Antal forsendelser")).toHaveValue(
    "250",
  );
  await expect(page.getByLabel("SE 0-1 kg % Economy")).toHaveValue("25");
});

test("sea tender: S&A sets up the template and the carrier fills the price side", async ({
  page,
}) => {
  await page.goto("/tenders/new");
  await page.getByLabel("Navn på udbud").fill("Sea template 2027");
  await page.getByLabel("Kundereference").fill("SA-SEA-01");
  await page.getByLabel("Visningstidszone").fill("Europe/Copenhagen");
  await page.getByLabel("Valuta").selectOption("DKK");
  await page.getByLabel("Måleenhed").selectOption("LDM");
  await page.getByLabel("Transporttype").selectOption("sea");
  await page.getByRole("button", { name: "Opret udbud" }).click();
  await expect(page).toHaveURL(/\/tenders\/[0-9a-f-]+$/);

  await page.getByLabel("Valutakurs (DKK pr. USD)").fill("7,3");
  await page.getByRole("button", { name: "Gem kurs" }).click();
  await expect(page.getByText("7,3000")).toBeVisible();
  await page
    .getByLabel("Upload udfyldt skabelon (havne og mængder)")
    .setInputFiles({
      name: "Prisskabelon - Import Sea CN.xlsx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: await buildSeaTemplate([
        { city: "Shanghai", cells: { D: 5 } },
        { city: "Ningbo-Zhoushan", cells: { D: 2 } },
      ]),
    });
  await expect(
    page.getByText("2 oprindelser er læst fra filen."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Gem oprindelser" }).click();
  await expect(page.getByText("Gemt.")).toBeVisible();
  await page.getByLabel("Blue Fjord").check();
  await page.getByRole("button", { name: /^Inviter valgte/ }).click();
  await expect(page.getByText("Transportørerne er inviteret.")).toBeVisible();
  await page.getByRole("button", { name: "Åbn udbud" }).click();
  await expect(page.getByRole("button", { name: "Luk udbud" })).toBeVisible();

  await signInAs(page, "dana@bluefjord.test");
  await page.getByRole("link", { name: "Sea template 2027" }).click();
  await page.getByRole("tab", { name: "Pris pr. enhed (USD)" }).click();
  await expect(page.getByLabel("Shanghai dc20")).toBeVisible();
  await page.getByLabel("Upload udfyldt skabelon (priser)").setInputFiles({
    name: "Prisskabelon - Import Sea CN.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await buildSeaTemplate([
      {
        city: "Shanghai",
        cells: {
          H: 1000,
          S: 3200,
          AH: "Blue Fjord Line",
          AI: "Weekly",
          AJ: "30 days",
        },
      },
      { city: "Ningbo-Zhoushan", cells: { H: 900, S: 3200 } },
      { city: "Qingdao", cells: { H: 800 } },
    ]),
  });
  await expect(page.getByText(/2 oprindelser er læst.*Qingdao/)).toBeVisible();
  await page.getByRole("tab", { name: "Omkostning og total" }).click();
  // 5 x (1000 x 7,3 + 3200) + 2 x (900 x 7,3 + 3200) = 72.040,00 DKK
  await expect(page.getByText("72.040,00").first()).toBeVisible();
  await page.getByRole("button", { name: "Indsend priser" }).click();
  await expect(
    page.getByText("Priserne er indsendt som version 1."),
  ).toBeVisible();
});

test("library: the admin makes a folder, uploads into a country and moves the file", async ({
  page,
}) => {
  await page.goto("/files");
  await page.getByRole("tab", { name: "Bibliotek" }).click();
  await page.getByRole("button", { name: "China", exact: true }).click();
  await page.getByLabel("Upload fil hertil").setInputFiles({
    name: "kundeliste.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("demo"),
  });
  await expect(
    page.getByRole("cell", { name: "kundeliste.xlsx" }),
  ).toBeVisible();

  await page.getByLabel("Mappenavn").fill("Kunder");
  await page.getByRole("button", { name: "Opret mappe her" }).click();
  await expect(
    page.getByRole("heading", { name: "Sea import / China / Kunder" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "China", exact: true }).click();
  await page
    .getByLabel("Flyt til kundeliste.xlsx")
    .selectOption({ label: "Sea import / China / Kunder" });
  await expect(page.getByRole("cell", { name: "kundeliste.xlsx" })).toHaveCount(
    0,
  );

  await page.reload();
  await page.getByRole("tab", { name: "Bibliotek" }).click();
  await page.getByRole("button", { name: "Kunder", exact: true }).click();
  await expect(
    page.getByRole("cell", { name: "kundeliste.xlsx" }),
  ).toBeVisible();
});
