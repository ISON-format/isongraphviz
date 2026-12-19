// Third-party V1a step (design 11.3: "a third party runs scene-core's compileScene/verifyScene"). Runs the FROZEN, BUILT
// packages/scene-core dist; reads none of its source. No V1b logic here.
//   node tools/v1a.mjs <scene-core dist/index.js> compile            -> rewrites core/CORE.tsv and core/scenes/*.scene.json
//   node tools/v1a.mjs <scene-core dist/index.js> verify <file>...    -> prints "<file>\tok|<code>/<reason>" per file
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL, fileURLToPath } from "node:url";
import { dirname, join, basename } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const [, , dist, mode, ...files] = process.argv;
const m = await import(pathToFileURL(dist).href);
const sha = (b) => createHash("sha256").update(b).digest("hex");

if (mode === "compile") {
  const srcs = [];
  for (const f of readdirSync(join(ROOT, "ext/86c463f/vectors/igdc1/targets")).sort()) srcs.push(`ext/86c463f/vectors/igdc1/targets/${f}`);
  srcs.push("ext/86c463f/vectors/igar1/inputs/other.target.ison");
  for (const o of ["o1-basic", "o2-ids-ordering", "o4-undirected"]) srcs.push(`../oracles/${o}.source.ison`);
  for (const f of readdirSync(join(ROOT, "../oracles/fixtures")).sort()) if (f.endsWith(".source.ison")) srcs.push(`../oracles/fixtures/${f}`);
  mkdirSync(join(ROOT, "core/scenes"), { recursive: true });
  const lines = ["source\tverdict\tcode\treason\tartifact_sha256\tscene_sha256\tscene"];
  for (const s of srcs) {
    const b = new Uint8Array(readFileSync(join(ROOT, s)));
    try {
      const r = await m.compileScene(b, "ison-v1");
      const name = `core/scenes/${basename(s).replace(/\.ison$/, "")}.scene.json`;
      writeFileSync(join(ROOT, name), r.sceneBytes);
      if (sha(r.sceneBytes) !== r.sceneSha256 || sha(b) !== r.artifactSha256) throw new Error("hash disagreement");
      lines.push([s, "ok", "-", "-", r.artifactSha256, r.sceneSha256, name].join("\t"));
    } catch (e) {
      if (!e.code) throw e;
      lines.push([s, "reject", e.code, e.reason ?? "-", sha(b), "-", "-"].join("\t"));
    }
  }
  writeFileSync(join(ROOT, "core/CORE.tsv"), lines.join("\n") + "\n");
  console.log(`${srcs.length} sources`);
} else if (mode === "verify") {
  for (const f of files) {
    try {
      await m.verifyScene(new Uint8Array(readFileSync(f)));
      console.log(`${f}\tok`);
    } catch (e) {
      console.log(`${f}\t${e.code}/${e.reason ?? "-"}`);
    }
  }
} else {
  throw new Error("mode must be compile or verify");
}
