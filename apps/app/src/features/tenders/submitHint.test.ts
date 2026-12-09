import { describe, expect, it } from "vitest";
import { getCopy } from "../../i18n";
import { submitHint } from "./submitHint";

describe("submitHint", () => {
  it("shows nothing to roles that cannot submit", () => {
    expect(submitHint(false, true, 0)).toBeNull();
  });

  it("asks to save first while there are unsaved changes", () => {
    expect(submitHint(true, true, 3)).toBe("saveFirst");
  });

  it("asks for a saved draft when none exists yet", () => {
    expect(submitHint(true, false, 0)).toBe("noDraft");
  });

  it("shows nothing once a saved draft is ready to send", () => {
    expect(submitHint(true, false, 2)).toBeNull();
  });

  it.each(["en", "da"] as const)("has %s text for both hints", (locale) => {
    const copy = getCopy(locale);
    expect(copy.tenderSubmitSaveFirst.length).toBeGreaterThan(0);
    expect(copy.tenderSubmitNoDraft.length).toBeGreaterThan(0);
  });
});
