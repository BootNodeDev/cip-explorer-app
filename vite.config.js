import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Vite config — base './' makes the build deployable as static files at any
// subpath (Netlify root, GitHub Pages project page, etc).
//
// tsconfig pins target to ES2024 (highest esbuild 0.21.x recognises) and
// lib to ES2025, so the type-checker sees Set#union/difference and friends
// while emit/transform stays on a target esbuild understands without warnings.
export default defineConfig({
  plugins: [react()],
  base: "./",
  test: {
    environment: "jsdom",
  },
});
