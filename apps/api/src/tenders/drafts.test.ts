import {
  findTemplateVersion,
  type TemplateVersionBinding,
  verifiedTemplateView,
} from "@freight-desk/shared";
import { describe, expect, it } from "vitest";
import { StorageError } from "../storage/errors.ts";
import type { PrincipalDocuments } from "../storage/principalDocuments.ts";
import type {
  Principal,
  StorageDestination,
  StoredFile,
} from "../storage/types.ts";
import {
  TenderAccessError,
  TenderDraftConflictError,
  TenderDraftService,
  TenderDraftValidationError,
} from "./drafts.ts";

const staff: Principal = {
  userId: "staff-1",
  organizationId: "org-1",
  role: "staff",
  allowedDestinationKeys: ["*"],
  permissions: {
    readFiles: true,
    readOrganisationFiles: true,
    readTemplates: true,
    uploadFiles: true,
    deleteFiles: true,
    deleteOrganisationFiles: true,
  },
};

const carrierA: Principal = {
  ...staff,
  userId: "carrier-user-a",
  carrierId: "carrier-a",
  role: "carrier",
  allowedDestinationKeys: ["tenders/t1", "tenders/t2"],
  permissions: { ...staff.permissions, readOrganisationFiles: false },
};

const adminA: Principal = {
  ...staff,
  userId: "admin-a",
};

const adminB: Principal = {
  ...staff,
  userId: "admin-b",
};

describe("tender draft persistence boundary", () => {
  it("persists raw zero, keeps blank empty, and rejects stale revisions", async () => {
    const documents = new FakeDocuments();
    const service = new TenderDraftService(
      documents as unknown as PrincipalDocuments,
    );
    const binding = expressBinding();
    await service.configure(staff, "t1", {
      expressPriceTemplate: binding,
      invitedCarrierIds: ["carrier-a", "carrier-b"],
    });

    const empty = await service.getDraft(staff, "t1", "express-price");
    expect(empty).toMatchObject({ revision: 0, values: {} });

    const saved = await service.saveDraftForTender(staff, "t1", {
      templateId: "express-price",
      templateVersion: binding.templateVersion,
      sourceSha256: binding.sourceSha256,
      expectedRevision: 0,
      values: { "express-price|DK-BE|C14": "0" },
    });
    expect(saved.values["express-price|DK-BE|C14"]).toBe("0");
    expect(
      (await service.getDraft(staff, "t1", "express-price")).values[
        "express-price|DK-BE|C14"
      ],
    ).toBe("0");

    await expect(
      service.saveDraftForTender(staff, "t1", {
        templateId: "express-price",
        templateVersion: binding.templateVersion,
        sourceSha256: binding.sourceSha256,
        expectedRevision: 0,
        values: { "express-price|DK-BE|C14": "1" },
      }),
    ).rejects.toBeInstanceOf(TenderDraftConflictError);

    await expect(
      service.saveDraftForTender(staff, "t1", {
        templateId: "express-price",
        templateVersion: binding.templateVersion,
        sourceSha256: binding.sourceSha256,
        expectedRevision: 1,
        values: { "express-price|DK-BE|C14": "not-a-number" },
      }),
    ).rejects.toBeInstanceOf(TenderDraftValidationError);
  });

  it("lets a weight band be renamed but only to a real band", async () => {
    const service = new TenderDraftService(
      new FakeDocuments() as unknown as PrincipalDocuments,
    );
    const binding = expressBinding();
    await service.configure(staff, "t1", {
      expressPriceTemplate: binding,
      invitedCarrierIds: ["carrier-a"],
    });
    const save = (revision: number, label: string) =>
      service.saveDraftForTender(staff, "t1", {
        templateId: "express-price",
        templateVersion: binding.templateVersion,
        sourceSha256: binding.sourceSha256,
        expectedRevision: revision,
        values: { "express-price|DK-BE|B14": label },
      });
    const saved = await save(0, "0-0,2 kg");
    expect(saved.values["express-price|DK-BE|B14"]).toBe("0-0,2 kg");
    await expect(save(1, "light")).rejects.toBeInstanceOf(
      TenderDraftValidationError,
    );
  });

  it("does not share commercial drafts across owners or tenders", async () => {
    const documents = new FakeDocuments();
    const service = new TenderDraftService(
      documents as unknown as PrincipalDocuments,
    );
    const binding = expressBinding();
    await service.configure(staff, "t1", {
      expressPriceTemplate: binding,
      invitedCarrierIds: ["carrier-a", "carrier-b"],
    });
    await service.configure(staff, "t2", {
      expressPriceTemplate: binding,
      invitedCarrierIds: ["carrier-a"],
    });

    await service.saveDraftForTender(adminA, "t1", {
      templateId: "express-price",
      templateVersion: binding.templateVersion,
      sourceSha256: binding.sourceSha256,
      expectedRevision: 0,
      values: { "express-price|DK-BE|C14": "1,25" },
    });
    await service.saveDraftForTender(adminA, "t2", {
      templateId: "express-price",
      templateVersion: binding.templateVersion,
      sourceSha256: binding.sourceSha256,
      expectedRevision: 0,
      values: { "express-price|DK-BE|C14": "2,50" },
    });

    expect(
      (await service.getDraft(adminA, "t1", "express-price")).values[
        "express-price|DK-BE|C14"
      ],
    ).toBe("1,25");
    expect(
      (await service.getDraft(adminA, "t2", "express-price")).values[
        "express-price|DK-BE|C14"
      ],
    ).toBe("2,50");
    expect(
      (await service.getDraft(adminB, "t1", "express-price")).values,
    ).toEqual({});
    expect(
      (await service.getDraft(adminB, "t2", "express-price")).values,
    ).toEqual({});
  });

  it("lets an invited carrier price the express workbook but not see the bidding workbook", async () => {
    const documents = new FakeDocuments();
    const service = new TenderDraftService(
      documents as unknown as PrincipalDocuments,
    );
    const binding = expressBinding();
    await service.configure(staff, "t1", {
      biddingTemplate: biddingBinding(),
      expressPriceTemplate: binding,
      invitedCarrierIds: ["carrier-a"],
    });

    const templates = await service.getTemplates(carrierA, "t1");
    expect(templates.items.map((item) => item.template.kind)).toEqual([
      "express-price",
    ]);
    await expect(
      service.getDraft(carrierA, "t1", "customer-bidding"),
    ).rejects.toBeInstanceOf(TenderAccessError);
    const saved = await service.saveDraftForTender(carrierA, "t1", {
      templateId: "express-price",
      templateVersion: binding.templateVersion,
      sourceSha256: binding.sourceSha256,
      expectedRevision: 0,
      values: { "express-price|DK-DE|C14": "42" },
    });
    expect(saved.revision).toBe(1);
  });
});

describe("tender draft permissions", () => {
  const carrierB: Principal = {
    ...carrierA,
    userId: "carrier-user-b",
    carrierId: "carrier-b",
  };
  const carrierC: Principal = {
    ...carrierA,
    userId: "carrier-user-c",
    carrierId: "carrier-c",
  };
  const cell = "express-price|DK-BE|C14";

  async function setup() {
    const service = new TenderDraftService(
      new FakeDocuments() as unknown as PrincipalDocuments,
    );
    const binding = expressBinding();
    await service.configure(staff, "t1", {
      expressPriceTemplate: binding,
      invitedCarrierIds: ["carrier-a", "carrier-b"],
    });
    const save = (
      principal: Principal,
      value: string,
      expectedRevision: number,
    ) =>
      service.saveDraftForTender(principal, "t1", {
        templateId: "express-price",
        templateVersion: binding.templateVersion,
        sourceSha256: binding.sourceSha256,
        expectedRevision,
        values: { [cell]: value },
      });
    return { service, save };
  }

  it("does not let a carrier configure tender templates", async () => {
    const { service } = await setup();
    await expect(
      service.configure(carrierA, "t1", {
        expressPriceTemplate: expressBinding(),
        invitedCarrierIds: ["carrier-a", "carrier-c"],
      }),
    ).rejects.toBeInstanceOf(TenderAccessError);
  });

  it("keeps an uninvited carrier out of the templates, the draft and saving", async () => {
    const { service, save } = await setup();
    await expect(service.getTemplates(carrierC, "t1")).rejects.toBeInstanceOf(
      TenderAccessError,
    );
    await expect(
      service.getDraft(carrierC, "t1", "express-price"),
    ).rejects.toBeInstanceOf(TenderAccessError);
    await expect(save(carrierC, "1", 0)).rejects.toBeInstanceOf(
      TenderAccessError,
    );
  });

  it("gives each invited carrier a private draft", async () => {
    const { service, save } = await setup();
    await save(carrierA, "100", 0);

    const seenByB = await service.getDraft(carrierB, "t1", "express-price");
    expect(seenByB).toMatchObject({ revision: 0, values: {} });

    await save(carrierB, "200", 0);
    expect(
      (await service.getDraft(carrierA, "t1", "express-price")).values[cell],
    ).toBe("100");
    expect(
      (await service.getDraft(carrierB, "t1", "express-price")).values[cell],
    ).toBe("200");
  });

  it("does not let a carrier overwrite another carrier's draft", async () => {
    const { service, save } = await setup();
    await save(carrierA, "100", 0);
    // B has its own draft at revision 0, so A’s revision is rejected, not applied.
    await expect(save(carrierB, "999", 1)).rejects.toBeInstanceOf(
      TenderDraftConflictError,
    );
    expect(
      (await service.getDraft(carrierA, "t1", "express-price")).values[cell],
    ).toBe("100");
  });
});

describe("tender draft cell rules", () => {
  const view = verifiedTemplateView("express-price");

  // Finds the first cell on any sheet whose column kind and row kind match.
  function firstCell(
    columnKind: (kind: string) => boolean,
    rowIs: (rowKind: string | undefined) => boolean,
  ): string {
    for (const sheet of view.sheets) {
      for (const section of sheet.sections) {
        for (const row of section.rows) {
          for (const column of section.columns) {
            if (
              column.sourceColumn &&
              columnKind(column.kind) &&
              rowIs(row.kind)
            ) {
              return `express-price|${sheet.name}|${column.sourceColumn}${row.sourceRow}`;
            }
          }
        }
      }
    }
    throw new Error("No matching cell in the express price workbook.");
  }

  async function trySave(principal: Principal, values: Record<string, string>) {
    const service = new TenderDraftService(
      new FakeDocuments() as unknown as PrincipalDocuments,
    );
    const binding = expressBinding();
    await service.configure(staff, "t1", {
      expressPriceTemplate: binding,
      invitedCarrierIds: ["carrier-a"],
    });
    return service.saveDraftForTender(principal, "t1", {
      templateId: "express-price",
      templateVersion: binding.templateVersion,
      sourceSha256: binding.sourceSha256,
      expectedRevision: 0,
      values,
    });
  }

  async function validationErrors(
    principal: Principal,
    values: Record<string, string>,
  ) {
    const error = await trySave(principal, values).catch((e) => e);
    expect(error).toBeInstanceOf(TenderDraftValidationError);
    return (error as TenderDraftValidationError).errors;
  }

  it.each([
    ["staff", staff],
    ["carrier", carrierA],
  ])(
    "rejects fixed cells even in a hand-made request from %s",
    async (_name, principal) => {
      const structural = firstCell(
        (k) => k === "structural",
        () => true,
      );
      const total = firstCell(
        (k) => k.startsWith("editable"),
        (r) => r === "total",
      );
      const values = {
        [structural]: "1",
        [total]: "1",
        "express-price|No such sheet|C14": "1",
        "customer-bidding|DK-BE|C14": "1",
        "express-price|DK-BE|not-a-cell": "1",
      };
      const errors = await validationErrors(principal, values);
      expect(Object.keys(errors).sort()).toEqual(Object.keys(values).sort());
    },
  );

  it("saves a cell of each editable kind", async () => {
    for (const kind of ["editable-decimal", "editable-currency"]) {
      const cell = firstCell(
        (k) => k === kind,
        (r) => r !== "total",
      );
      const saved = await trySave(carrierA, { [cell]: "12,5" });
      expect(saved.values[cell]).toBe("12,5");
    }
    const text = "express-price|DK-BE|C7";
    expect((await trySave(carrierA, { [text]: "Note" })).values[text]).toBe(
      "Note",
    );
  });
});

function biddingBinding(): TemplateVersionBinding {
  const template = findTemplateVersion("customer-bidding", "1.0.0");
  if (!template) throw new Error("The bidding template is not registered.");
  return {
    templateId: template.id,
    templateVersion: template.version,
    sourceSha256: template.source.sha256,
  };
}

function expressBinding(): TemplateVersionBinding {
  const template = findTemplateVersion("express-price", "1.0.0");
  if (!template) throw new Error("The express template is not registered.");
  return {
    templateId: template.id,
    templateVersion: template.version,
    sourceSha256: template.source.sha256,
  };
}

class FakeDocuments {
  private readonly files: { file: StoredFile; body: string }[] = [];
  private sequence = 0;

  async putJson(
    principal: Principal,
    destination: StorageDestination,
    name: string,
    value: unknown,
  ): Promise<StoredFile> {
    if (
      this.files.some(
        (entry) =>
          entry.file.name === name &&
          sameDestination(entry.file.destination, destination),
      )
    ) {
      throw new StorageError("conflict", "duplicate");
    }
    const id = `file-${++this.sequence}`;
    const file: StoredFile = {
      id,
      driveId: "fake",
      name,
      contentType: "application/json",
      size: JSON.stringify(value).length,
      ownerId: principal.userId,
      organizationId: principal.organizationId,
      destination,
      uploadedAt: new Date(0).toISOString(),
      modifiedAt: new Date(0).toISOString(),
      processingStatus: "processed",
      versionId: String(this.sequence),
      eTag: id,
      retentionHold: false,
      retentionUntil: null,
    };
    this.files.push({ file, body: JSON.stringify(value) });
    return file;
  }

  async list(
    principal: Principal,
    destination: StorageDestination,
    prefix = "",
  ) {
    return this.files
      .filter(({ file }) => sameDestination(file.destination, destination))
      .filter(({ file }) => file.name.startsWith(prefix))
      .filter(({ file }) => file.organizationId === principal.organizationId)
      .filter(
        ({ file }) =>
          principal.permissions.readOrganisationFiles ||
          file.ownerId === principal.userId,
      )
      .map(({ file }) => file);
  }

  async listShared(
    principal: Principal,
    destination: StorageDestination,
    prefix: string,
  ) {
    return this.files
      .filter(({ file }) => sameDestination(file.destination, destination))
      .filter(({ file }) => file.name.startsWith(prefix))
      .filter(({ file }) => file.organizationId === principal.organizationId)
      .map(({ file }) => file);
  }

  async readJson(_principal: Principal, fileId: string) {
    return this.files.find(({ file }) => file.id === fileId)?.body
      ? JSON.parse(
          this.files.find(({ file }) => file.id === fileId)?.body ?? "null",
        )
      : null;
  }

  async readSharedJson(principal: Principal, fileId: string) {
    return this.readJson(principal, fileId);
  }
}

function sameDestination(left: StorageDestination, right: StorageDestination) {
  return left.kind === right.kind && left.kind !== "tender"
    ? true
    : left.kind === "tender" &&
        right.kind === "tender" &&
        left.tenderId === right.tenderId;
}
