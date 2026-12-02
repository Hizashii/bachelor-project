// The folder tree on the left of the library; picking a folder shows its files.

import type { LibraryFolder } from "./libraryApi";

type Props = {
  folders: LibraryFolder[];
  selected: string | null;
  unsortedLabel: string;
  onSelect: (id: string | null) => void;
};

export function LibraryTree({
  folders,
  selected,
  unsortedLabel,
  onSelect,
}: Props) {
  const children = (parentId: string | null) =>
    folders
      .filter((folder) => folder.parentId === parentId)
      .sort((a, b) => a.name.localeCompare(b.name));
  const branch = (parentId: string | null) => (
    <ul className="library-tree-list">
      {children(parentId).map((folder) => (
        <li key={folder.id}>
          <button
            type="button"
            className={
              selected === folder.id
                ? "library-folder library-folder-active"
                : "library-folder"
            }
            aria-current={selected === folder.id}
            onClick={() => onSelect(folder.id)}
          >
            {folder.name}
          </button>
          {children(folder.id).length ? branch(folder.id) : null}
        </li>
      ))}
    </ul>
  );
  return (
    <nav className="library-tree" aria-label="Folders">
      <button
        type="button"
        className={
          selected === null
            ? "library-folder library-folder-active"
            : "library-folder"
        }
        aria-current={selected === null}
        onClick={() => onSelect(null)}
      >
        {unsortedLabel}
      </button>
      {branch(null)}
    </nav>
  );
}
