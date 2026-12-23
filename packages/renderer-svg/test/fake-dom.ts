// A MINIMAL FAKE DOM in Node for the step-3 adapter tests (T-06, T-09, T-12): a copy of the one in test/dom.test.ts (which keeps its own copy:
// existing tests are not edited, design 43 section 19 item 5), exported. Not a browser; it parses the writer's one-tag-per-line grammar.
export class FakeNode {
  nodeType = 1;
  parentNode: FakeNode | null = null;
  children: FakeNode[] = [];
  attrs = new Map<string, string>();
  listeners = new Map<string, ((e: unknown) => void)[]>();
  style = { cursor: "" };
  textContent = "";
  namespaceURI = "http://www.w3.org/2000/svg";
  rect = { left: 0, top: 0, width: 900, height: 600 };
  constructor(public ownerDocument: FakeDoc, public tag: string) {}
  get childNodes(): FakeNode[] { return this.children; }
  appendChild(n: FakeNode): FakeNode { n.parentNode?.removeChild(n); n.parentNode = this; this.children.push(n); return n; }
  removeChild(n: FakeNode): FakeNode { this.children = this.children.filter((c) => c !== n); n.parentNode = null; return n; }
  insertBefore(n: FakeNode, ref: FakeNode | null): FakeNode { n.parentNode?.removeChild(n); n.parentNode = this; const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(n); else this.children.splice(i, 0, n); return n; }
  replaceChild(n: FakeNode, old: FakeNode): FakeNode { const i = this.children.indexOf(old); this.children[i] = n; n.parentNode = this; old.parentNode = null; return old; }
  setAttribute(k: string, v: string): void { this.attrs.set(k, v); }
  getAttribute(k: string): string | null { return this.attrs.get(k) ?? null; }
  contains(n: FakeNode | null): boolean { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  all(): FakeNode[] { return this.children.flatMap((c) => [c, ...c.all()]); }
  closest(sel: string): FakeNode | null {
    const want = sel.split(",").map((s) => s.trim().replace(/^g\./, ""));
    for (let x: FakeNode | null = this; x; x = x.parentNode) if (x.tag === "g" && want.some((w) => (x!.attrs.get("class") ?? "").split(" ").includes(w))) return x;
    return null;
  }
  querySelectorAll(_sel: string): FakeNode[] { return this.all().filter((n) => n.attrs.has("id")); }
  getElementsByTagName(t: string): FakeNode[] { return this.all().filter((n) => n.tag === t); }
  addEventListener(t: string, f: (e: unknown) => void): void { const l = this.listeners.get(t) ?? []; l.push(f); this.listeners.set(t, l); }
  removeEventListener(t: string, f: (e: unknown) => void): void { this.listeners.set(t, (this.listeners.get(t) ?? []).filter((x) => x !== f)); }
  fire(t: string, ev: Record<string, unknown>): void { for (const f of this.listeners.get(t) ?? []) f(ev); }
  getBoundingClientRect(): { left: number; top: number; width: number; height: number } { return this.rect; }
  focus(): void { this.ownerDocument.activeElement = this; }
  texts: string[] = [];
}
export class FakeDoc {
  activeElement: FakeNode | null = null;
  body = new FakeNode(this, "body");
  malformed = false;
  defaultView = { DOMParser: class { constructor() { /* bound below */ } } as unknown };
  constructor() {
    const doc = this;
    this.defaultView = { DOMParser: class { parseFromString(text: string): { documentElement: FakeNode; getElementsByTagName(t: string): FakeNode[] } { return doc.parse(text); } } };
  }
  createElement(t: string): FakeNode { return new FakeNode(this, t); }
  getElementById(id: string): FakeNode | null { return this.body.all().find((n) => n.attrs.get("id") === id) ?? null; }
  importNode(n: FakeNode): FakeNode { return n; }
  /** Parses the writer's line grammar into a tree (one tag per line). */
  parse(text: string): { documentElement: FakeNode; getElementsByTagName(t: string): FakeNode[] } {
    const root = this.createElement("svg");
    if (this.malformed) { root.namespaceURI = "x"; const err = this.createElement("parsererror"); root.appendChild(err); return { documentElement: root, getElementsByTagName: (t) => (t === "parsererror" ? [err] : []) }; }
    const stack: FakeNode[] = [];
    for (const line of text.split("\n")) {
      if (line === "" || line.startsWith("<?")) continue;
      const close = /^<\/(\w+)>$/.exec(line);
      if (close) { stack.pop(); continue; }
      const m = /^<(\w+)((?: [\w:-]+="[^"]*")*)(\/?)>(.*)$/.exec(line);
      if (!m) continue;
      const n = m[1] === "svg" ? root : this.createElement(m[1]!);
      for (const a of m[2]!.matchAll(/ ([\w:-]+)="([^"]*)"/g)) n.setAttribute(a[1]!, a[2]!);
      if (stack.length > 0 && n !== root) stack[stack.length - 1]!.appendChild(n);
      const inline = m[4]!;
      if (m[3] === "/") continue;
      if (inline.includes("</")) { n.textContent = inline.slice(0, inline.indexOf("</")); continue; }
      if (inline === "" && m[1] !== "defs" && m[1] !== "style") stack.push(n);
      else if (m[1] === "style") stack.push(n);
    }
    return { documentElement: root, getElementsByTagName: () => [] };
  }
}

export const env = (host: unknown, extra: Record<string, unknown> = {}) => ({ host, size: { width: 900, height: 600 }, reducedMotion: false, ...extra }) as never;
