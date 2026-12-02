// Lets a person pick a filled-in Import Sea template; the parsed rows go to the sheet to review.

import { ApiError } from "../../../api/client";
import { parseSeaTemplateFile, type SeaTemplateView } from "./seaApi";

export function SeaTemplateUpload({
  label,
  onParsed,
  onError,
}: {
  label: string;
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
  return (
    <label className="field">
      {label}
      <input
        type="file"
        accept=".xlsx"
        aria-label={label}
        onChange={(event) => {
          void pick(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </label>
  );
}
