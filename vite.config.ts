import { defineConfig } from "vite";

export default defineConfig({
  /*
   * Relative asset paths support GitHub Pages repository subpaths.
   */
  base: "./",

  build: {
    /*
     * This is a laboratory for modern CSS.
     * The build must not be treated as a polyfill for unsupported
     * relative colors, math functions or custom CSS functions.
     */
    target: "es2022",
    cssTarget: "esnext",
  },
});
