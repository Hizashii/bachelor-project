import { useState } from "react";
import type { Copy } from "../../i18n";

type PreviewCopy = Pick<
  Copy,
  | "publicPreviewLabel"
  | "publicPreviewTitle"
  | "publicPreviewBadge"
  | "publicPreviewTabBasis"
  | "publicPreviewTabOffers"
  | "publicPreviewTabCompare"
  | "publicPreviewNote"
  | "publicPreviewIllustrativeLabel"
  | "publicPreviewEmptyNote"
  | "publicPreviewSignInHint"
>;

type Tab = "compare" | "basis" | "offers";

export function IllustrativeOfferPreview({ copy }: { copy: PreviewCopy }) {
  const [tab, setTab] = useState<Tab>("compare");
  return (
    <section
      className="overflow-hidden rounded-2xl border border-white/10 bg-freight-paper text-freight-ink shadow-freight-preview lg:mt-12"
      aria-labelledby="public-preview-title"
    >
      <PreviewHeader copy={copy} />
      <PreviewTabs copy={copy} tab={tab} onTab={setTab} />
      <div className="motion-safe:animate-freight-panel" key={tab}>
        {tab === "compare" ? <PreviewGrid /> : null}
        {tab === "basis" ? <PreviewEmptyPanel copy={copy} /> : null}
        {tab === "offers" ? <PreviewOffers copy={copy} /> : null}
      </div>
      <PreviewNote copy={copy} />
    </section>
  );
}

function PreviewHeader({ copy }: { copy: PreviewCopy }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-freight-ink/10 px-6 py-6 sm:px-7">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-freight-muted">
          {copy.publicPreviewLabel}
        </p>
        <h2
          className="mt-2 font-display text-2xl tracking-tight sm:text-3xl"
          id="public-preview-title"
        >
          {copy.publicPreviewTitle}
        </h2>
      </div>
      <span className="shrink-0 rounded-full bg-freight-sand px-3 py-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-freight-gold-dark">
        {copy.publicPreviewBadge}
      </span>
    </div>
  );
}

function PreviewTabs({
  copy,
  tab,
  onTab,
}: {
  copy: PreviewCopy;
  tab: Tab;
  onTab: (tab: Tab) => void;
}) {
  const tabs: [Tab, string][] = [
    ["compare", copy.publicPreviewTabCompare],
    ["basis", copy.publicPreviewTabBasis],
    ["offers", copy.publicPreviewTabOffers],
  ];
  return (
    <div
      className="flex gap-7 border-b border-freight-ink/10 px-6 pt-4 text-sm sm:px-7"
      role="tablist"
    >
      {tabs.map(([id, label]) => (
        <button
          aria-selected={tab === id}
          className={`border-b-2 pb-4 transition-colors ${tab === id ? "border-freight-gold font-semibold text-freight-ink" : "border-transparent text-freight-muted hover:text-freight-ink"}`}
          key={id}
          role="tab"
          type="button"
          onClick={() => onTab(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function PreviewEmptyPanel({ copy }: { copy: PreviewCopy }) {
  return (
    <div className="grid min-h-48 place-items-center px-6 py-8 text-center sm:px-7">
      <div>
        <p className="font-display text-xl">{copy.publicPreviewEmptyNote}</p>
        <p className="mt-2 text-sm text-freight-muted">
          {copy.publicPreviewSignInHint}
        </p>
      </div>
    </div>
  );
}

function PreviewOffers({ copy }: { copy: PreviewCopy }) {
  return <PreviewEmptyPanel copy={copy} />;
}

function PreviewGrid() {
  return (
    <div className="px-6 py-5 sm:px-7">
      <div className="grid grid-cols-[1.1fr_1.35fr_0.75fr_0.75fr] gap-2 border-b border-freight-ink/10 pb-3 text-[0.58rem] font-bold uppercase tracking-[0.1em] text-freight-muted sm:gap-3 sm:text-[0.62rem] sm:tracking-[0.12em]">
        <span className="h-2.5 w-4/5 rounded-full bg-freight-ink/10" />
        <span className="h-2.5 w-4/5 rounded-full bg-freight-ink/10" />
        <span className="h-2.5 w-4/5 rounded-full bg-freight-ink/10" />
        <span className="h-2.5 w-4/5 rounded-full bg-freight-ink/10" />
      </div>
      <div className="divide-y divide-freight-ink/10">
        {[1, 2, 3, 4].map((row) => (
          <PreviewRow key={row} highlighted={row === 2} />
        ))}
      </div>
    </div>
  );
}

function PreviewRow({ highlighted }: { highlighted: boolean }) {
  return (
    <div
      className={`grid grid-cols-[1.1fr_1.35fr_0.75fr_0.75fr] items-center gap-2 py-4 sm:gap-3 ${highlighted ? "bg-freight-sand/80" : ""}`}
    >
      <span className="h-2.5 w-4/5 rounded-full bg-freight-ink/10" />
      <span className="h-2.5 w-4/5 rounded-full bg-freight-ink/10" />
      <span className="h-2.5 w-4/5 rounded-full bg-freight-ink/10" />
      <span className="h-2.5 w-4/5 rounded-full bg-freight-ink/10" />
    </div>
  );
}

function PreviewNote({ copy }: { copy: PreviewCopy }) {
  return (
    <aside className="flex items-start gap-4 bg-freight-sand px-6 py-5 sm:px-7">
      <BalanceIcon />
      <div className="text-xs leading-5 text-freight-ink">
        <strong className="block">{copy.publicPreviewIllustrativeLabel}</strong>
        <span className="block">{copy.publicPreviewEmptyNote}</span>
        <span className="block">{copy.publicPreviewSignInHint}</span>
        <span className="block">{copy.publicPreviewNote}</span>
      </div>
    </aside>
  );
}

function BalanceIcon() {
  return (
    <svg
      className="h-7 w-7 shrink-0 text-freight-gold-dark"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 4v16M6 7h12M4 20h16M6 7l-3 6a3 3 0 0 0 6 0L6 7ZM18 7l-3 6a3 3 0 0 0 6 0l-3-6Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
