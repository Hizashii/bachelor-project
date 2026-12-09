// Logger settings for the API. Logs must never carry credentials or one-time tokens:
// invitation and reset links put tokens in the URL, and sessions travel in cookies.
// Request and response bodies (prices, bids, shipments) are never logged by default.

export const REDACTED_LOG_PATHS = [
  "req.url",
  "req.headers.cookie",
  "req.headers.authorization",
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
];

export function loggerOptions(nodeEnv: string) {
  return nodeEnv === "test" ? false : { redact: REDACTED_LOG_PATHS };
}
