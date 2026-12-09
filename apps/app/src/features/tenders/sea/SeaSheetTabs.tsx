// Tabs that split the wide sea template into four groups of columns, so the sheet fits the screen.

import type { SeaText } from "./seaCopy";

export type SeaTab = "origins" | "usd" | "charges" | "totals";

export function SeaSheetTabs({
  t,
  tab,
  onChange,
}: {
  t: SeaText;
  tab: SeaTab;
  onChange: (tab: SeaTab) => void;
}) {
  const tabs: [SeaTab, string][] = [
    ["origins", t.tabOrigins],
    ["usd", t.groupUsd],
    ["charges", t.charges],
    ["totals", t.tabTotals],
  ];
  return (
    <div className="sea-tabs" role="tablist">
      {tabs.map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={tab === key}
          className="sea-tab"
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
