import { useState } from "react";
import { useNavigate } from "react-router";
import { ApiError } from "../../api/client";
import { Field } from "../../components/OperationalUI";
import type { Copy } from "../../i18n";
import {
  createTenderFromFile,
  type FileTenderKind,
  titleFromFileName,
} from "./tenderFromFile";

// A styled button stands in for the browser's own file button, which cannot be translated.
export function ExcelFileButton({
  copy,
  file,
  onFile,
}: {
  copy: Copy;
  file: File | null;
  onFile: (file: File | null) => void;
}) {
  return (
    <div className="excel-file">
      <input
        accept=".xlsx"
        aria-label={copy.chooseExcelFile}
        className="file-input"
        id="excel-file"
        type="file"
        onChange={(event) => onFile(event.target.files?.[0] ?? null)}
      />
      <label
        className="button button-secondary file-input-label"
        htmlFor="excel-file"
      >
        {copy.chooseExcelFile}
      </label>
      <span className="excel-file-name">
        {file ? file.name : copy.noFileChosen}
      </span>
    </div>
  );
}

// Upload one Excel file and a tender is created from it; the title comes from the file name.
export function FileTenderForm({
  copy,
  kind,
}: {
  copy: Copy;
  kind: FileTenderKind;
}) {
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function pick(chosen: File | null) {
    setFile(chosen);
    if (chosen && !name) setName(titleFromFileName(chosen.name));
  }

  async function create() {
    if (!file || !name.trim()) return;
    setBusy(true);
    setError("");
    try {
      navigate(
        `/tenders/${await createTenderFromFile(kind, name.trim(), file)}`,
      );
    } catch (failure) {
      setError(
        failure instanceof ApiError || failure instanceof Error
          ? failure.message
          : copy.requestFailed,
      );
      setBusy(false);
    }
  }

  return (
    <section className="white-card upload-step upload-form">
      <ExcelFileButton copy={copy} file={file} onFile={pick} />
      <Field label={copy.tenderTitleField} htmlFor="tender-title">
        <input
          id="tender-title"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      {error ? (
        <p className="upload-error" role="alert">
          {error}
        </p>
      ) : null}
      <div>
        <button
          className="button button-primary"
          disabled={busy || !file || !name.trim()}
          title={copy.createFromExcelHint}
          type="button"
          onClick={() => void create()}
        >
          {busy ? copy.working : copy.createFromExcel}
        </button>
      </div>
    </section>
  );
}
