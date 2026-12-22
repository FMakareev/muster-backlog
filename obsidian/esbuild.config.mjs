// Builds dist/, which is exactly the folder Obsidian expects under
// .obsidian/plugins/. With --vault <path> it is also copied there.
//
// The version in manifest.json is that of the last release. Only --release
// ships it as it is; any other build adds the commit it was made from, so that
// Obsidian's list of plugins tells which build a vault runs.
import { context } from "esbuild";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const watch = args.includes("--watch");
const at = args.indexOf("--vault");
const vault = at >= 0 ? args[at + 1] : undefined;
if (at >= 0 && !vault) throw new Error("--vault needs the path of a vault");

const targets = ["dist"];
if (vault) {
  if (!existsSync(join(resolve(vault), ".obsidian")))
    throw new Error(`${resolve(vault)} is not a vault: it has no .obsidian`);
  targets.push(join(resolve(vault), ".obsidian/plugins/muster-backlog"));
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

async function manifest() {
  const text = await readFile("manifest.json", "utf8");
  const { version } = JSON.parse(text);
  if (args.includes("--release")) return { text, version };
  let build = version;
  try {
    build += `+${git("rev-parse", "--short", "HEAD")}`;
    if (git("status", "--porcelain", "--", ".")) build += ".modified";
  } catch {
    build += "+local"; // Sources without their repository.
  }
  return { text: text.replace(`"${version}"`, `"${build}"`), version: build };
}

const deliver = {
  name: "deliver",
  setup(build) {
    build.onEnd(async (result) => {
      if (result.errors.length > 0) return;
      const { text, version } = await manifest();
      for (const dir of targets) {
        await mkdir(dir, { recursive: true });
        if (dir !== "dist")
          await copyFile("dist/main.js", join(dir, "main.js"));
        await copyFile("styles.css", join(dir, "styles.css"));
        await writeFile(join(dir, "manifest.json"), text);
      }
      console.log(`built ${version} into ${targets.join(" and ")}`);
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
