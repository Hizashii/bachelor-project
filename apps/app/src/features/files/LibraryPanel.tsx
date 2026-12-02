// The document library: an admin organises folders however they like and files into them.

import { useState } from "react";
import type { UserRole } from "../../auth/auth";
import type { Locale } from "../../i18n";
import { LibraryTree } from "./LibraryTree";
import type { LibraryFolder } from "./libraryApi";
import { type LibraryText, libraryCopy } from "./libraryCopy";
import { useLibrary } from "./useLibrary";

const formatSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

function pathOf(folders: LibraryFolder[], id: string): string {
  const parts: string[] = [];
  for (
    let at: LibraryFolder | undefined = folders.find((f) => f.id === id);
    at;
    at = folders.find((f) => f.id === at?.parentId)
  ) {
    parts.unshift(at.name);
  }
  return parts.join(" / ");
}

export function LibraryPanel({
  locale,
  role,
}: {
  locale: Locale;
  role: UserRole;
}) {
  const t = libraryCopy(locale);
  const state = useLibrary(t);
  const [name, setName] = useState("");
  const isMaster = role === "master";
  const { library, selected } = state;
  if (!library) return <p role="status">{state.message}</p>;
  const current = library.folders.find((folder) => folder.id === selected);
  const here = state.files.filter(
    (file) => state.folderOf(file.id) === selected,
  );
  const options = library.folders
    .map((folder) => ({
      id: folder.id,
      label: pathOf(library.folders, folder.id),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return (
    <section className="library-layout white-card" aria-label={t.title}>
      <div>
        <h2>{t.folders}</h2>
        <LibraryTree
          folders={library.folders}
          selected={selected}
          unsortedLabel={t.unsorted}
          onSelect={state.setSelected}
        />
      </div>
      <div className="library-main">
        <h2>{current ? pathOf(library.folders, current.id) : t.unsorted}</h2>
        {isMaster ? (
          <FolderTools
            t={t}
            state={state}
            name={name}
            setName={setName}
            current={current}
          />
        ) : (
          <p className="price-method-hint">{t.readOnly}</p>
        )}
        <label className="field">
          {t.upload}
          <input
            type="file"
            aria-label={t.upload}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void state.upload(file);
            }}
          />
        </label>
        <FileTable
          t={t}
          files={here}
          options={options}
          state={state}
          isMaster={isMaster}
        />
        {state.message ? <p role="status">{state.message}</p> : null}
      </div>
    </section>
  );
}

function FolderTools({
  t,
  state,
  name,
  setName,
  current,
}: {
  t: LibraryText;
  state: ReturnType<typeof useLibrary>;
  name: string;
  setName: (value: string) => void;
  current: LibraryFolder | undefined;
}) {
  const library = state.library;
  if (!library) return null;
  const folders = library.folders;
  const clean = name.trim();
  const add = async () => {
    const created = {
      id: crypto.randomUUID(),
      name: clean,
      parentId: state.selected,
    };
    if (
      await state.change({
        folders: [...folders, created],
        files: library.files,
      })
    ) {
      setName("");
      state.setSelected(created.id);
    }
  };
  const rename = () =>
    state.change({
      folders: folders.map((f) =>
        f.id === current?.id ? { ...f, name: clean } : f,
      ),
      files: library.files,
    });
  const remove = async () => {
    const used =
      folders.some((f) => f.parentId === current?.id) ||
      library.files.some((item) => item.folderId === current?.id);
    if (used) return state.setMessage(t.folderNotEmpty);
    const parent = current?.parentId ?? null;
    if (
      await state.change({
        folders: folders.filter((f) => f.id !== current?.id),
        files: library.files,
      })
    )
      state.setSelected(parent);
  };
  return (
    <div className="library-tools">
      <input
        aria-label={t.folderName}
        placeholder={t.folderName}
        maxLength={100}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <button
        className="button button-secondary"
        type="button"
        disabled={!clean}
        onClick={() => void add()}
      >
        {t.addFolder}
      </button>
      {current ? (
        <>
          <button
            className="button button-secondary"
            type="button"
            disabled={!clean}
            onClick={() => void rename()}
          >
            {t.rename}
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => void remove()}
          >
            {t.deleteFolder}
          </button>
        </>
      ) : null}
    </div>
  );
}

function FileTable({
  t,
  files,
  options,
  state,
  isMaster,
}: {
  t: LibraryText;
  files: ReturnType<typeof useLibrary>["files"];
  options: { id: string; label: string }[];
  state: ReturnType<typeof useLibrary>;
  isMaster: boolean;
}) {
  if (files.length === 0) return <p>{t.noFiles}</p>;
  return (
    <table className="tender-table">
      <thead>
        <tr>
          <th scope="col">{t.name}</th>
          <th scope="col">{t.size}</th>
          <th scope="col">{t.added}</th>
          <th scope="col" />
        </tr>
      </thead>
      <tbody>
        {files.map((file) => (
          <tr key={file.id}>
            <td>{file.name}</td>
            <td>{formatSize(file.size)}</td>
            <td>{file.uploadedAt.slice(0, 10)}</td>
            <td className="library-file-actions">
              <a href={`/api/files/${encodeURIComponent(file.id)}/download`}>
                {t.download}
              </a>
              {isMaster ? (
                <>
                  <select
                    aria-label={`${t.move} ${file.name}`}
                    value={state.folderOf(file.id) ?? ""}
                    onChange={(event) =>
                      void state.place(file.id, event.target.value || null)
                    }
                  >
                    <option value="">{t.unsorted}</option>
                    {options.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <button
                    className="text-link"
                    type="button"
                    onClick={() =>
                      window.confirm(t.confirmRemove) &&
                      void state.removeFile(file.id)
                    }
                  >
                    {t.remove}
                  </button>
                </>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
