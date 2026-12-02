// The library's state and actions: load the tree and files, organise them, upload and delete.

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../../api/client";
import {
  deleteLibraryFile,
  type Library,
  type LibraryFile,
  loadLibrary,
  loadLibraryFiles,
  saveLibrary,
  uploadToLibrary,
} from "./libraryApi";
import type { LibraryText } from "./libraryCopy";

export function useLibrary(t: LibraryText) {
  const [library, setLibrary] = useState<Library | null>(null);
  const [files, setFiles] = useState<LibraryFile[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const [tree, stored] = await Promise.all([
        loadLibrary(),
        loadLibraryFiles(),
      ]);
      setLibrary(tree);
      setFiles(stored);
    } catch {
      setMessage(t.failed);
    }
  }, [t.failed]);
  useEffect(() => void load(), [load]);

  // Every change saves the whole tree; a stale save reloads it so nothing is overwritten.
  async function change(next: Pick<Library, "folders" | "files">) {
    if (!library) return false;
    try {
      setLibrary(await saveLibrary(next, library.revision));
      setMessage(t.saved);
      return true;
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : t.failed);
      if (error instanceof ApiError && error.status === 409) await load();
      return false;
    }
  }

  const folderOf = (fileId: string) =>
    library?.files.find((item) => item.fileId === fileId)?.folderId ?? null;

  const place = (fileId: string, folderId: string | null) =>
    change({
      folders: library?.folders ?? [],
      files: [
        ...(library?.files ?? []).filter((item) => item.fileId !== fileId),
        { fileId, folderId },
      ],
    });

  async function upload(file: File) {
    try {
      const stored = await uploadToLibrary(file);
      setFiles((current) => [stored, ...current]);
      await place(stored.id, selected);
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : t.failed);
    }
  }

  async function removeFile(fileId: string) {
    try {
      await deleteLibraryFile(fileId);
      setFiles((current) => current.filter((item) => item.id !== fileId));
      await change({
        folders: library?.folders ?? [],
        files: (library?.files ?? []).filter((item) => item.fileId !== fileId),
      });
    } catch {
      setMessage(t.failed);
    }
  }

  return {
    library,
    files,
    selected,
    setSelected,
    message,
    setMessage,
    folderOf,
    place,
    change,
    upload,
    removeFile,
  };
}
