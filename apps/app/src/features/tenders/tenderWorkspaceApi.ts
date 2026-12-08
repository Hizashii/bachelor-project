// Friendly error text for tender workspace requests.
// HTTP requests use the shared same-origin API client.

import { ApiError } from "../../api/client";
import type { Copy } from "../../i18n";

export function tenderWorkspaceErrorMessage(
  error: unknown,
  copy: Copy,
): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return copy.tenderSignInRequired;
    if (error.status === 403) return copy.tenderPermissionDenied;
    return error.message;
  }
  return copy.requestFailed;
}
