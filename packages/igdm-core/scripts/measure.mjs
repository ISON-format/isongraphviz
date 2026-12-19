// scripts/measure.mjs — the measurement design 39 section 12 asks for before any limit default is called supported (audit F-09): time and peak
// memory of readHintSet and consume on hint documents of about 1, 8 and 64 MiB (node rows), and of one long bare label token, in Node.
// Each point runs in its own child process (fresh heap; --max-old-space-size=8192) against the BUILT dist. Not part of npm test or CI.
// Usage: node scripts/measure.mjs [MiB ...]        (default 1 8 64)
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

const pkg = fileURLToPath(new URL("..", import.meta.url));
if (process.argv[2] === "--child") {
  const [, , , kind, mib] = process.argv;
  const api = await import(pathToFileURL(join(pkg, "dist", "index.js")).href);
  const { dumpsCanonical } = await import(pathToFileURL(join(pkg, "dist", "ison", "write.js")).href);
  const { loads } = await import(pathToFileURL(join(pkg, "dist", "ison", "parse.js")).href);
  const target = Number(mib) * 1024 * 1024;
  let src, hints;
  if (kind === "token") {
    src = new TextEncoder().encode("nodes.n\nid\n1");
    const d = loads(`meta.igdc\naddress_scheme consumption_spec igdm_payload_sha256 target_artifact_sha256 target_directed target_multigraph target_serialization_profile\nigs-addr/1 IGDC/1 ${"a".repeat(64)} ${createHash("sha256").update(src).digest("hex")} "true" "false" ison-v1\n\nmeta.layout\ndirection family family_x stability\nnull null null null\n\ntable.edges\na11y_text direction_display emphasis focusable label lod_min ordinal pattern_role pattern_role_x relation role role_x selectable source_id source_type target_id target_type temporal_order temporal_state visibility\n\ntable.groups\na11y_text collapsed group_id intent label lod_min parent_group_id role role_x visibility\n\ntable.members\ngroup_id node_id node_type\n\ntable.nodes\na11y_role a11y_role_x a11y_text badge drilldown emphasis expandable focusable label layout_anchor layout_rank lod_min magnitude node_id node_type ring ring_x role role_x selectable shape_role shape_role_x temporal_order temporal_state visibility`);
    const nodes = d.blocks.find((b) => b.name === "nodes");
    const row = new Map(nodes.fields.map((f) => [f, { t: "null" }]));
    row.set("node_id", { t: "str", v: "i:1" }); row.set("node_type", { t: "str", v: "n" }); row.set("label", { t: "str", v: "x".repeat(target - 4096) });   // the document stays under the size asked for
    nodes.rows.push(row);
    hints = new TextEncoder().encode(dumpsCanonical(d));
  } else {
    const perRow = 176;                                                       // rows are 167 to 172 bytes: n rows stay under the size asked for
    const n = Math.max(1, Math.floor(target / perRow));
    src = new TextEncoder().encode("nodes.n\nid\n" + Array.from({ length: n }, (_, i) => String(i + 1)).join("\n"));
    const head = `meta.igdc\naddress_scheme consumption_spec igdm_payload_sha256 target_artifact_sha256 target_directed target_multigraph target_serialization_profile\nigs-addr/1 IGDC/1 ${"a".repeat(64)} ${createHash("sha256").update(src).digest("hex")} "true" "false" ison-v1\n\nmeta.layout\ndirection family family_x stability\nnull null null null\n\ntable.edges\na11y_text direction_display emphasis focusable label lod_min ordinal pattern_role pattern_role_x relation role role_x selectable source_id source_type target_id target_type temporal_order temporal_state visibility\n\ntable.groups\na11y_text collapsed group_id intent label lod_min parent_group_id role role_x visibility\n\ntable.members\ngroup_id node_id node_type\n\ntable.nodes\na11y_role a11y_role_x a11y_text badge drilldown emphasis expandable focusable label layout_anchor layout_rank lod_min magnitude node_id node_type ring ring_x role role_x selectable shape_role shape_role_x temporal_order temporal_state visibility`;
    // rows in canonical order: a11y_role null, a11y_text varies and is zero-padded so text order is row order
    const rows = [];
    for (let i = 1; i <= n; i++) rows.push(`null null "Order ${String(i).padStart(9, "0")} accessible text" null null high null "true" "Order #${i}" null null 1 null i:${i} n null null active null "true" null null null null visible`);
    hints = new TextEncoder().encode(head + "\n" + rows.join("\n"));
  }
  const consumer = api.createIgdmConsumer({ pins: api.DeliveryPins.of(), policy: new api.TrustPolicy({ verifiers: [], coreCommits: [], profiles: [] }), presentation: "allow-unverified" });
  let t0 = performance.now();
  let read;
  try { api.readHintSet(hints); read = (performance.now() - t0).toFixed(0) + " ms"; } catch (e) { read = `${e.code ?? e.name} ${e.step ?? ""} ${e.field ?? e.message}`.slice(0, 80); }
  t0 = performance.now();
  let cons;
  try { const c = await consumer.consume(src, "ison-v1", { hints }); cons = `${(performance.now() - t0).toFixed(0)} ms (${c.status}${c.status === "refused" ? ` ${c.error.code} ${c.error.step}` : ""})`; }
  catch (e) { cons = `${e.code ?? e.name} ${e.reason ?? e.message}`.slice(0, 80); }
  console.log(JSON.stringify({ kind, bytes: hints.length, readHintSet: read, consume: cons, maxRssMiB: Math.round(process.resourceUsage().maxRSS / 1024) }));
  process.exit(0);
}
const sizes = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ["1", "8", "64"];
console.log(`node ${process.version}, ${process.platform} ${process.arch}`);
for (const kind of ["rows", "token"]) for (const mib of sizes) {
  const r = spawnSync(process.execPath, ["--max-old-space-size=8192", fileURLToPath(import.meta.url), "--child", kind, mib], { encoding: "utf8", timeout: 1_800_000 });
  console.log(`${kind} ${mib} MiB: ${(r.stdout || "").trim() || `exit ${r.status} ${r.signal ?? ""} ${(r.stderr || "").split("\n").filter(Boolean).slice(-1)[0] ?? ""}`}`);
}
