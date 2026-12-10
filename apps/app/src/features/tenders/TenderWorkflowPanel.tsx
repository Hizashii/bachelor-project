// Controls the working part of a tender: invitations, bids, comparison and exports.
// It keeps calculations on the API and only displays the returned result.

import { useEffect, useState } from "react";
import {
  ApiError,
  apiFetch,
  downloadFile,
  postJson,
  saveBlob,
} from "../../api/client";
import type { UserRole } from "../../auth/auth";
import type { Locale } from "../../i18n";
import { getCopy } from "../../i18n";
import { BidStatusPanel } from "./BidStatusPanel";
import { bindTemplates } from "./bindTemplates";
import { ShipmentBasisPanel } from "./ShipmentBasisPanel";
import { StatusGuide, type TenderTarget } from "./StatusGuide";
import { SeaComparison } from "./sea/SeaComparison";
import { SeaTemplateSheet } from "./sea/SeaTemplateSheet";
import { TenderComparison } from "./TenderComparison";
import type { TenderRecord } from "./tenderTypes";

export type TenderTab = "overview" | "bids";

type Props = {
  locale: Locale;
  role: UserRole;
  record: TenderRecord;
  tab: TenderTab;
  onChanged: (record: TenderRecord) => void;
};

export function TenderWorkflowPanel({
  locale,
  role,
  record,
  tab,
  onChanged,
}: Props) {
  if (role === "carrier") {
    return <CarrierBidPanel locale={locale} tender={record.tender} />;
  }
  return (
    <StaffWorkflowPanel
      locale={locale}
      role={role}
      record={record}
      tab={tab}
      onChanged={onChanged}
    />
  );
}

function CarrierBidPanel({
  locale,
  tender,
}: {
  locale: Locale;
  tender: TenderRecord["tender"];
}) {
  const copy = getCopy(locale);
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);
  const [busy, setBusy] = useState(false);

  if (tender.status === "closed" || tender.status === "awarded") {
    return <CarrierOutcome locale={locale} />;
  }
  if (tender.status !== "open") return null;
  if (tender.transportMode === "sea") {
    return (
      <>
        <RoundNotice locale={locale} tender={tender} />
        <SeaTemplateSheet
          locale={locale}
          tenderId={tender.id}
          userRole="carrier"
          status={tender.status}
        />
      </>
    );
  }

  async function submitBid() {
    if (!file) {
      setMessage(copy.ratesMissing);
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/api/tenders/${tender.id}/bids`, {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: file,
      });
      setMessageError(false);
      setMessage(copy.submittedOk);
    } catch (error) {
      setMessageError(true);
      setMessage(
        error instanceof ApiError ? error.message : copy.requestFailed,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <RoundNotice locale={locale} tender={tender} />
      <section
        className="white-card tender-workflow-card"
        aria-labelledby="tender-bid-title"
      >
        <h2 id="tender-bid-title">{copy.uploadExisting}</h2>
        <p>{copy.uploadExistingDetail}</p>
        <button
          className="button button-secondary"
          type="button"
          onClick={() => void downloadTemplate(tender.id)}
        >
          {copy.downloadTemplate}
        </button>
        <input
          aria-label={copy.uploadExcel}
          type="file"
          accept=".xlsx"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        <button
          className="button button-primary"
          type="button"
          disabled={busy}
          title={copy.submitBidHint}
          onClick={() => void submitBid()}
        >
          {busy ? copy.working : copy.submitForApproval}
        </button>
        {message ? (
          <p role={messageError ? "alert" : "status"}>{message}</p>
        ) : null}
      </section>
    </>
  );
}

function StaffWorkflowPanel({ locale, role, record, tab, onChanged }: Props) {
  const copy = getCopy(locale);
  const isSea = record.tender.transportMode === "sea";
  const [busy, setBusy] = useState(false);
  const [carriers, setCarriers] = useState<CarrierOption[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState("");

  useEffect(() => {
    void apiFetch<CarrierOption[]>("/api/tender-carriers")
      .then(setCarriers)
      .catch(() => undefined);
  }, []);

  // An administrator may go to any status; consultants only open and close.
  async function move(target: TenderTarget) {
    const viaStatus = role === "master";
    const path = viaStatus ? "status" : target === "open" ? "open" : "close";
    setBusy(true);
    try {
      const next = await postJson<TenderRecord>(
        `/api/tenders/${record.tender.id}/${path}`,
        viaStatus
          ? { status: target, ifMatch: record.etag }
          : { ifMatch: record.etag },
      );
      onChanged(next);
      setMessage("");
      if (target === "open" && !isSea) {
        await bindTemplates(
          record.tender.id,
          next.tender.invitedCarrierCompanyIds,
        ).catch(() => setMessage(copy.templatesNotAttached));
      }
    } catch (error) {
      setMessage(
        error instanceof ApiError ? error.message : copy.requestFailed,
      );
    } finally {
      setBusy(false);
    }
  }

  async function invite() {
    if (selected.length === 0) return;
    setBusy(true);
    try {
      const next = await postJson<TenderRecord>(
        `/api/tenders/${record.tender.id}/invitations`,
        { carrierCompanyIds: selected, ifMatch: record.etag },
      );
      onChanged(next);
      setSelected([]);
      setMessage(copy.invitedDone);
      if (!isSea) {
        await bindTemplates(
          record.tender.id,
          next.tender.invitedCarrierCompanyIds,
        ).catch(() => setMessage(copy.templatesNotAttached));
      }
    } catch {
      setMessage(copy.requestFailed);
    } finally {
      setBusy(false);
    }
  }

  if (tab === "bids") {
    return (
      <BidsTab
        locale={locale}
        role={role}
        record={record}
        carriers={carriers}
        onChanged={onChanged}
      />
    );
  }
  return (
    <>
      {isSea || message ? (
        <section
          className="white-card tender-workflow-card"
          aria-labelledby="tender-workflow-title"
        >
          <h2 id="tender-workflow-title">{copy.tenders}</h2>
          {isSea ? (
            <SeaTemplateSheet
              locale={locale}
              tenderId={record.tender.id}
              userRole={role}
              status={record.tender.status}
            />
          ) : null}
          {message ? <p role="status">{message}</p> : null}
        </section>
      ) : null}
      <StatusGuide
        copy={copy}
        locale={locale}
        role={role}
        tender={record.tender}
        busy={busy}
        onMove={(target) => void move(target)}
      />
      {record.tender.status === "draft" || record.tender.status === "open" ? (
        <InvitationPanel
          copy={copy}
          carriers={carriers}
          invited={record.tender.invitedCarrierCompanyIds}
          selected={selected}
          setSelected={setSelected}
          onInvite={invite}
          busy={busy}
        />
      ) : null}
      {!isSea &&
      (record.tender.status === "open" || record.tender.status === "closed") ? (
        <ShipmentBasisPanel
          locale={locale}
          tenderId={record.tender.id}
          role={role}
        />
      ) : null}
    </>
  );
}

// Staff look at what the carriers sent in here: status, the comparison, the award and the e-mail.
function BidsTab({
  locale,
  role,
  record,
  carriers,
  onChanged,
}: Omit<Props, "tab"> & { carriers: CarrierOption[] }) {
  const copy = getCopy(locale);
  const { status, transportMode } = record.tender;
  const isSea = transportMode === "sea";
  const decided = status === "closed" || status === "awarded";
  const Comparison = isSea ? SeaComparison : TenderComparison;
  return (
    <>
      {isSea ? null : (
        <BidStatusPanel
          locale={locale}
          record={record}
          carrierNames={Object.fromEntries(
            carriers.map((carrier) => [carrier.organisationId, carrier.name]),
          )}
        />
      )}
      {decided ? (
        <section className="white-card tender-workflow-card">
          <Comparison locale={locale} record={record} onChanged={onChanged} />
        </section>
      ) : (
        <p className="inline-note" role="status">
          {copy.bidsSealedNote}
        </p>
      )}
      {role === "master" && decided ? (
        <FeedbackEmailPanel locale={locale} record={record} />
      ) : null}
    </>
  );
}

type CarrierOption = { organisationId: string; name: string };
type Copy = ReturnType<typeof getCopy>;

type FeedbackRecipient = {
  organisationId: string;
  name: string;
  email: string;
};

function FeedbackEmailPanel({
  locale,
  record,
}: {
  locale: Locale;
  record: TenderRecord;
}) {
  const copy = getCopy(locale);
  const [recipients, setRecipients] = useState<FeedbackRecipient[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [subject, setSubject] = useState(
    `Tender feedback: ${record.tender.name}`,
  );
  const [body, setBody] = useState(
    `Round ${record.tender.roundNumber ?? 1} feedback for ${record.tender.name}\n\n`,
  );
  const [error, setError] = useState("");

  useEffect(() => {
    void apiFetch<FeedbackRecipient[]>(
      `/api/tenders/${record.tender.id}/feedback-recipients`,
    )
      .then((items) => {
        setRecipients(items);
        setSelectedId((current) => current || items[0]?.organisationId || "");
      })
      .catch((caught) => {
        setError(
          caught instanceof ApiError ? caught.message : copy.requestFailed,
        );
      });
  }, [copy.requestFailed, record.tender.id]);

  const selected = recipients.find(
    (recipient) => recipient.organisationId === selectedId,
  );

  function openEmail() {
    if (!selected) return;
    const query = new URLSearchParams({
      subject,
      body,
    });
    window.location.href = `mailto:${selected.email}?${query.toString()}`;
  }

  return (
    <section
      className="white-card tender-workflow-card"
      aria-labelledby="feedback-email-title"
    >
      <h2 id="feedback-email-title">{copy.feedbackByEmail}</h2>
      <p>{copy.feedbackEmailNote}</p>
      {recipients.length > 0 ? (
        <>
          <label>
            {copy.feedbackRecipient}
            <select
              value={selectedId}
              onChange={(event) => setSelectedId(event.target.value)}
            >
              {recipients.map((recipient) => (
                <option
                  key={recipient.organisationId}
                  value={recipient.organisationId}
                >
                  {recipient.name} — {recipient.email}
                </option>
              ))}
            </select>
          </label>
          <label>
            {copy.feedbackSubject}
            <input
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
            />
          </label>
          <label>
            {copy.feedbackMessage}
            <textarea
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          </label>
          <button
            className="button button-primary"
            type="button"
            onClick={openEmail}
          >
            {copy.openEmail}
          </button>
        </>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      {!error && recipients.length === 0 ? <p>{copy.noCarrierEmail}</p> : null}
    </section>
  );
}

function InvitationPanel({
  copy,
  carriers,
  invited,
  selected,
  setSelected,
  onInvite,
  busy,
}: {
  copy: Copy;
  carriers: CarrierOption[];
  invited: string[];
  selected: string[];
  setSelected: (value: string[]) => void;
  onInvite: () => void;
  busy: boolean;
}) {
  const already = carriers.filter((c) => invited.includes(c.organisationId));
  const waiting = carriers.filter((c) => !invited.includes(c.organisationId));
  const toggle = (id: string, on: boolean) =>
    setSelected(
      on ? [...selected, id] : selected.filter((item) => item !== id),
    );
  return (
    <section
      className="white-card tender-workflow-card invitation-panel"
      aria-labelledby="tender-carriers-title"
    >
      <h2 id="tender-carriers-title">{copy.carriers}</h2>
      <h3>{copy.carriersInvitedTitle}</h3>
      {already.length === 0 ? (
        <p className="inline-note">{copy.carriersInvitedNone}</p>
      ) : (
        <ul className="invited-list">
          {already.map((carrier) => (
            <li key={carrier.organisationId}>{carrier.name}</li>
          ))}
        </ul>
      )}
      <h3>{copy.carriersNotInvitedTitle}</h3>
      {waiting.length === 0 ? (
        <p className="inline-note">{copy.carriersAllInvited}</p>
      ) : (
        <>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => setSelected(waiting.map((c) => c.organisationId))}
          >
            {copy.selectAllCarriers}
          </button>
          {waiting.map((carrier) => (
            <label key={carrier.organisationId}>
              <input
                type="checkbox"
                checked={selected.includes(carrier.organisationId)}
                onChange={(event) =>
                  toggle(carrier.organisationId, event.target.checked)
                }
              />
              {carrier.name}
            </label>
          ))}
          <button
            className="button button-primary"
            type="button"
            disabled={busy || selected.length === 0}
            title={copy.inviteHint}
            onClick={onInvite}
          >
            {copy.inviteSelected.replace("{n}", String(selected.length))}
          </button>
        </>
      )}
      <div className="invite-explain">
        <h3>{copy.inviteExplainTitle}</h3>
        <ul>
          <li>{copy.inviteExplainAccess}</li>
          <li>{copy.inviteExplainSee}</li>
          <li>{copy.inviteExplainMail}</li>
          <li>{copy.inviteExplainFinal}</li>
        </ul>
      </div>
    </section>
  );
}

async function downloadTemplate(tenderId: string) {
  const blob = await downloadFile(`/api/tenders/${tenderId}/bid-template`);
  saveBlob(blob, `tender-${tenderId}-price-template.xlsx`);
}

function CarrierOutcome({ locale }: { locale: Locale }) {
  const copy = getCopy(locale);
  return (
    <section
      className="white-card tender-workflow-card"
      aria-label={copy.yourBid}
    >
      <h2>{copy.feedbackByEmail}</h2>
      <p role="status">{copy.feedbackByEmailDetail}</p>
    </section>
  );
}

function RoundNotice({
  locale,
  tender,
}: {
  locale: Locale;
  tender: TenderRecord["tender"];
}) {
  const copy = getCopy(locale);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const deadline = tender.deadlineUtc ? Date.parse(tender.deadlineUtc) : null;
  const minutes =
    deadline === null ? null : Math.floor((deadline - now) / 60_000);
  const endingSoon = minutes !== null && minutes >= 0 && minutes <= 24 * 60;
  return (
    <section
      className={`tender-round-notice ${endingSoon ? "ending-soon" : ""}`}
      role="status"
    >
      <strong>
        {copy.round} {tender.roundNumber ?? 1}
      </strong>
      {tender.deadlineUtc ? (
        <span>
          {copy.roundEnding}:{" "}
          {new Date(tender.deadlineUtc).toLocaleString(locale)}
        </span>
      ) : null}
      {endingSoon ? <span>{copy.roundEndingSoon}</span> : null}
    </section>
  );
}
