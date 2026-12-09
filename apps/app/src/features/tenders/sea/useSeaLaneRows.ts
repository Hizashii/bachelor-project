// The editable origin rows of a sea tender sheet: load, edit, add the template ports, save.

import {
  type SeaLane,
  STANDARD_SEA_PORTS,
  samePort,
  seaLaneKey,
} from "@freight-desk/shared";
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../../../api/client";
import { loadSeaLanes, type SeaTemplateView, saveSeaLanes } from "./seaApi";
import type { SeaText } from "./seaCopy";
import { parseQuantity } from "./seaHelpers";

export type LaneRow = {
  key: number;
  id?: string;
  countryCode: string;
  city: string;
  dc20: string;
  dc40: string;
  hc40: string;
  lclCbm: string;
};

export const QUANTITY_FIELDS = ["dc20", "dc40", "hc40", "lclCbm"] as const;

const blank = (key: number): LaneRow => ({
  key,
  countryCode: "",
  city: "",
  dc20: "",
  dc40: "",
  hc40: "",
  lclCbm: "",
});

const fromLane = (lane: SeaLane, key: number): LaneRow => ({
  key,
  id: lane.id,
  countryCode: lane.countryCode,
  city: lane.city,
  dc20: String(lane.quantities.dc20),
  dc40: String(lane.quantities.dc40),
  hc40: String(lane.quantities.hc40),
  lclCbm: String(lane.quantities.lclCbm),
});

export function useSeaLaneRows(tenderId: string, t: SeaText) {
  const [rows, setRows] = useState<LaneRow[]>([blank(0)]);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");

  const apply = useCallback((lanes: SeaLane[], next: number) => {
    setRevision(next);
    setRows(lanes.length ? lanes.map(fromLane) : [blank(0)]);
  }, []);

  useEffect(() => {
    void loadSeaLanes(tenderId).then((saved) => {
      if (saved) apply(saved.lanes, saved.revision);
    });
  }, [tenderId, apply]);

  const keys = rows.map((row) => seaLaneKey(row.countryCode, row.city));
  const isDuplicate = (index: number) =>
    rows[index]?.city.trim() !== "" &&
    keys.indexOf(keys[index] ?? "") !== index;

  const change = (key: number, patch: Partial<LaneRow>) => {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
    setMessage("");
  };
  const remove = (key: number) =>
    setRows((current) => current.filter((row) => row.key !== key));
  const add = () =>
    setRows((current) => [
      ...current,
      blank(Math.max(...current.map((r) => r.key)) + 1),
    ]);

  // Appends the template ports of the country chosen on the last row, skipping listed ones.
  const addStandardPorts = () => {
    const code = [...rows]
      .reverse()
      .find((row) => row.countryCode)?.countryCode;
    const ports = STANDARD_SEA_PORTS[code ?? ""] ?? [];
    setRows((current) => {
      const kept = current.filter((row) => row.city.trim());
      const listed = new Set(
        kept.map((row) => seaLaneKey(row.countryCode, row.city)),
      );
      const start = Math.max(0, ...kept.map((r) => r.key)) + 1;
      const added = ports
        .filter((port) => !listed.has(seaLaneKey(code ?? "", port)))
        .map((city, index) => ({
          ...blank(start + index),
          countryCode: code ?? "",
          city,
          dc20: "0",
          dc40: "0",
          hc40: "0",
          lclCbm: "0",
        }));
      const all = [...kept, ...added];
      return all.length ? all : [blank(0)];
    });
    setMessage("");
  };

  // Adds or updates the origins listed in a filled-in template, so staff can review and save.
  const importTemplate = (parsed: SeaTemplateView) => {
    // Each row carries its own country; the file's main country covers rows that do not.
    const countryOf = (item: SeaTemplateView["rows"][number]) =>
      item.countryCode ?? parsed.countryCode;
    if (parsed.rows.some((item) => !countryOf(item))) {
      return setMessage(t.unknownCountry);
    }
    setRows((current) => {
      const next = current.filter((row) => row.city.trim());
      let key = Math.max(-1, ...next.map((row) => row.key)) + 1;
      for (const item of parsed.rows) {
        const quantities = {
          dc20: String(item.quantities.dc20),
          dc40: String(item.quantities.dc40),
          hc40: String(item.quantities.hc40),
          lclCbm: String(item.quantities.lclCbm),
        };
        const code = countryOf(item) ?? "";
        const at = next.findIndex(
          (row) => row.countryCode === code && samePort(row.city, item.city),
        );
        const existing = next[at];
        if (existing) next[at] = { ...existing, ...quantities };
        else
          next.push({
            ...blank(key++),
            countryCode: code,
            city: item.city,
            ...quantities,
          });
      }
      return next.length ? next : [blank(0)];
    });
    setMessage(`${parsed.rows.length} ${t.rowsLoaded}`);
  };

  async function save() {
    const lanes = rows.map((row) => ({
      countryCode: row.countryCode,
      city: row.city.trim(),
      quantities: Object.fromEntries(
        QUANTITY_FIELDS.map((field) => [field, parseQuantity(row[field])]),
      ),
    }));
    const bad = lanes.some(
      (lane) =>
        !lane.countryCode ||
        !lane.city ||
        Object.values(lane.quantities).includes("invalid"),
    );
    if (bad) return setMessage(t.invalid);
    if (new Set(keys).size !== keys.length) return setMessage(t.duplicate);
    try {
      const saved = await saveSeaLanes(
        tenderId,
        lanes as Parameters<typeof saveSeaLanes>[1],
        revision,
      );
      apply(saved.lanes, saved.revision);
      setMessage(t.saved);
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : t.invalid);
    }
  }

  return {
    rows,
    message,
    setMessage,
    isDuplicate,
    change,
    remove,
    add,
    addStandardPorts,
    importTemplate,
    save,
  };
}
