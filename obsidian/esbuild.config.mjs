// Builds dist/, which is exactly the folder Obsidian expects under
// .obsidian/plugins/. With --vault <path> it is also copied there.
import { context } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const watch = args.includes("--watch");
const at = args.indexOf("--vault");
const vault = at >= 0 ? args[at + 1] : undefined;
if (at >= 0 && !vault) throw new Error("--vault needs the path of a vault");

const targets = ["dist"];
if (vault) {
  targets.push(join(resolve(vault), ".obsidian/plugins/muster-backlog"));
}

const deliver = {
  name: "deliver",
  setup(build) {
    build.onEnd(async (result) => {
      if (result.errors.length > 0) return;
      for (const dir of targets) {
        await mkdir(dir, { recursive: true });
        if (dir !== "dist")
          await copyFile("dist/main.js", join(dir, "main.js"));
        for (const file of ["manifest.json", "styles.css"]) {
          await copyFile(file, join(dir, file));
        }
      }
      console.log(`built ${targets.join(" and ")}`);
    });
  },
};

const build = await context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  // Obsidian provides these; bundling a second copy would break it.
  external: ["obsidian", "electron", "node:*"],
  format: "cjs",
  target: "es2022",
  platform: "node",
  minify: !watch,
  outfile: "dist/main.js",
  plugins: [deliver],
  logLevel: "warning",
});
if (watch) await build.watch();
else {
  await build.rebuild();
  await build.dispose();
}
