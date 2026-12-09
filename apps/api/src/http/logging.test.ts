import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { loggerOptions, REDACTED_LOG_PATHS } from "./logging.ts";

// Runs one request through a real Fastify server and returns everything it logged.
async function logsFor(headers: Record<string, string>, url: string) {
  const lines: string[] = [];
  const options = loggerOptions("production");
  if (!options) throw new Error("Logging must be on outside tests.");
  const app = Fastify({
    logger: {
      ...options,
      level: "info",
      stream: { write: (line: string) => void lines.push(line) },
    },
  });
  app.get("/x", async (_request, reply) => {
    reply.header("set-cookie", "session=SESSION-SECRET");
    return { ok: true };
  });
  await app.inject({ method: "GET", url, headers });
  await app.close();
  return lines.join("");
}

describe("API logging", () => {
  it("turns logging off in tests and on otherwise", () => {
    expect(loggerOptions("test")).toBe(false);
    expect(loggerOptions("production")).toMatchObject({
      redact: REDACTED_LOG_PATHS,
    });
  });

  it("keeps tokens, cookies and credentials out of the logs", async () => {
    const output = await logsFor(
      {
        cookie: "session=COOKIE-SECRET",
        authorization: "Bearer BEARER-SECRET",
        "x-csrf-token": "CSRF-SECRET",
      },
      "/x?token=URL-TOKEN-SECRET",
    );
    expect(output.length).toBeGreaterThan(0);
    for (const secret of [
      "COOKIE-SECRET",
      "BEARER-SECRET",
      "CSRF-SECRET",
      "URL-TOKEN-SECRET",
      "SESSION-SECRET",
    ]) {
      expect(output).not.toContain(secret);
    }
  });
});
