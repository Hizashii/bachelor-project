// The document library: folders the administrator makes and which stored file sits in which
// folder. The files themselves stay in one flat storage area; only this index is the tree,
// so it works the same on local disk and on SharePoint. Every save is a new numbered file.

import { randomUUID } from "node:crypto";
import { STANDARD_SEA_PORTS } from "@freight-desk/shared";
import { z } from "zod";
import type { AccessContext } from "../auth/permissions.ts";
import type { Documents } from "../storage/documents.ts";
import { StorageError } from "../storage/errors.ts";

const INDEX_PREFIX = "library-index-r";
const INDEX_PATTERN = /^library-index-r(\d+)\.json$/;
const LIBRARY = { kind: "library" } as const;
const MAX_FOLDERS = 500;
const MAX_DEPTH = 8;

export class LibraryAccessError extends Error {}
export class LibraryInvalidError extends Error {}

const folderSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(100),
    parentId: z.string().uuid().nullable(),
  })
  .strict();
const placementSchema = z
  .object({
    fileId: z.string().min(1).max(200),
    folderId: z.string().uuid().nullable(),
  })
  .strict();

export const libraryInputSchema = z
  .object({
    folders: z.array(folderSchema).max(MAX_FOLDERS),
    files: z.array(placementSchema).max(20_000),
    expectedRevision: z.number().int().min(0),
  })
  .strict();

const storedSchema = libraryInputSchema
  .omit({ expectedRevision: true })
  .extend({
    revision: z.number().int().min(1),
    updatedAtUtc: z.string(),
  });

export type Library = Omit<z.infer<typeof storedSchema>, "revision"> & {
  revision: number;
};

// What the tree looks like before anyone has changed it: one folder per origin country.
export function defaultLibrary(): Library {
  const folder = (name: string, parentId: string | null) => ({
    id: randomUUID(),
    name,
    parentId,
  });
  const sea = folder("Sea import", null);
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const countries = Object.keys(STANDARD_SEA_PORTS)
    .map((code) => names.of(code) ?? code)
    .sort()
    .map((name) => folder(name, sea.id));
  return {
    revision: 0,
    updatedAtUtc: new Date(0).toISOString(),
    folders: [
      sea,
      ...countries,
      folder("Express road", null),
      folder("Shipment files", null),
    ],
    files: [],
  };
}

function assertTree(folders: Library["folders"]): void {
  const byId = new Map(folders.map((item) => [item.id, item]));
  const siblings = new Set<string>();
  for (const item of folders) {
    const key = `${item.parentId ?? ""}/${item.name.toLowerCase()}`;
    if (siblings.has(key)) {
      throw new LibraryInvalidError(
        `A folder named "${item.name}" already exists here.`,
      );
    }
    siblings.add(key);
    if (item.parentId !== null && !byId.has(item.parentId)) {
      throw new LibraryInvalidError(
        "A folder points at a parent that does not exist.",
      );
    }
    let depth = 0;
    for (
      let at = item.parentId;
      at !== null;
      at = byId.get(at)?.parentId ?? null
    ) {
      depth += 1;
      if (at === item.id || depth > MAX_DEPTH) {
        throw new LibraryInvalidError(
          "Folders are nested too deeply or in a loop.",
        );
      }
    }
  }
}

export class LibraryService {
  private readonly documents: Documents;

  constructor(deps: { documents: Documents }) {
    this.documents = deps.documents;
  }

  async get(context: AccessContext): Promise<Library> {
    if (context.role === "carrier") {
      throw new LibraryAccessError("The library is for S&A staff.");
    }
    return (await this.readLatest(context)) ?? defaultLibrary();
  }

  async save(context: AccessContext, input: unknown): Promise<Library> {
    if (context.role !== "master") {
      throw new LibraryAccessError("Only an admin can organise the library.");
    }
    const parsed = libraryInputSchema.parse(input);
    assertTree(parsed.folders);
    const folderIds = new Set(parsed.folders.map((item) => item.id));
    if (
      parsed.files.some(
        (file) => file.folderId && !folderIds.has(file.folderId),
      )
    ) {
      throw new LibraryInvalidError(
        "A file points at a folder that does not exist.",
      );
    }
    const current = await this.readLatest(context);
    if ((current?.revision ?? 0) !== parsed.expectedRevision) {
      throw new StorageError("conflict", "Reload before saving again.");
    }
    const saved: Library = {
      revision: parsed.expectedRevision + 1,
      updatedAtUtc: new Date().toISOString(),
      folders: parsed.folders,
      files: parsed.files,
    };
    await this.documents.putJson(
      context,
      LIBRARY,
      `${INDEX_PREFIX}${saved.revision}.json`,
      saved,
    );
    return saved;
  }

  private async readLatest(context: AccessContext): Promise<Library | null> {
    const files = await this.documents.list(context, LIBRARY, INDEX_PREFIX);
    const latest = files
      .map((file) => ({
        file,
        revision: Number(INDEX_PATTERN.exec(file.name)?.[1] ?? 0),
      }))
      .filter((item) => item.revision > 0)
      .sort((a, b) => b.revision - a.revision)[0];
    if (!latest) return null;
    return storedSchema.parse(
      await this.documents.readJson(context, latest.file.id),
    );
  }
}
