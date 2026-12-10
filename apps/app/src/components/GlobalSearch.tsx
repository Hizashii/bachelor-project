import { useState } from "react";
import { NavLink } from "react-router";
import { apiFetch } from "../api/client";
import type { Copy } from "../i18n";

type TenderItem = {
  tender: {
    id: string;
    name: string;
    customerReference: string;
    invitedCarrierCompanyIds: string[];
  };
};
type Carrier = { organisationId: string; name: string };
type Hit = { id: string; title: string; detail: string };

const MIN_CHARS = 2;
const MAX_HITS = 8;

function findHits(
  query: string,
  tenders: TenderItem[],
  carriers: Carrier[],
): Hit[] {
  const needle = query.trim().toLocaleLowerCase();
  const hits: Hit[] = [];
  for (const { tender } of tenders) {
    const vendors = carriers.filter(
      (carrier) =>
        tender.invitedCarrierCompanyIds.includes(carrier.organisationId) &&
        carrier.name.toLocaleLowerCase().includes(needle),
    );
    const direct = `${tender.name} ${tender.customerReference}`
      .toLocaleLowerCase()
      .includes(needle);
    if (direct || vendors.length > 0) {
      hits.push({
        id: tender.id,
        title: tender.name,
        detail: vendors.map((vendor) => vendor.name).join(", "),
      });
    }
  }
  return hits.slice(0, MAX_HITS);
}

// Staff find a tender by its name, its reference or the name of an invited carrier.
export function GlobalSearch({ copy }: { copy: Copy }) {
  const [query, setQuery] = useState("");
  const [data, setData] = useState<{
    tenders: TenderItem[];
    carriers: Carrier[];
  } | null>(null);

  async function load() {
    if (data) return;
    const [list, carriers] = await Promise.all([
      apiFetch<{ items: TenderItem[] }>("/api/tenders?limit=50"),
      apiFetch<Carrier[]>("/api/tender-carriers"),
    ]);
    setData({ tenders: list.items, carriers });
  }

  const searching = query.trim().length >= MIN_CHARS && data !== null;
  const hits = searching ? findHits(query, data.tenders, data.carriers) : [];
  return (
    <div className="global-search">
      <input
        aria-label={copy.searchLabel}
        placeholder={copy.searchLabel}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onFocus={() => void load().catch(() => undefined)}
      />
      {searching ? (
        <ul className="search-results">
          {hits.length === 0 ? <li>{copy.searchNoResults}</li> : null}
          {hits.map((hit) => (
            <li key={hit.id}>
              <NavLink to={`/tenders/${hit.id}`} onClick={() => setQuery("")}>
                <strong>{hit.title}</strong>
                {hit.detail ? (
                  <small className="search-detail">{hit.detail}</small>
                ) : null}
              </NavLink>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
