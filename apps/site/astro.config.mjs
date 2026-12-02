// This file keeps the public site on Astro's simple static defaults.
// SITE_BASE is set only when publishing to GitHub Pages, which serves under /<repository>/.
import { defineConfig } from "astro/config";

export default defineConfig({
  output: "static",
  base: process.env.SITE_BASE ?? "/",
});
