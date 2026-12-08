// Loads and saves one carrier's tender price draft.
// Sheet rendering lives in TenderTemplateEditorView.tsx.

import {
  parseDecimalInput,
  verifiedTemplateView,
  type WorkbookCellKind,
} from "@freight-desk/shared";
import { useCallback, useEffect, useState } from "react";
import { ApiError, apiFetch } from "../../api/client";
import { useAuth } from "../../auth/auth";
import type { Locale } from "../../i18n";
import { getCopy } from "../../i18n";
import { TenderTemplateEditorView } from "./TenderTemplateEditorView";
import {
  isDecimalKind,
  kindForCell,
  removeCellError,
} from "./tenderTemplateValidation";
import { tenderWorkspaceErrorMessage } from "./tenderWorkspaceApi";
import type {
  ConfiguredTemplate,
  DraftResponse,
  Notice,
} from "./tenderWorkspaceTypes";
import type { BasisCountry } from "./WorkbookTable";

type Props = {
  item: ConfiguredTemplate;
  locale: Locale;
  tenderId: string;
};

export function TenderTemplateEditor({ item, locale, tenderId }: Props) {
  const copy = getCopy(locale);
  const view = verifiedTemplateView(item.template.kind);
  const [sheetName, setSheetName] = useState(view.sheets[0]?.name ?? "");
  const [values, setValues] = useState<Record<string, string | null>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [basis, setBasis] = useState<BasisCountry[]>([]);
  const role = useAuth().user?.role;

  useEffect(() => {
    if (item.template.kind !== "express-price") return;
    void apiFetch<{ basis: { countries: BasisCountry[] } | null }>(
      `/api/tenders/${encodeURIComponent(tenderId)}/bid-basis`,
    )
      .then((result) => setBasis(result.basis?.countries ?? []))
      .catch(() => setBasis([]));
  }, [item.template.kind, tenderId]);

  const loadDraft = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    try {
      const result = await apiFetch<DraftResponse>(
        `/api/tenders/${encodeURIComponent(tenderId)}/bid-draft?templateId=${encodeURIComponent(item.template.kind)}`,
      );
      setValues(result.values ?? {});
      setRevision(result.revision);
      setErrors({});
      setDirty(false);
    } catch (error) {
      setNotice({
        kind: "error",
        text: tenderWorkspaceErrorMessage(error, copy),
      });
    } finally {
      setLoading(false);
    }
  }, [copy, item.template.kind, tenderId]);

  useEffect(() => {
    setSheetName(view.sheets[0]?.name ?? "");
    void loadDraft();
  }, [loadDraft, view.sheets]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const sheet =
    view.sheets.find((candidate) => candidate.name === sheetName) ??
    view.sheets[0];

  function changeValue(cellId: string, value: string) {
    setValues((current) => ({ ...current, [cellId]: value }));
    setErrors((current) => removeCellError(current, cellId));
    setDirty(true);
    setNotice({ kind: "unsaved", text: copy.tenderUnsaved });
  }

  function blurValue(cellId: string, kind: WorkbookCellKind) {
    if (!isDecimalKind(kind)) return;
    const value = values[cellId] ?? "";
    if (value.trim() === "") return;
    if (
      !parseDecimalInput(value, "da").ok &&
      !parseDecimalInput(value, "en").ok
    ) {
      setErrors((current) => ({
        ...current,
        [cellId]: copy.tenderInvalidDecimal,
      }));
      return;
    }
    setErrors((current) => removeCellError(current, cellId));
  }

  function validateAll(): boolean {
    const nextErrors: Record<string, string> = {};
    for (const [cellId, value] of Object.entries(values)) {
      if (!value || value.trim() === "") continue;
      const kind = kindForCell(view.sheets, cellId);
      if (!kind || !isDecimalKind(kind)) continue;
      if (
        !parseDecimalInput(value, "da").ok &&
        !parseDecimalInput(value, "en").ok
      ) {
        nextErrors[cellId] = copy.tenderInvalidDecimal;
      }
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function save() {
    if (!validateAll()) {
      setNotice({ kind: "error", text: copy.tenderFixErrors });
      return;
    }
    setNotice(null);
    try {
      const result = await apiFetch<DraftResponse>(
        `/api/tenders/${encodeURIComponent(tenderId)}/bid-draft`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            templateId: item.template.kind,
            templateVersion: item.template.version,
            sourceSha256: item.template.source.sha256,
            expectedRevision: revision,
            values,
          }),
        },
      );
      setRevision(result.revision);
      setDirty(false);
      setNotice({ kind: "saved", text: copy.tenderSaved });
    } catch (error) {
      setNotice(
        error instanceof ApiError && error.status === 409
          ? { kind: "conflict", text: copy.tenderConflict }
          : { kind: "error", text: tenderWorkspaceErrorMessage(error, copy) },
      );
    }
  }

  if (loading || !sheet) {
    return <p className="text-freight-muted">{copy.tenderDraftLoading}</p>;
  }
  return (
    <TenderTemplateEditorView
      item={item}
      locale={locale}
      tenderId={tenderId}
      sheet={sheet}
      sheets={view.sheets}
      values={values}
      errors={errors}
      basis={basis}
      revision={revision}
      dirty={dirty}
      role={role}
      notice={notice}
      onSheetChange={setSheetName}
      onChangeValue={changeValue}
      onBlurValue={blurValue}
      onReload={() => void loadDraft()}
      onSave={() => void save()}
      onSubmitResult={(kind, text) => setNotice({ kind, text })}
    />
  );
}
