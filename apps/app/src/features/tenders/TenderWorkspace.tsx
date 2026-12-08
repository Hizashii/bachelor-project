// Loads tender template settings and selects the carrier's working sheet.
// Draft editing and validation live in TenderTemplateEditor.tsx.

import { useCallback, useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router";
import { apiFetch } from "../../api/client";
import type { Locale } from "../../i18n";
import { getCopy } from "../../i18n";
import { TenderTemplateEditor } from "./TenderTemplateEditor";
import { tenderWorkspaceErrorMessage } from "./tenderWorkspaceApi";
import type { TemplateKind, TemplateResponse } from "./tenderWorkspaceTypes";

export function TenderWorkspace({ locale }: { locale: Locale }) {
  const copy = getCopy(locale);
  const id = useLocation().pathname.match(/^\/tenders\/([^/]+)/)?.[1];
  const [response, setResponse] = useState<TemplateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeKind, setActiveKind] = useState<TemplateKind | null>(null);

  const loadTemplates = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await apiFetch<TemplateResponse>(
        `/api/tenders/${encodeURIComponent(id)}/templates`,
      );
      setResponse(result);
      setActiveKind((current) => chooseTemplateKind(current, result));
    } catch (error) {
      setLoadError(tenderWorkspaceErrorMessage(error, copy));
      setResponse(null);
    } finally {
      setLoading(false);
    }
  }, [copy, id]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  if (loading) {
    return (
      <p className="screen text-freight-muted">{copy.tenderWorkspaceLoading}</p>
    );
  }
  if (loadError) {
    return (
      <WorkspaceLoadError
        message={loadError}
        onRetry={loadTemplates}
        copy={copy}
      />
    );
  }
  if (!response?.configured || response.items.length === 0) {
    return (
      <div className="screen mx-auto max-w-[90rem]">
        <WorkspaceHeader tenderId={id ?? ""} locale={locale} />
        <NotConfigured response={response} copy={copy} />
      </div>
    );
  }

  const selected =
    response.items.find((item) => item.template.kind === activeKind) ??
    response.items[0];
  return (
    <div className="screen mx-auto max-w-[90rem]">
      <WorkspaceHeader tenderId={id ?? ""} locale={locale} />
      <TemplateTabs
        items={response.items}
        selected={selected.template.kind}
        label={copy.tenderTemplateTab}
        onChange={setActiveKind}
      />
      <TenderTemplateEditor
        item={selected}
        locale={locale}
        tenderId={id ?? ""}
      />
    </div>
  );
}

function chooseTemplateKind(
  current: TemplateKind | null,
  response: TemplateResponse,
): TemplateKind | null {
  if (
    current &&
    response.items.some((item) => item.template.kind === current)
  ) {
    return current;
  }
  return response.items[0]?.template.kind ?? null;
}

function WorkspaceLoadError({
  message,
  onRetry,
  copy,
}: {
  message: string;
  onRetry: () => void;
  copy: ReturnType<typeof getCopy>;
}) {
  return (
    <div className="screen text-freight-muted">
      <div className="file-message error" role="alert">
        {message}
      </div>
      <button
        className="button button-secondary"
        type="button"
        onClick={() => void onRetry()}
      >
        {copy.refresh}
      </button>
    </div>
  );
}

function NotConfigured({
  response,
  copy,
}: {
  response: TemplateResponse | null;
  copy: ReturnType<typeof getCopy>;
}) {
  return (
    <section
      className="template-empty-card white-card"
      aria-labelledby="template-not-configured-title"
    >
      <p className="eyebrow">{copy.tenderTemplateTab}</p>
      <h2 id="template-not-configured-title">{copy.templateNotConfigured}</h2>
      <p>{copy.templateNotConfiguredDetail}</p>
      <p className="rounded-lg bg-freight-sand px-4 py-3 text-freight-ink">
        <strong>{copy.nextStep}:</strong>{" "}
        {response?.nextStep ?? copy.templateNotConfiguredNextStep}
      </p>
    </section>
  );
}

function TemplateTabs({
  items,
  selected,
  label,
  onChange,
}: {
  items: TemplateResponse["items"];
  selected: TemplateKind;
  label: string;
  onChange: (kind: TemplateKind) => void;
}) {
  return (
    <div
      className="mb-4 flex gap-2 overflow-x-auto pb-1"
      role="tablist"
      aria-label={label}
    >
      {items.map((item) => (
        <button
          aria-selected={item.template.kind === selected}
          className={`shrink-0 border px-4 py-3 text-left ${
            item.template.kind === selected
              ? "border-freight-night bg-freight-night text-white"
              : "border-freight-border bg-white text-freight-muted"
          }`}
          key={`${item.template.id}@${item.template.version}`}
          role="tab"
          type="button"
          onClick={() => onChange(item.template.kind)}
        >
          {item.template.title}
        </button>
      ))}
    </div>
  );
}

function WorkspaceHeader({
  tenderId,
  locale,
}: {
  tenderId: string;
  locale: Locale;
}) {
  const copy = getCopy(locale);
  return (
    <header className="mb-6 flex flex-col items-start justify-between gap-5 sm:flex-row">
      <div>
        <p className="eyebrow">{copy.tenderWorkspaceEyebrow}</p>
        <h1 className="mb-2">{copy.tenderWorkspaceTitle}</h1>
        <p className="lede">
          {copy.tenderWorkspaceTender}: {tenderId}
        </p>
      </div>
      <NavLink className="button button-secondary" to="/files">
        {copy.documentsTab}
      </NavLink>
    </header>
  );
}
