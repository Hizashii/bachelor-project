import type { Tender } from "@freight-desk/shared";
import type { UserRole } from "../../auth/auth";
import type { Copy, Locale } from "../../i18n";

export type TenderTarget = "draft" | "open" | "closed";
type Status = Tender["status"];
type Action = { target: TenderTarget; label: keyof Copy; hint: keyof Copy };

const SHOWN: Status[] = ["draft", "open", "closed", "awarded"];
const OPEN: Action = {
  target: "open",
  label: "openTender",
  hint: "openTenderHint",
};
const CLOSE: Action = {
  target: "closed",
  label: "closeTender",
  hint: "closeTenderHint",
};
const REOPEN: Action = {
  target: "open",
  label: "reopenTender",
  hint: "reopenTenderHint",
};
const DRAFT: Action = {
  target: "draft",
  label: "moveToDraft",
  hint: "moveToDraftHint",
};
const UNAWARD: Action = {
  target: "closed",
  label: "unawardClose",
  hint: "unawardCloseHint",
};

// Staff move a tender forward; an administrator may also move it back or to any status.
function actionsFor(status: Status, role: UserRole): Action[] {
  const admin = role === "master";
  if (status === "draft") return [OPEN];
  if (status === "open") return admin ? [CLOSE, DRAFT] : [CLOSE];
  if (status === "closed") return admin ? [REOPEN, DRAFT] : [];
  return admin ? [UNAWARD, REOPEN, DRAFT] : [];
}

const text = (copy: Copy, key: string) => copy[key as keyof Copy] as string;
const capital = (status: Status) =>
  `${status.charAt(0).toUpperCase()}${status.slice(1)}`;

function whyText(copy: Copy, tender: Tender, locale: Locale): string {
  const stamp = {
    draft: tender.createdAtUtc,
    open: tender.openedAtUtc,
    closed: tender.closedAtUtc,
    awarded: tender.awardedAtUtc,
    archived: tender.archivedAtUtc,
  }[tender.status];
  const date = stamp
    ? new Date(stamp).toLocaleDateString(locale === "da" ? "da-DK" : "en-GB")
    : "";
  return text(copy, `status${capital(tender.status)}Why`).replace(
    "{date}",
    date,
  );
}

export function StatusChip({ copy, status }: { copy: Copy; status: Status }) {
  return (
    <span className={`status-chip status-${status}`}>{text(copy, status)}</span>
  );
}

type Props = {
  copy: Copy;
  locale: Locale;
  role: UserRole;
  tender: Tender;
  busy: boolean;
  onMove: (target: TenderTarget) => void;
};

export function StatusGuide({
  copy,
  locale,
  role,
  tender,
  busy,
  onMove,
}: Props) {
  return (
    <section
      className="white-card status-guide"
      aria-labelledby="status-guide-title"
    >
      <h2 id="status-guide-title">{copy.statusGuideTitle}</h2>
      <p className="status-now">
        <StatusChip copy={copy} status={tender.status} />
        <span>{whyText(copy, tender, locale)}</span>
      </p>
      <div className="status-actions">
        {actionsFor(tender.status, role).map((action) => (
          <button
            className="button button-secondary"
            disabled={busy}
            key={action.label}
            title={text(copy, action.hint)}
            type="button"
            onClick={() => onMove(action.target)}
          >
            {text(copy, action.label)}
          </button>
        ))}
      </div>
      {role === "master" ? (
        <p className="inline-note">{copy.statusAdminNote}</p>
      ) : null}
      <ul className="status-list">
        {SHOWN.map((status) => (
          <li
            aria-current={status === tender.status ? "step" : undefined}
            className={status === tender.status ? "current" : undefined}
            key={status}
          >
            <StatusChip copy={copy} status={status} />
            <span>{text(copy, `status${capital(status)}Text`)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
