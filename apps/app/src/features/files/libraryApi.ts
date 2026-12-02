// Calls for the document library: the folder tree, the stored files and uploading into storage.

import { apiFetch, csrfHeader } from "../../api/client";

export type LibraryFolder = {
  id: string;
  name: string;
  parentId: string | null;
};
export type LibraryPlacement = { fileId: string; folderId: string | null };
export type Library = {
  revision: number;
  folders: LibraryFolder[];
  files: LibraryPlacement[];
};
export type LibraryFile = {
  id: string;
  name: string;
  size: number;
  uploadedAt: string;
};

const INDEX_FILE = /^library-index-r\d+\.json$/;
const PAGE_SIZE = 100;

export const loadLibrary = () => apiFetch<Library>("/api/library");

export const saveLibrary = (
  next: Pick<Library, "folders" | "files">,
  expectedRevision: number,
) =>
  apiFetch<Library>("/api/library", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...next, expectedRevision }),
  });

// Every stored file of the library area; the folder index itself is not a document.
export async function loadLibraryFiles(): Promise<LibraryFile[]> {
  const files: LibraryFile[] = [];
  let cursor = "";
  do {
    const page = await apiFetch<{
      items: LibraryFile[];
      nextCursor: string | null;
    }>(`/api/files?folder=library&pageSize=${PAGE_SIZE}${cursor}`);
    files.push(...page.items.filter((file) => !INDEX_FILE.test(file.name)));
    cursor = page.nextCursor
      ? `&cursor=${encodeURIComponent(page.nextCursor)}`
      : "";
  } while (cursor);
  return files;
}

export async function deleteLibraryFile(fileId: string): Promise<void> {
  const response = await fetch(`/api/files/${encodeURIComponent(fileId)}`, {
    method: "DELETE",
    credentials: "same-origin",
    headers: await csrfHeader(),
  });
  if (!response.ok) throw new Error("The file could not be deleted.");
}

export async function uploadToLibrary(file: File): Promise<LibraryFile> {
  const started = await apiFetch<{ uploadId: string; chunkSize: number }>(
    "/api/uploads/initiate",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fileName: file.name,
        size: file.size,
        contentType: file.type || "application/octet-stream",
        destination: { kind: "library" },
      }),
    },
  );
  let stored: LibraryFile | null = null;
  for (let start = 0; start < file.size; start += started.chunkSize) {
    const end = Math.min(start + started.chunkSize, file.size);
    const result = await apiFetch<{ file?: LibraryFile }>(
      `/api/uploads/${encodeURIComponent(started.uploadId)}`,
      {
        method: "PUT",
        headers: {
          "Content-Range": `bytes ${start}-${end - 1}/${file.size}`,
          "Content-Type": "application/octet-stream",
        },
        body: file.slice(start, end),
      },
    );
    stored = result.file ?? stored;
  }
  if (!stored) throw new Error("The upload did not finish.");
  return stored;
}
