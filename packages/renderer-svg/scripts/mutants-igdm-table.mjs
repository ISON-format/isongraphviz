// The J table of design 43 rev 2 section 18.1 (mutants J01-J62 of fixtures/oracles-svg-igdm/MUTANTS.tsv) as exact-text patches of renderer-svg's
// src/ files, applied by scripts/mutate-igdm.mjs to a SANDBOX COPY outside the repository (never to src/ itself; production code has no switchable
// variants). A patch whose `find` text does not occur exactly `count` times makes the mutant inconclusive (a harness error, never a kill), so a
// refactoring of src/ cannot silently turn a mutant into a no-op; test/mutants-igdm-table.test.ts checks every patch against the current src/.
const P = (file, find, replace, count = 1) => ({ file, find, replace, count });
const NL = "\n";

// write.ts pieces
const NODE_TOKENS = "${hv ? roleTok(hv.nodeRole[n.index]) + emphTok(hv.nodeEmph[n.index]) : \"\"}";
const SEL_FOC = "${sel ? \" igr-selected\" : \"\"}${foc ? \" igr-focused\" : \"\"}";
const RING_LINES = "      const ring = hv?.nodeRing[n.index];" + NL + "      if (ring !== undefined) emit(`<circle class=\"igr-ring-hint igr-ringrole-${ring}\" cx=\"${X}\" cy=\"${Y}\" r=\"${RING_HINT}\"/>`);" + NL;
const SELFOC_LINES = "      if (sel) emit(`<circle class=\"igr-ring-sel\" cx=\"${X}\" cy=\"${Y}\" r=\"${RING_SEL}\"/>`);" + NL + "      if (foc) emit(`<circle class=\"igr-ring-foc\" cx=\"${X}\" cy=\"${Y}\" r=\"${RING_FOC}\"/>`);" + NL;
const LABEL_LINE = "      if (text !== undefined) emit(`<text class=\"igr-label\" x=\"${labelX(nodeSlot[n.index]!)}\" y=\"${labelY(nodeSlot[n.index]!)}\" text-anchor=\"middle\">${TEXT(text)}</text>`);" + NL;
const BADGE_LINES = "      const badge = plan.nodeBadge[n.index];" + NL + "      if (badge !== undefined) emit(`<text class=\"igr-badge\" x=\"${fmt(pos[n.index]!.x + BigInt(BADGE_DX) * E6)}\" y=\"${fmt(pos[n.index]!.y + BigInt(BADGE_DY) * E6)}\" text-anchor=\"start\">${TEXT(badge)}</text>`);" + NL;
const HULL_OPEN = "    emit('<g class=\"igr-hulls\" aria-hidden=\"true\">');" + NL;
const HULL_CALL = "hullPaths(h.groups, model.nodes.length, pos)";
const BADGE_WALK = "    const badge = hv.nodeBadge[n.index];" + NL + "    if (badge !== undefined) nodeBadge[n.index] = considerBadge(badge);" + NL + "  }" + NL;
const NO_LABELS = "  if (!labels) return { nodeText, edgeText, nodeBadge, fidelity: { labels: \"none\", edge_labels: false }, units: 0 };";
const LP_NODE = "    if (text === undefined) continue;" + NL + "    nodeSlot[n.index] = drawn.length;" + NL + "    drawn.push({ kind: \"node\", units: text.length, x: pos[n.index]!.x, y: pos[n.index]!.y + BigInt(LABEL_DY) * E6 });" + NL + "  }";
const PROBE_HINTS = "em === undefined ? undefined : hintView(em, model)";
const IGDM_CAPS = "      ...(r.svg.igdm === true ? IGDM_CAPS : {})," + NL;
const W16 = "if (!isIgdmTheme(body)) throw";

export const MUTANTS = [
  { id: "J01", desc: "the selector ignores extensions", patches: [P("enrich.ts", "return em !== undefined && em.extensions !== undefined ? em : undefined;", "return em;")] },
  { id: "J02", desc: "the selector ignores the igdm option", patches: [P("enrich.ts", "  if (!igdm) return undefined;" + NL, "")] },
  { id: "J03", desc: "root data-igr-svg stays igr-svg/1 in an enriched document", patches: [P("write.ts", "data-igr-svg=\"${hv ? SVG_IGDM_FORMAT : SVG_FORMAT}\"", "data-igr-svg=\"${SVG_FORMAT}\"")] },
  { id: "J04", desc: "the 15 theme lines omitted", patches: [P("write.ts", "    if (hv) for (const line of THEME_IGDM_LINES) emit(line);" + NL, "")] },
  { id: "J05", desc: "the hull layer omitted when it has no path", patches: [P("write.ts", HULL_OPEN, "    if (" + HULL_CALL + ".length === 0) return;" + NL + HULL_OPEN)] },
  { id: "J06", desc: "the hull layer written after the node group", patches: [P("write.ts", "  if (hv) emitHulls(hv);" + NL + "  emitNodes();" + NL, "  emitNodes();" + NL + "  if (hv) emitHulls(hv);" + NL)] },
  { id: "J07", desc: "groups of every intent drawn as hulls", patches: [P("hull.ts", "if (g === undefined || g[\"intent\"] !== \"hull\" || g[\"visibility\"] === \"hidden\") continue;", "if (g === undefined || g[\"visibility\"] === \"hidden\") continue;")] },
  { id: "J08", desc: "a hull with visibility hidden drawn", patches: [P("hull.ts", "if (g === undefined || g[\"intent\"] !== \"hull\" || g[\"visibility\"] === \"hidden\") continue;", "if (g === undefined || g[\"intent\"] !== \"hull\") continue;")] },
  { id: "J09", desc: "descendants' members ignored", patches: [P("hull.ts", "      if (depth >= MAX_DESCENT) continue;", "      continue;")] },
  { id: "J10", desc: "effectively hidden members included", patches: [P("write.ts", HULL_CALL, "hullPaths(h.groups, model.nodes.length, model.nodes.map((n) => { const m = screenMicro(vp, n.x, n.y); return { x: m.x, y: m.y }; }))")] },
  { id: "J11", desc: "collinear points kept (pop on < 0)", patches: [P("hull.ts", "<= 0n) lower.pop();", "< 0n) lower.pop();"), P("hull.ts", "<= 0n) upper.pop();", "< 0n) upper.pop();")] },
  { id: "J12", desc: "the polygon starts with the upper chain", patches: [P("hull.ts", "  for (let i = 0; i < lower.length - 1; i++) H.push(lower[i]!);" + NL + "  for (let i = 0; i < upper.length - 1; i++) H.push(upper[i]!);", "  for (let i = 0; i < upper.length - 1; i++) H.push(upper[i]!);" + NL + "  for (let i = 0; i < lower.length - 1; i++) H.push(lower[i]!);")] },
  { id: "J13", desc: "a one-point hull written M x y", patches: [P("hull.ts", "if (u.length === 1) return `M ${pt(u[0]!)} L ${pt(u[0]!)}`;", "if (u.length === 1) return `M ${pt(u[0]!)}`;")] },
  { id: "J14", desc: "z omitted for three or more points", patches: [P("hull.ts", "  return d + \" z\";", "  return d;")] },
  { id: "J15", desc: "hull points in layout thousandths instead of screen micro-pixels", patches: [P("write.ts", HULL_CALL, "hullPaths(h.groups, model.nodes.length, pos.map((p, i) => (p === undefined ? undefined : { x: BigInt(model.nodes[i]!.x), y: BigInt(model.nodes[i]!.y) })))")] },
  { id: "J16", desc: "igr-role-neutral emitted", patches: [P("enrich.ts", "v.nodeRole.push(token(h?.[\"role\"], ROLE9));", "v.nodeRole.push(token(h?.[\"role\"], ROLE10));"), P("enrich.ts", "v.edgeRole.push(token(h?.[\"role\"], ROLE9));", "v.edgeRole.push(token(h?.[\"role\"], ROLE10));")] },
  { id: "J17", desc: "hints read from modelSceneBytes instead of enrichmentOf (an x- token reaches class)", patches: [
    P("enrich.ts", "import { EMPH3, ROLE10, ROLE9 } from \"./constants.js\";", "import { EMPH3, ROLE10, ROLE9 } from \"./constants.js\";" + NL + "import { modelSceneBytes as kSceneBytes } from \"isongraph-visualize-renderer-core\";" + NL + "import { utf8Decode as kDecode } from \"./ids.js\";"),
    P("enrich.ts", "v.nodeRole.push(token(h?.[\"role\"], ROLE9));", "v.nodeRole.push((JSON.parse(kDecode(kSceneBytes(model))!) as { nodes: { role?: string }[] }).nodes[i]?.role);")] },
  { id: "J18", desc: "igr-emph-none emitted", patches: [P("enrich.ts", "v.nodeEmph.push(token(h?.[\"emphasis\"], EMPH3));", "v.nodeEmph.push(typeof h?.[\"emphasis\"] === \"string\" ? (h[\"emphasis\"] as string) : undefined);")] },
  { id: "J19", desc: "emphasis token before role token", patches: [P("write.ts", "roleTok(hv.nodeRole[n.index]) + emphTok(hv.nodeEmph[n.index])", "emphTok(hv.nodeEmph[n.index]) + roleTok(hv.nodeRole[n.index])")] },
  { id: "J20", desc: "role token after igr-selected/igr-focused", patches: [P("write.ts", NODE_TOKENS + SEL_FOC, SEL_FOC + NODE_TOKENS)] },
  { id: "J21", desc: "hint ring after the selection and focus rings", patches: [P("write.ts", RING_LINES + SELFOC_LINES, SELFOC_LINES + RING_LINES)] },
  { id: "J22", desc: "hint ring radius 21", patches: [P("constants.ts", "export const RING_HINT = 22;", "export const RING_HINT = 21;")] },
  { id: "J23", desc: "a neutral ring not drawn", patches: [P("enrich.ts", "v.nodeRing.push(token(h?.[\"ring\"], ROLE10));", "v.nodeRing.push(token(h?.[\"ring\"], ROLE9));")] },
  { id: "J24", desc: "badge at Y + 18", patches: [P("write.ts", "fmt(pos[n.index]!.y + BigInt(BADGE_DY) * E6)", "fmt(pos[n.index]!.y - BigInt(BADGE_DY) * E6)")] },
  { id: "J25", desc: "badges placed by LP/1 as labels (a node label of the badge's length at the badge anchor, right after its node's label; drawn at the placed offset)", patches: [
    P("write.ts", "  const drawn: { kind: \"node\" | \"edge\"; units: number; x: bigint; y: bigint }[] = [];", "  const drawn: { kind: \"node\" | \"edge\"; units: number; x: bigint; y: bigint }[] = [];" + NL + "  const kBadgeSlot = new Int32Array(model.nodes.length).fill(-1);"),
    P("write.ts", LP_NODE, "    if (text !== undefined) { nodeSlot[n.index] = drawn.length; drawn.push({ kind: \"node\", units: text.length, x: pos[n.index]!.x, y: pos[n.index]!.y + BigInt(LABEL_DY) * E6 }); }" + NL + "    const kb = plan.nodeBadge[n.index];" + NL + "    if (kb !== undefined) { kBadgeSlot[n.index] = drawn.length; drawn.push({ kind: \"node\", units: kb.length, x: pos[n.index]!.x + BigInt(BADGE_DX) * E6, y: pos[n.index]!.y + BigInt(BADGE_DY) * E6 }); }" + NL + "  }"),
    P("write.ts", "x=\"${fmt(pos[n.index]!.x + BigInt(BADGE_DX) * E6)}\" y=\"${fmt(pos[n.index]!.y + BigInt(BADGE_DY) * E6)}\"", "x=\"${labelX(kBadgeSlot[n.index]!)}\" y=\"${labelY(kBadgeSlot[n.index]!)}\"")] },
  { id: "J26", desc: "badges given to LP/1 as node obstacles (a node box centred on the badge anchor)", patches: [P("write.ts", "  for (const n of model.nodes) if (vis.nodes[n.index]) obstacles.push({ cx: pos[n.index]!.x, cy: pos[n.index]!.y });" + NL, "  for (const n of model.nodes) if (vis.nodes[n.index]) obstacles.push({ cx: pos[n.index]!.x, cy: pos[n.index]!.y });" + NL + "  for (const n of model.nodes) if (plan.nodeBadge[n.index] !== undefined) obstacles.push({ cx: pos[n.index]!.x + BigInt(BADGE_DX) * E6, cy: pos[n.index]!.y + BigInt(BADGE_DY) * E6 });" + NL)] },
  { id: "J27", desc: "badges not counted in the budget", patches: [P("write.ts", "    units += b.length;" + NL + "    return b;", "    return b;")] },
  { id: "J28", desc: "badges walked after all node labels", patches: [P("write.ts", BADGE_WALK, "  }" + NL + "  if (hv !== undefined) for (const n of model.nodes) {" + NL + "    if (!nodeVisible[n.index]) continue;" + NL + BADGE_WALK)] },
  { id: "J29", desc: "badge text through dl (truncated)", patches: [P("write.ts", "    const b = xs(badge);", "    const b = dl(badge);")] },
  { id: "J30", desc: "node display_label ignored", patches: [P("write.ts", "consider(hv.nodeLabel[n.index] ?? n.label)", "consider(n.label)")] },
  { id: "J31", desc: "aria-label/<title> from display_label", patches: [P("write.ts", "const name = `${n.category} ${n.label}`;", "const name = `${n.category} ${hv?.nodeLabel[n.index] ?? n.label}`;")] },
  { id: "J32", desc: "edge display_label ignored", patches: [P("write.ts", "consider(hv?.edgeLabel[e.index] ?? e.label)", "consider(e.label)")] },
  { id: "J33", desc: "edge <desc> from display labels", patches: [P("write.ts", "emit(`<desc>${TEXT(`${model.nodes[e.src]!.label} ${e.ref.rel} ${model.nodes[e.tgt]!.label}`)}</desc>`);", "emit(`<desc>${TEXT(`${hv?.nodeLabel[e.src] ?? model.nodes[e.src]!.label} ${e.ref.rel} ${hv?.nodeLabel[e.tgt] ?? model.nodes[e.tgt]!.label}`)}</desc>`);")] },
  { id: "J34", desc: "LP/1 units from the core label", patches: [P("write.ts", "drawn.push({ kind: \"node\", units: text.length,", "drawn.push({ kind: \"node\", units: dl(n.label).length,"), P("write.ts", "drawn.push({ kind: \"edge\", units: text.length,", "drawn.push({ kind: \"edge\", units: dl(e.label).length,")] },
  { id: "J35", desc: "fidelity.labels judged against the core label", patches: [P("write.ts", "    nodeText[n.index] = consider(hv.nodeLabel[n.index] ?? n.label);" + NL, "    nodeText[n.index] = consider(hv.nodeLabel[n.index] ?? n.label);" + NL + "    if (hv.nodeLabel[n.index] !== undefined && dl(n.label) !== flatLabel(n.label)) elided = true;" + NL)] },
  { id: "J36", desc: "x-igdm.* missing from the igdm manifest", patches: [P("renderer.ts", IGDM_CAPS, "")] },
  { id: "J37", desc: "x-igdm.* declared without igdm", patches: [P("renderer.ts", IGDM_CAPS, "      ...IGDM_CAPS," + NL)] },
  { id: "J38", desc: "the renderers compose createHeadlessRenderer (default state initialState)", patches: [P("renderer.ts", "import { createEnrichedHeadlessRenderer } from \"isongraph-visualize-renderer-core/headless-enriched\";", "import { createHeadlessRenderer as createEnrichedHeadlessRenderer } from \"isongraph-visualize-renderer-core/headless\";")] },
  { id: "J39", desc: "the renderer ignores an explicit initial", patches: [P("renderer.ts", "const p = inner.loadScene(model, initial);", "const p = inner.loadScene(model);")] },
  { id: "J40", desc: "igdm not validated (any truthy value accepted)", patches: [P("options.ts", "case \"igdm\": out.igdm = flag(v, path); break;", "case \"igdm\": out.igdm = Boolean(v); break;")] },
  { id: "J41", desc: "igdm validated after maxSvgBytes", patches: [P("options.ts", "const KEYS = [\"edgeLabels\", \"idPrefix\", \"igdm\", \"labels\", \"maxDrawnLabelUnits\", \"maxSvgBytes\", \"style\", \"xmlDeclaration\"] as const;", "const KEYS = [\"edgeLabels\", \"idPrefix\", \"labels\", \"maxDrawnLabelUnits\", \"maxSvgBytes\", \"igdm\", \"style\", \"xmlDeclaration\"] as const;")] },
  { id: "J42", desc: "labels: false keeps badges", patches: [P("write.ts", NO_LABELS, "  if (!labels && hv !== undefined) for (const n of model.nodes) if (nodeVisible[n.index] && hv.nodeBadge[n.index] !== undefined) nodeBadge[n.index] = xs(hv.nodeBadge[n.index]!);" + NL + NO_LABELS)] },
  { id: "J43", desc: "edgeLabels: false drops badges", patches: [P("write.ts", "    if (badge !== undefined) nodeBadge[n.index] = considerBadge(badge);", "    if (badge !== undefined && edgeLabels) nodeBadge[n.index] = considerBadge(badge);")] },
  { id: "J44", desc: "hull layer without aria-hidden", patches: [P("write.ts", HULL_OPEN, "    emit('<g class=\"igr-hulls\">');" + NL)] },
  { id: "J45", desc: "no emphasis token on edges", patches: [P("write.ts", "roleTok(hv.edgeRole[e.index]) + emphTok(hv.edgeEmph[e.index])", "roleTok(hv.edgeRole[e.index])")] },
  { id: "J46", desc: "badge without xs (U+FFFF kept)", patches: [P("write.ts", "    const b = xs(badge);", "    const b = badge;"), P("write.ts", "text-anchor=\"start\">${TEXT(badge)}</text>`);", "text-anchor=\"start\">${badge.replace(/&/g, \"&amp;\").replace(/</g, \"&lt;\").replace(/>/g, \"&gt;\")}</text>`);")] },
  { id: "J47", desc: "badge without TEXT escaping", patches: [P("write.ts", "text-anchor=\"start\">${TEXT(badge)}</text>`);", "text-anchor=\"start\">${badge}</text>`);")] },
  { id: "J48", desc: "readSvgIgdm accepts an unknown role token", patches: [P("read.ts", "if (ROLE9.indexOf(role) < 0) throw consistency(\"W13\", \"unknown role token\");", "void ROLE9;")] },
  { id: "J49", desc: "readSvgIgdm skips the hint-ring centre check", patches: [P("read.ts", "    if (ring !== undefined && (ring.cx !== shape[0] || ring.cy !== shape[1])) throw consistency(\"W14\", \"the hint ring must share the shape's centre\");" + NL, "")] },
  { id: "J50", desc: "readSvgIgdm accepts a badge before the label", patches: [P("read.ts", "    if (t2.name === \"text\" && !isBadge(t2)) {", "    if (isBadge(t2)) { badge = readBadge(t2); t2 = nextTag(\"<text> or </g>\"); }" + NL + "    if (t2.name === \"text\" && !isBadge(t2)) {")] },
  { id: "J51", desc: "readSvgIgdm accepts the 19-line style body", patches: [P("read.ts", W16, "if (!isIgdmTheme(body) && !(body.length === THEME_LINES.length && body.every((b, i) => b === THEME_LINES[i]))) throw")] },
  { id: "J52", desc: "readSvgIgdm accepts a curve in a hull (the edge path grammar)", patches: [P("read.ts", "      checkHullD(hd, h.n);", "      checkD(hd, h.n);")] },
  { id: "J53", desc: "readSvg accepts an igr-svg-igdm/1 document", patches: [P("read.ts", "  return readDocument(svg, limits, false) as SvgReadout;", "  return readDocument(svg, limits, typeof svg === \"string\" && svg.includes('data-igr-svg=\"igr-svg-igdm/1\"')) as SvgReadout;")] },
  { id: "J54", desc: "src/enrich.ts imports from ./enriched", patches: [P("enrich.ts", "import { enrichmentOf } from \"isongraph-visualize-renderer-core/enrichment\";", "import { enrichmentOf } from \"isongraph-visualize-renderer-core/enriched\";")] },
  { id: "J55", desc: "the DOM adapter writes the verification label inside the mounted SVG", patches: [P("dom/index.ts", "      host.insertBefore(provenance, status ?? null);", "      mounted!.appendChild(provenance);")] },
  { id: "J56", desc: "probe()'s label pass ignores badges", patches: [P("renderer.ts", PROBE_HINTS, "em === undefined ? undefined : { ...hintView(em, model), nodeBadge: [] }")] },
  { id: "J57", desc: "probe()'s label pass ignores display_label", patches: [P("renderer.ts", PROBE_HINTS, "em === undefined ? undefined : { ...hintView(em, model), nodeLabel: [], edgeLabel: [] }")] },
  { id: "J58", desc: "resolveRendererOptions drops igdm when it rebuilds the resolved svg object", patches: [P("renderer.ts", "  if (svg.igdm) outSvg.igdm = true;", "  void svg.igdm;")] },
  { id: "J59", desc: "the 15 theme lines written under style: false", patches: [P("write.ts", "    if (hv) for (const line of THEME_IGDM_LINES) emit(line);" + NL + "    emit(\"</style>\");" + NL + "  }", "    if (hv) for (const line of THEME_IGDM_LINES) emit(line);" + NL + "    emit(\"</style>\");" + NL + "  } else if (hv) for (const line of THEME_IGDM_LINES) emit(line);")] },
  { id: "J60", desc: "the writer puts the badge before the label", patches: [P("write.ts", LABEL_LINE + BADGE_LINES, BADGE_LINES + LABEL_LINE)] },
  { id: "J61", desc: "the provenance element shown for a non-enriched model or with igdm off", patches: [P("dom/index.ts", "const shown = svgOptions.igdm === true && mounted !== undefined && mountedModel !== undefined && hintsOf(mountedModel, true) !== undefined;", "const shown = mounted !== undefined; void hintsOf;")] },
  { id: "J62", desc: "loadScene does not clear the verification binding", patches: [P("dom/index.ts", "      binding = undefined; // design 43 section 12: every loadScene call clears the verification binding, at the call" + NL, "")] },
];
