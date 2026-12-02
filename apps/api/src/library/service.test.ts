// These tests prove the library starts with country folders, only an admin changes it, and a
// bad tree (twin names, a loop, a stale save) is refused instead of stored.

import { describe, expect, it } from "vitest";
import type { AccessContext } from "../auth/permissions.ts";
import { Documents } from "../storage/documents.ts";
import { StorageError } from "../storage/errors.ts";
import { createMemoryStorage } from "../testing/memoryStorage.ts";
import {
  LibraryAccessError,
  LibraryInvalidError,
  LibraryService,
} from "./service.ts";

const master: AccessContext = {
  userId: "66666666-6666-4666-8666-666666666666",
  organisationId: "slinkert-aaroe",
  role: "master",
};
const consultant: AccessContext = { ...master, role: "consultant" };
const carrier: AccessContext = {
  userId: "22222222-2222-4222-8222-222222222222",
  organisationId: "33333333-3333-4333-8333-333333333333",
  role: "carrier",
};

const service = () =>
  new LibraryService({ documents: new Documents(createMemoryStorage()) });
const ID_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ID_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describe("document library", () => {
  it("starts with a Sea import folder that has one folder per country", async () => {
    const library = await service().get(consultant);
    const sea = library.folders.find((folder) => folder.name === "Sea import");
    const countries = library.folders.filter(
      (folder) => folder.parentId === sea?.id,
    );
    expect(library.revision).toBe(0);
    expect(countries.map((folder) => folder.name)).toContain("China");
    expect(countries).toHaveLength(15);
  });

  it("lets an admin save a tree that staff then read, and refuses others", async () => {
    const library = service();
    const folders = [
      { id: ID_A, name: "Customers", parentId: null },
      { id: ID_B, name: "Nordic", parentId: ID_A },
    ];
    const saved = await library.save(master, {
      folders,
      files: [{ fileId: "file-1", folderId: ID_B }],
      expectedRevision: 0,
    });
    expect(saved.revision).toBe(1);
    expect((await library.get(consultant)).files[0]?.folderId).toBe(ID_B);
    const again = { folders, files: [], expectedRevision: 1 };
    await expect(library.save(consultant, again)).rejects.toBeInstanceOf(
      LibraryAccessError,
    );
    await expect(library.get(carrier)).rejects.toBeInstanceOf(
      LibraryAccessError,
    );
  });

  it("refuses twin folder names, a loop and a file in a missing folder", async () => {
    const library = service();
    const save = (folders: object[], files: object[] = []) =>
      library.save(master, { folders, files, expectedRevision: 0 });
    await expect(
      save([
        { id: ID_A, name: "Same", parentId: null },
        { id: ID_B, name: "same", parentId: null },
      ]),
    ).rejects.toBeInstanceOf(LibraryInvalidError);
    await expect(
      save([
        { id: ID_A, name: "One", parentId: ID_B },
        { id: ID_B, name: "Two", parentId: ID_A },
      ]),
    ).rejects.toThrow(/loop/);
    await expect(
      save([], [{ fileId: "file-1", folderId: ID_A }]),
    ).rejects.toBeInstanceOf(LibraryInvalidError);
  });

  it("reports a stale revision as a conflict", async () => {
    const library = service();
    const body = { folders: [], files: [] };
    await library.save(master, { ...body, expectedRevision: 0 });
    await expect(
      library.save(master, { ...body, expectedRevision: 0 }),
    ).rejects.toBeInstanceOf(StorageError);
  });
});
