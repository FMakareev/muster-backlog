import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Components are tested by mounting them, so the same plugin that builds
  // them has to compile them here. Without the browser condition Svelte
  // resolves to its server build, which renders to a string and never
  // produces the DOM a keyboard control has to be found in.
  plugins: [svelte()],
  resolve: { conditions: ["browser"] },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.ts"],
    // Stylesheets are stubbed with an empty string by default. One test reads
    // the stylesheet itself - the rule that draws every text field lives
    // nowhere else - and an empty string would make it pass on nothing.
    css: true,
  },
});
