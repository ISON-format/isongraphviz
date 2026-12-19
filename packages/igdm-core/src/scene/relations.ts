// packages/igdm-core/src/scene/relations.ts — IGDM/1's relation rules over groups and memberships (design 39 section 6.4, B4, section 6.11
// step 5). Ancestry over `parent` links whatever the intent in between; reachability counts a descendant with members at any depth (A-14).
// Walks are iterative. Callers have already refused unknown parents and cycles.

export interface RelGroup { id: string; intent: string; parent: string | null }
/** A membership; `node` is any key identifying the node (typed). Memberships are walked in the order given (IGDM's key order). */
export interface RelMembership { gid: string; node: string }
export type RelationViolation =
  | { reason: "COLLAPSE_EXCLUSIVITY" | "HIERARCHY_CHAIN"; membership: RelMembership }
  | { reason: "UNREACHABLE_GROUP"; group: string };

/** Groups must be given in group_id byte order (reachability is reported at the first unreachable group in that order). */
export function relationViolation(groups: readonly RelGroup[], memberships: readonly RelMembership[]): RelationViolation | null {
  const byId = new Map(groups.map((g) => [g.id, g]));
  const parentOf = (id: string): string | null => { const p = byId.get(id)?.parent ?? null; return p !== null && byId.has(p) ? p : null; };
  const isAncestorOrSelf = (a: string, b: string): boolean => {
    for (let cur: string | null = b; cur !== null; cur = parentOf(cur)) if (cur === a) return true;
    return false;
  };
  const byNode = new Map<string, RelMembership[]>();
  for (const m of memberships) { const l = byNode.get(m.node); if (l) l.push(m); else byNode.set(m.node, [m]); }
  for (const ms of byNode.values()) {
    const excl = ms.filter((m) => { const g = byId.get(m.gid); return g !== undefined && (g.intent === "collapse" || g.intent === "aggregate"); });
    if (excl.length > 1) return { reason: "COLLAPSE_EXCLUSIVITY", membership: excl[1]! };
    let deepest: string | null = null;                         // the deepest hierarchy group seen; fail at the first one comparable with neither
    for (const m of ms) {
      const g = byId.get(m.gid);
      if (g === undefined || g.intent !== "hierarchy") continue;
      if (deepest === null || isAncestorOrSelf(m.gid, deepest)) deepest = deepest ?? m.gid;
      else if (isAncestorOrSelf(deepest, m.gid)) deepest = m.gid;
      else return { reason: "HIERARCHY_CHAIN", membership: m };
    }
  }
  const reachable = new Set<string>();
  for (const m of memberships) {
    for (let cur: string | null = byId.has(m.gid) ? m.gid : null; cur !== null && !reachable.has(cur); cur = parentOf(cur)) reachable.add(cur);
  }
  for (const g of groups) if (!reachable.has(g.id)) return { reason: "UNREACHABLE_GROUP", group: g.id };
  return null;
}
