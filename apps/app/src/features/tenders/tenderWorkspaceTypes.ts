// Types used by the tender workbook workspace and its editor.
// It contains no request or screen behavior.

import type {
  TemplateVersion,
  TemplateVersionBinding,
} from "@freight-desk/shared";

export type TemplateKind = "customer-bidding" | "express-price";

export type ConfiguredTemplate = {
  binding: TemplateVersionBinding;
  template: TemplateVersion;
};

export type TemplateResponse = {
  tenderId: string;
  configured: boolean;
  nextStep: string | null;
  items: ConfiguredTemplate[];
};

export type DraftResponse = {
  tenderId: string;
  template: TemplateVersion | null;
  revision: number;
  values: Record<string, string | null>;
  etag: string;
};

export type Notice =
  | { kind: "saved"; text: string }
  | { kind: "unsaved"; text: string }
  | { kind: "error"; text: string }
  | { kind: "conflict"; text: string }
  | null;
