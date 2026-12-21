import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const FIXTURES = fileURLToPath(new URL("../../../fixtures/", import.meta.url));
export const ORACLES = join(FIXTURES, "oracles/");               // frozen IGS/1 oracles (read-only)
export const ORACLES_IGL = join(FIXTURES, "oracles-igl/");       // frozen IGL/1 corpus (read-only)
export const CORPUS = join(FIXTURES, "oracles-igl-igdm/");       // DRAFT corpus of design 40 (read-only)
export const read = (path: string): Uint8Array => new Uint8Array(readFileSync(path));
export const sha = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");
export const same = (a: Uint8Array, b: Uint8Array): boolean => Buffer.from(a).equals(Buffer.from(b));
export const text = (b: Uint8Array): string => new TextDecoder().decode(b);
export const enc = (s: string): Uint8Array => new TextEncoder().encode(s);

export const O1 = (): Uint8Array => read(join(ORACLES, "o1-basic.scene.json"));
export const E1 = (): Uint8Array => read(join(CORPUS, "scenes/E1.scene.json"));
export const S12X = (): Uint8Array => read(join(CORPUS, "scenes/S12x.scene.json"));
export const EF01 = (): Uint8Array => read(join(CORPUS, "layouts/EF01.layout.json"));
export const F01 = (): Uint8Array => read(join(ORACLES_IGL, "layouts/F01.layout.json"));
export const X01_POSITIONS = () => JSON.parse(readFileSync(join(ORACLES_IGL, "fixed/X01.positions.json"), "utf8"));
export const EX05_POSITIONS = () => JSON.parse(readFileSync(join(CORPUS, "positions/EX05.positions.json"), "utf8"));
export const CORE_CFG = { width: 900, height: 600, iterations: 170, margin: 60, seed: 42 };
export const F01_POLICY = { family: "FORCE", algorithm: "igl-force/1", config: { ...CORE_CFG } } as const;
export const FIXED_POLICY = { family: "FIXED", algorithm: "igl-fixed/1", config: {} } as const;
/** scene_sha256 of E1 (design 40 section 8.1) and of its projection, the frozen O1. */
export const E1_SHA = "f1e7b67c94cc481a6840bd7c36f658af84bbbfeea05cd89e02a22758325a305c";
export const O1_SHA = "e8a4357a01a4f47f46a18b8f1c22c15a9f8c26cb06ed6b31588cd5c11407a1dc";

/** class, code and reason of a thrown value, as the corpus states them; detail and path are not claimed. */
export function verdictOf(e: unknown, classes: { LayoutError: Function; IgsError: Function }): string {
  if (e instanceof classes.LayoutError) { const x = e as { code: string; reason?: string }; return `${x.code}/${x.reason ?? ""}`; }
  if (e instanceof classes.IgsError) { const x = e as { code: string; reason?: string }; return `IGS:${x.code}/${x.reason ?? ""}`; }
  if (e instanceof TypeError) return "TypeError";
  return `other:${String(e)}`;
}
