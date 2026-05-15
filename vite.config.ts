import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { apiMiddleware } from "./vite-plugins/api-middleware";
import { originTags } from "./vite-plugins/origin-tags";

// base './' makes the build deployable as static files at any subpath
// (Netlify root, GitHub Pages project page, etc).
//
// The api middleware serves /api/* in dev by loading the same handler files
// that ship to Vercel — see vite-plugins/api-middleware.ts.
export default defineConfig({
  plugins: [react(), apiMiddleware(), originTags()],
  base: "./",
  build: {
    sourcemap: false,
    cssCodeSplit: true,
  },
  test: {
    environment: "jsdom",
  },
});
