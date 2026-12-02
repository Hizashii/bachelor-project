// These tests prove the standard port lists name real countries and repeat no port.

import { describe, expect, it } from "vitest";
import { COUNTRY_CODES } from "./sea-import.ts";
import { STANDARD_SEA_PORTS } from "./sea-ports.ts";

describe("standard sea ports", () => {
  it("lists ports only for real country codes, without repeats", () => {
    for (const [code, ports] of Object.entries(STANDARD_SEA_PORTS)) {
      expect(COUNTRY_CODES).toContain(code);
      expect(new Set(ports).size).toBe(ports.length);
    }
  });
});
