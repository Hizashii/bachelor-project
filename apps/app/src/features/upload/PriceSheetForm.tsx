import { useEffect, useState } from "react";
import { ApiError, apiFetch } from "../../api/client";
import { Field } from "../../components/OperationalUI";
import type { Copy } from "../../i18n";
import { ExcelFileButton } from "./FileTenderForm";

type OpenTender = {
  tender: {
    id: string;
    name: string;
    transportMode?: string;
    invitedCarrierCompanyIds: string[];
  };
};
type Carrier = { organisationId: string; name: string };

// Staff upload a carrier's filled-in price sheet onto an open tender.
export function PriceSheetForm({ copy }: { copy: Copy }) {
  const [tenders, setTenders] = useState<OpenTender["tender"][]>([]);
  const [carriers, setCarriers] = useState<Carrier[]>([]);
  const [tenderId, setTenderId] = useState("");
  const [carrierId, setCarrierId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void Promise.all([
      apiFetch<{ items: OpenTender[] }>("/api/tenders?status=open&limit=50"),
      apiFetch<Carrier[]>("/api/tender-carriers"),
    ])
      .then(([list, all]) => {
        setTenders(
          list.items
            .map((item) => item.tender)
            .filter((tender) => tender.transportMode !== "sea"),
        );
        setCarriers(all);
      })
      .catch(() => undefined);
  }, []);

  const chosen = tenders.find((tender) => tender.id === tenderId);
  const invited = carriers.filter((carrier) =>
    chosen?.invitedCarrierCompanyIds.includes(carrier.organisationId),
  );

  async function send() {
    if (!file) return;
    try {
      await apiFetch(`/api/tenders/${tenderId}/bids/${carrierId}`, {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: file,
      });
      setFailed(false);
      setMessage(copy.uploadedForCarrier);
    } catch (error) {
      setFailed(true);
      setMessage(
        error instanceof ApiError ? error.message : copy.requestFailed,
      );
    }
  }

  return (
    <section className="white-card upload-step upload-form">
      <Field label={copy.priceSheetTender} htmlFor="price-tender">
        <select
          id="price-tender"
          value={tenderId}
          onChange={(event) => {
            setTenderId(event.target.value);
            setCarrierId("");
          }}
        >
          <option value="">{copy.choose}</option>
          {tenders.map((tender) => (
            <option key={tender.id} value={tender.id}>
              {tender.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={copy.priceSheetCarrier} htmlFor="price-carrier">
        <select
          id="price-carrier"
          value={carrierId}
          onChange={(event) => setCarrierId(event.target.value)}
        >
          <option value="">{copy.choose}</option>
          {invited.map((carrier) => (
            <option key={carrier.organisationId} value={carrier.organisationId}>
              {carrier.name}
            </option>
          ))}
        </select>
      </Field>
      <ExcelFileButton copy={copy} file={file} onFile={setFile} />
      {message ? (
        <p
          className={failed ? "upload-error" : undefined}
          role={failed ? "alert" : "status"}
        >
          {message}
        </p>
      ) : null}
      <div>
        <button
          className="button button-primary"
          disabled={!file || !tenderId || !carrierId}
          title={copy.uploadForCarrierHint}
          type="button"
          onClick={() => void send()}
        >
          {copy.uploadForCarrier}
        </button>
      </div>
    </section>
  );
}
