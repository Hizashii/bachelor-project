import { describe, expect, it } from "vitest";
import { ApiError } from "../../api/client";
import { getCopy } from "../../i18n";
import { tenderWorkspaceErrorMessage } from "./tenderWorkspaceApi";

describe.each(["en", "da"] as const)(
  "tenderWorkspaceErrorMessage (%s)",
  (locale) => {
    const copy = getCopy(locale);

    it("asks the user to sign in on 401", () => {
      expect(tenderWorkspaceErrorMessage(new ApiError(401, "x"), copy)).toBe(
        copy.tenderSignInRequired,
      );
    });

    it("says access is denied on 403", () => {
      expect(tenderWorkspaceErrorMessage(new ApiError(403, "x"), copy)).toBe(
        copy.tenderPermissionDenied,
      );
    });

    it("shows the server message for other API errors", () => {
      expect(
        tenderWorkspaceErrorMessage(new ApiError(422, "Bad workbook"), copy),
      ).toBe("Bad workbook");
    });

    it("falls back to a generic message for network failures", () => {
      expect(tenderWorkspaceErrorMessage(new TypeError("offline"), copy)).toBe(
        copy.requestFailed,
      );
    });

    it("has a non-empty message for every state the workspace can show", () => {
      for (const key of [
        "tenderWorkspaceLoading",
        "tenderDraftLoading",
        "tenderConflict",
        "tenderUnsaved",
        "tenderSaved",
        "tenderFixErrors",
        "tenderInvalidDecimal",
        "templateNotConfigured",
        "templateNotConfiguredDetail",
        "templateNotConfiguredNextStep",
      ] as const) {
        expect(copy[key].length).toBeGreaterThan(0);
      }
    });
  },
);
