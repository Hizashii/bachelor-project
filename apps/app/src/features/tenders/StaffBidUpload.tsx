import { useState } from "react";
import { ApiError, apiFetch } from "../../api/client";
import type { Copy } from "../../i18n";

// Staff send a carrier's price workbook on its behalf while the tender is open.
export function StaffBidUpload({
  copy,
  tenderId,
  carrierId,
  carrierName,
}: {
  copy: Copy;
  tenderId: string;
  carrierId: string;
  carrierName: string;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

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
    <span className="staff-bid-upload">
      <input
        aria-label={`${copy.uploadForCarrier} ${carrierName}`}
        type="file"
        accept=".xlsx"
        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
      />
      <button
        className="button button-secondary"
        disabled={!file}
        title={copy.uploadForCarrierHint}
        type="button"
        onClick={() => void send()}
      >
        {copy.uploadForCarrier}
      </button>
      {message ? (
        <small role={failed ? "alert" : "status"}>{message}</small>
      ) : null}
    </span>
  );
}
