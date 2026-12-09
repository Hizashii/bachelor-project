// Displays editable template sheets and their save controls.
// Draft loading, validation and saving live in TenderTemplateEditor.tsx.

import type { WorkbookCellKind, WorkbookSheet } from "@freight-desk/shared";
import type { UserRole } from "../../auth/auth";
import { ScrollFrame } from "../../components/ScrollFrame";
import type { Copy, Locale } from "../../i18n";
import { getCopy } from "../../i18n";
import { SubmitBidButton } from "./SubmitBidButton";
import { submitHint } from "./submitHint";
import type { ConfiguredTemplate, Notice } from "./tenderWorkspaceTypes";
import type { BasisCountry } from "./WorkbookTable";
import { WorkbookTable } from "./WorkbookTable";

type Props = {
  item: ConfiguredTemplate;
  locale: Locale;
  tenderId: string;
  sheet: WorkbookSheet;
  sheets: WorkbookSheet[];
  values: Record<string, string | null>;
  errors: Record<string, string>;
  basis: BasisCountry[];
  revision: number;
  dirty: boolean;
  role: UserRole | undefined;
  notice: Notice;
  onSheetChange: (sheetName: string) => void;
  onChangeValue: (cellId: string, value: string) => void;
  onBlurValue: (cellId: string, kind: WorkbookCellKind) => void;
  onReload: () => void;
  onSave: () => void;
  onSubmitResult: (kind: "saved" | "error", text: string) => void;
};

export function TenderTemplateEditorView({
  item,
  locale,
  tenderId,
  sheet,
  sheets,
  values,
  errors,
  basis,
  revision,
  dirty,
  role,
  notice,
  onSheetChange,
  onChangeValue,
  onBlurValue,
  onReload,
  onSave,
  onSubmitResult,
}: Props) {
  const copy = getCopy(locale);
  return (
    <section
      className="min-w-0 overflow-hidden rounded-md border border-freight-border bg-white"
      aria-label={item.template.title}
    >
      <header className="flex items-start justify-between gap-5 p-5 max-sm:flex-col">
        <div>
          <p className="field-label">v{item.template.version}</p>
          <h2 className="mb-0">{item.template.title}</h2>
        </div>
        <span className="max-w-[17rem] text-right text-sm text-freight-muted max-sm:max-w-none max-sm:text-left">
          {copy.tenderDraftPrivate}
        </span>
      </header>
      <SheetTabs
        sheets={sheets}
        selected={sheet.name}
        onChange={onSheetChange}
        copy={copy}
      />
      {item.template.kind === "express-price" ? (
        <VendorInput
          sheet={sheet}
          value={values[VENDOR_CELL] ?? ""}
          error={errors[VENDOR_CELL]}
          onChange={(value) => onChangeValue(VENDOR_CELL, value)}
          copy={copy}
        />
      ) : null}
      <WorkbookTable
        templateId={item.template.kind}
        sheet={sheet}
        values={values}
        errors={errors}
        basis={basis}
        onChange={onChangeValue}
        onBlur={onBlurValue}
      />
      <EditorFooter
        copy={copy}
        dirty={dirty}
        errors={errors}
        item={item}
        notice={notice}
        revision={revision}
        role={role}
        tenderId={tenderId}
        onReload={onReload}
        onSave={onSave}
        onSubmitResult={onSubmitResult}
      />
    </section>
  );
}

const VENDOR_CELL = "express-price|Total cost|C7";

function SheetTabs({
  sheets,
  selected,
  onChange,
  copy,
}: {
  sheets: WorkbookSheet[];
  selected: string;
  onChange: (name: string) => void;
  copy: Copy;
}) {
  return (
    <ScrollFrame>
      <div
        className="mb-4 flex gap-2 overflow-x-auto pb-1"
        role="tablist"
        aria-label={copy.templateSheets}
      >
        {sheets.map((sheet) => (
          <button
            aria-selected={sheet.name === selected}
            className={
              sheet.name === selected
                ? "grid shrink-0 gap-1 border border-freight-night bg-freight-night px-4 py-3 text-left text-white"
                : "grid shrink-0 gap-1 border border-freight-border bg-white px-4 py-3 text-left text-freight-muted"
            }
            key={sheet.name}
            role="tab"
            type="button"
            onClick={() => onChange(sheet.name)}
          >
            <span>{sheet.name}</span>
            <small
              className={`text-xs ${sheet.name === selected ? "text-slate-200" : "text-freight-muted"}`}
            >
              {sheet.role}
            </small>
          </button>
        ))}
      </div>
    </ScrollFrame>
  );
}

function EditorFooter({
  copy,
  dirty,
  errors,
  item,
  notice,
  revision,
  role,
  tenderId,
  onReload,
  onSave,
  onSubmitResult,
}: {
  copy: Copy;
  dirty: boolean;
  errors: Record<string, string>;
  item: ConfiguredTemplate;
  notice: Notice;
  revision: number;
  role: UserRole | undefined;
  tenderId: string;
  onReload: () => void;
  onSave: () => void;
  onSubmitResult: (kind: "saved" | "error", text: string) => void;
}) {
  const canSubmit =
    role === "carrier" && item.template.kind === "express-price";
  const hint = submitHint(canSubmit, dirty, revision);
  return (
    <footer className="flex items-center justify-between gap-5 border-t border-freight-border px-6 py-4 max-sm:flex-col max-sm:items-stretch">
      <div className="grid gap-1" aria-live="polite">
        {notice ? (
          <span
            className={`text-sm font-bold ${notice.kind === "saved" ? "text-emerald-700" : notice.kind === "unsaved" ? "text-amber-800" : "text-red-700"}`}
            role={notice.kind === "error" ? "alert" : undefined}
          >
            {notice.text}
          </span>
        ) : null}
        {hint ? (
          <span className="text-sm text-freight-muted">
            {hint === "saveFirst"
              ? copy.tenderSubmitSaveFirst
              : copy.tenderSubmitNoDraft}
          </span>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-3 max-sm:justify-end">
        {notice?.kind === "conflict" ? (
          <button
            className="button button-secondary"
            type="button"
            onClick={onReload}
          >
            {copy.tenderReloadLatest}
          </button>
        ) : null}
        <button
          className="button button-primary"
          disabled={!dirty || Object.keys(errors).length > 0}
          type="button"
          onClick={onSave}
        >
          {copy.saveChanges}
        </button>
        {canSubmit ? (
          <SubmitBidButton
            copy={copy}
            tenderId={tenderId}
            disabled={dirty || revision === 0}
            onResult={onSubmitResult}
          />
        ) : null}
      </div>
    </footer>
  );
}

function VendorInput({
  sheet,
  value,
  error,
  onChange,
  copy,
}: {
  sheet: WorkbookSheet;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  copy: Copy;
}) {
  return (
    <div className="flex items-center gap-3 border-b border-freight-border bg-freight-sand px-6 py-3 max-sm:flex-col max-sm:items-start">
      <label
        className="text-sm font-bold text-freight-muted"
        htmlFor={`vendor-${sheet.name}`}
      >
        {copy.tenderVendorName}
      </label>
      <input
        aria-invalid={error ? true : undefined}
        id={`vendor-${sheet.name}`}
        className="min-w-60 rounded border border-freight-border bg-white px-3 py-2 text-freight-ink focus:outline-2 focus:outline-offset-1 focus:outline-freight-teal max-sm:w-full max-sm:min-w-0"
        value={value}
        onChange={(event: { currentTarget: HTMLInputElement }) =>
          onChange(event.currentTarget.value)
        }
      />
      {error ? (
        <span className="workbook-cell-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
