// Lets a person pick a filled-in Import Sea template; the parsed rows go to the sheet to review.

import { useId } from "react";
import { ApiError } from "../../../api/client";
import { parseSeaTemplateFile, type SeaTemplateView } from "./seaApi";

export function SeaTemplateUpload({
  label,
  buttonLabel,
  onParsed,
  onError,
}: {
  label: string;
  buttonLabel: string;
  onParsed: (parsed: SeaTemplateView) => void;
  onError: (message: string) => void;
}) {
  async function pick(file: File | undefined) {
    if (!file) return;
    try {
      onParsed(await parseSeaTemplateFile(file));
    } catch (error) {
      onError(error instanceof ApiError ? error.message : String(error));
    }
  }
  const inputId = useId();
  // The browser's own "Choose file" button cannot be translated, so a styled label stands in for it.
  return (
    <div className="field">
      <span>{label}</span>
      <input
        id={inputId}
        className="file-input"
        type="file"
        accept=".xlsx"
        aria-label={label}
        onChange={(event) => {
          void pick(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <label
        className="button button-secondary file-input-label"
        htmlFor={inputId}
      >
        {buttonLabel}
      </label>
    </div>
  );
}
