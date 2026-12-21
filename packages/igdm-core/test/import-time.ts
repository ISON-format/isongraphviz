// Import-time guard for `"sideEffects": false` (design 40, OD-20; audit 40-od20 F-02). An ALLOW-LIST: the code a module runs when it is
// imported (top-level statements, variable initializers, class static blocks, static field initializers, computed names, heritage clauses,
// default exports, and any callback or own function called from them) may only use the forms below. Anything else is reported, so a new form
// needs a review and an entry here. The forms read imported bindings at most; the only writes are to the module's own fresh objects and `let`s.
//   values      literals, regexes, templates, identifiers (not globalThis, window, self, global, Reflect, eval, Function, process),
//               array and object literals (no computed keys, no methods), operators other than assignment, ++, --, delete,
//               property and element reads, uncalled arrow or function expressions
//   new         Map, Set, WeakMap, WeakSet, RegExp
//   calls       Symbol("literal"); Object.entries, Object.keys, Object.fromEntries; Object.freeze of a literal, of a class declared in
//               the file, or of its .prototype; the read-only methods in READ_ONLY with arguments that are allowed values or callbacks
//               whose body is an allowed expression; a function or const arrow declared in the file whose body is an allowed expression
//   statements  imports with bindings (never `import "x"`), re-exports, types, function declarations (bodies run when called), classes
//               (identifier `extends` only, no decorators, no computed member names; a static block may only assign an arrow or function
//               expression to a `let` declared in the file), variable statements, `export default <allowed>`, `Object.freeze(...)` as
//               above, and `for (const c of [OwnClass, ...]) { Object.freeze(c.prototype); Object.freeze(c); }`
//   anywhere    no dynamic import()
import ts from "typescript";

const READ_ONLY = new Set(["map", "filter", "flatMap", "includes", "charCodeAt", "codePointAt", "slice", "indexOf", "startsWith", "endsWith", "join", "concat"]);
const CONSTRUCTORS = new Set(["Map", "Set", "WeakMap", "WeakSet", "RegExp"]);
const OBJECT_READERS = new Set(["entries", "keys", "fromEntries"]);
const FORBIDDEN_NAMES = new Set(["globalThis", "window", "self", "global", "Reflect", "eval", "Function", "process"]);

export function importTimeViolations(file: string, text: string): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  const out: string[] = [];
  const bad = (n: ts.Node, why: string): void => {
    out.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${why}: ${n.getText().replace(/\s+/g, " ").slice(0, 100)}`);
  };
  const ownClasses = new Set<string>();
  const ownLets = new Set<string>();
  const ownFns = new Map<string, ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration>();
  for (const s of sf.statements) {
    if (ts.isClassDeclaration(s) && s.name) ownClasses.add(s.name.text);
    else if (ts.isFunctionDeclaration(s) && s.name) ownFns.set(s.name.text, s);
    else if (ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) {
        if (!ts.isIdentifier(d.name)) continue;
        if (s.declarationList.flags & ts.NodeFlags.Let) ownLets.add(d.name.text);
        else if (d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))) ownFns.set(d.name.text, d.initializer);
      }
    }
  }
  const checkedFns = new Set<ts.Node>();

  const unwrap = (e: ts.Expression): ts.Expression => {
    let x = e;
    while (ts.isParenthesizedExpression(x) || ts.isAsExpression(x) || ts.isSatisfiesExpression(x) || ts.isNonNullExpression(x) || ts.isTypeAssertionExpression(x)) x = x.expression;
    return x;
  };
  const isOwnClassRef = (e: ts.Expression, classes: ReadonlySet<string>): boolean => {
    const x = unwrap(e);
    if (ts.isIdentifier(x)) return classes.has(x.text);
    return ts.isPropertyAccessExpression(x) && x.name.text === "prototype" && ts.isIdentifier(unwrap(x.expression)) && classes.has((unwrap(x.expression) as ts.Identifier).text);
  };
  /** A function whose body runs at import time (a callback, or an own function called at import): its body must be an allowed expression. */
  const calledBody = (fn: ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration, at: ts.Node): void => {
    if (checkedFns.has(fn)) return;
    checkedFns.add(fn);
    for (const p of fn.parameters) if (p.initializer) expr(p.initializer);
    if (fn.body && !ts.isBlock(fn.body)) { expr(fn.body); return; }
    const only = fn.body?.statements.length === 1 ? fn.body.statements[0] : undefined;
    if (only && ts.isReturnStatement(only) && only.expression) { expr(only.expression); return; }
    bad(at, "a function with statements runs at import time");
  };

  function expr(e: ts.Expression): void {
    const x = unwrap(e);
    if (ts.isStringLiteral(x) || ts.isNumericLiteral(x) || ts.isBigIntLiteral(x) || ts.isNoSubstitutionTemplateLiteral(x) || ts.isRegularExpressionLiteral(x)
      || x.kind === ts.SyntaxKind.TrueKeyword || x.kind === ts.SyntaxKind.FalseKeyword || x.kind === ts.SyntaxKind.NullKeyword) return;
    if (ts.isIdentifier(x)) { if (FORBIDDEN_NAMES.has(x.text)) bad(x, "names a global"); return; }
    if (ts.isTemplateExpression(x)) { for (const sp of x.templateSpans) expr(sp.expression); return; }
    if (ts.isArrayLiteralExpression(x)) { for (const el of x.elements) if (!ts.isOmittedExpression(el)) expr(ts.isSpreadElement(el) ? el.expression : el); return; }
    if (ts.isObjectLiteralExpression(x)) {
      for (const p of x.properties) {
        if (ts.isPropertyAssignment(p) && !ts.isComputedPropertyName(p.name)) expr(p.initializer);
        else if (ts.isShorthandPropertyAssignment(p)) expr(p.name);
        else if (ts.isSpreadAssignment(p)) expr(p.expression);
        else bad(p, "object member form not allowed at import time");
      }
      return;
    }
    if (ts.isArrowFunction(x) || ts.isFunctionExpression(x)) return;                                  // not called here
    if (ts.isPrefixUnaryExpression(x)) {
      if (x.operator === ts.SyntaxKind.PlusPlusToken || x.operator === ts.SyntaxKind.MinusMinusToken) bad(x, "update at import time");
      else expr(x.operand);
      return;
    }
    if (ts.isPostfixUnaryExpression(x)) { bad(x, "update at import time"); return; }
    if (ts.isTypeOfExpression(x)) { expr(x.expression); return; }
    if (ts.isBinaryExpression(x)) {
      const k = x.operatorToken.kind;
      if (k >= ts.SyntaxKind.FirstAssignment && k <= ts.SyntaxKind.LastAssignment) { bad(x, "assignment at import time"); return; }
      expr(x.left); expr(x.right);
      return;
    }
    if (ts.isConditionalExpression(x)) { expr(x.condition); expr(x.whenTrue); expr(x.whenFalse); return; }
    if (ts.isPropertyAccessExpression(x)) { expr(x.expression); return; }
    if (ts.isElementAccessExpression(x)) { expr(x.expression); expr(x.argumentExpression); return; }
    if (ts.isNewExpression(x)) {
      const c = unwrap(x.expression);
      if (ts.isIdentifier(c) && CONSTRUCTORS.has(c.text)) { for (const a of x.arguments ?? []) expr(a); return; }
      bad(x, "new of a constructor not allowed at import time");
      return;
    }
    if (ts.isCallExpression(x)) { call(x); return; }
    if (ts.isClassExpression(x)) { klass(x); return; }
    bad(x, `${ts.SyntaxKind[x.kind]} not allowed at import time`);
  }

  function call(c: ts.CallExpression): void {
    const callee = unwrap(c.expression);
    if (callee.kind === ts.SyntaxKind.ImportKeyword) return;                                           // reported by the whole-file scan
    if (ts.isIdentifier(callee) && callee.text === "Symbol" && c.arguments.length === 1 && ts.isStringLiteral(c.arguments[0]!)) return;
    if (ts.isIdentifier(callee) && ownFns.has(callee.text)) { for (const a of c.arguments) expr(a); calledBody(ownFns.get(callee.text)!, c); return; }
    if (ts.isPropertyAccessExpression(callee)) {
      const recv = unwrap(callee.expression), m = callee.name.text;
      if (ts.isIdentifier(recv) && recv.text === "Object") {
        if (OBJECT_READERS.has(m)) { for (const a of c.arguments) expr(a); return; }
        if (m === "freeze" && c.arguments.length === 1) {
          const a = unwrap(c.arguments[0]!);
          if (ts.isObjectLiteralExpression(a) || ts.isArrayLiteralExpression(a)) { expr(a); return; }
          if (isOwnClassRef(a, ownClasses)) return;
        }
        bad(c, "Object call not allowed at import time");
        return;
      }
      if (READ_ONLY.has(m) && !ts.isCallExpression(recv) && !(ts.isIdentifier(recv) && FORBIDDEN_NAMES.has(recv.text))) {
        expr(callee.expression);
        for (const a of c.arguments) {
          const u = unwrap(a);
          if (ts.isArrowFunction(u) || ts.isFunctionExpression(u)) calledBody(u, u); else expr(a);
        }
        return;
      }
    }
    bad(c, "call not allowed at import time");
  }

  function klass(k: ts.ClassLikeDeclaration): void {
    if (ts.getDecorators(k)?.length) bad(k, "class decorator");
    for (const h of k.heritageClauses ?? []) {
      if (h.token !== ts.SyntaxKind.ExtendsKeyword) continue;
      for (const t of h.types) if (!ts.isIdentifier(unwrap(t.expression))) bad(t, "extends of a non-identifier");
    }
    for (const m of k.members) {
      if (m.name && ts.isComputedPropertyName(m.name)) bad(m, "computed member name");
      if (ts.canHaveDecorators(m) && ts.getDecorators(m)?.length) bad(m, "member decorator");
      const isStatic = ts.canHaveModifiers(m) && (ts.getModifiers(m) ?? []).some((x) => x.kind === ts.SyntaxKind.StaticKeyword);
      if (ts.isPropertyDeclaration(m) && isStatic && m.initializer) expr(m.initializer);
      if (ts.isClassStaticBlockDeclaration(m)) {
        for (const s of m.body.statements) {
          const e = ts.isExpressionStatement(s) ? unwrap(s.expression) : undefined;
          const ok = e !== undefined && ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(e.left)
            && ownLets.has(e.left.text) && (ts.isArrowFunction(unwrap(e.right)) || ts.isFunctionExpression(unwrap(e.right)));
          if (!ok) bad(s, "static block statement other than `ownLet = function`");
        }
      }
    }
  }

  const freezeStatement = (s: ts.Statement, classes: ReadonlySet<string>): boolean => {
    if (!ts.isExpressionStatement(s)) return false;
    const e = unwrap(s.expression);
    if (!ts.isCallExpression(e) || e.arguments.length !== 1) return false;
    const f = unwrap(e.expression);
    return ts.isPropertyAccessExpression(f) && ts.isIdentifier(f.expression) && f.expression.text === "Object" && f.name.text === "freeze" && isOwnClassRef(e.arguments[0]!, classes);
  };

  for (const s of sf.statements) {
    if (ts.isImportDeclaration(s)) { if (!s.importClause) bad(s, "side-effect import"); continue; }
    if (ts.isExportDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) continue;
    if (ts.isFunctionDeclaration(s)) { for (const p of s.parameters) void p; continue; }                // runs when called
    if (ts.isClassDeclaration(s)) { klass(s); continue; }
    if (ts.isVariableStatement(s)) { for (const d of s.declarationList.declarations) if (d.initializer) expr(d.initializer); continue; }
    if (ts.isExportAssignment(s)) { expr(s.expression); continue; }
    if (freezeStatement(s, ownClasses)) continue;
    if (ts.isForOfStatement(s) && ts.isVariableDeclarationList(s.initializer) && s.initializer.declarations.length === 1 && ts.isIdentifier(s.initializer.declarations[0]!.name)) {
      const v = (s.initializer.declarations[0]!.name as ts.Identifier).text;
      const it = unwrap(s.expression);
      const body = ts.isBlock(s.statement) ? s.statement.statements : [s.statement];
      if (ts.isArrayLiteralExpression(it) && it.elements.every((el) => ts.isIdentifier(el) && ownClasses.has(el.text))
        && body.length > 0 && body.every((b) => freezeStatement(b, new Set([v])))) continue;
    }
    bad(s, "statement not allowed at module level");
  }
  const anywhere = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) bad(n, "dynamic import()");
    ts.forEachChild(n, anywhere);
  };
  anywhere(sf);
  return out;
}
