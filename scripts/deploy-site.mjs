// Builds the public website and publishes it to the gh-pages branch (GitHub Pages).
// Run it by hand after a change: npm run deploy:site
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const git = (args, cwd) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();

const remote = git(["remote", "get-url", "origin"]);
const base = `/${basename(remote, ".git")}`;

// Pages serves the site under /<repository>/, so the build needs to know that prefix.
execFileSync("npm", ["run", "build", "-w", "@freight-desk/site"], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, SITE_BASE: base },
});

const staging = mkdtempSync(join(tmpdir(), "pages-"));
try {
  cpSync("apps/site/dist", staging, { recursive: true });
  writeFileSync(join(staging, ".nojekyll"), "");
  git(["init", "-q", "-b", "gh-pages"], staging);
  git(["add", "-A"], staging);
  git(["commit", "-q", "-m", "Update site"], staging);
  git(["push", "--force", remote, "gh-pages"], staging);
  console.log(
    `Published. Turn on Pages for the gh-pages branch in the repository settings.`,
  );
} finally {
  rmSync(staging, { recursive: true, force: true });
}
