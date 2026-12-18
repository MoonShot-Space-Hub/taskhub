/**
 * Formulas for a stats template's calculated columns (owner, 2026-12-18: the Ads team's
 * campaign sheet — CPL = Amount Spent ÷ Leads, CAC, Revenue, ROAS, PNL — "let the
 * formula be customizable by the ads team"). Only numbers, column keys, + − × ÷ and
 * brackets: parsed here by hand, never run as code.
 */

type Token =
  | { t: "num"; v: number }
  | { t: "id"; v: string }
  | { t: "op"; v: "+" | "-" | "*" | "/" | "(" | ")" };

type Node =
  | { k: "num"; v: number }
  | { k: "id"; v: string }
  | { k: "neg"; a: Node }
  | { k: "bin"; op: "+" | "-" | "*" | "/"; a: Node; b: Node };

function tokenize(src: string): Token[] | null {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c) || c === ",") {
      // "1,999" reads as 1999 — commas inside numbers are only grouping.
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.,]/.test(src[j]!)) j++;
      const v = Number(src.slice(i, j).replaceAll(",", ""));
      if (!Number.isFinite(v)) return null;
      out.push({ t: "num", v });
      i = j;
      continue;
    }
    if (/[a-z_]/i.test(c)) {
      let j = i;
      while (j < src.length && /[a-z0-9_]/i.test(src[j]!)) j++;
      out.push({ t: "id", v: src.slice(i, j).toLowerCase() });
      i = j;
      continue;
    }
    const op = c === "×" || c === "x" ? "*" : c === "÷" ? "/" : c === "−" ? "-" : c;
    if ("+-*/()".includes(op)) {
      out.push({ t: "op", v: op as "+" });
      i++;
      continue;
    }
    return null;
  }
  return out;
}

/** The formula as a tree, or `null` when it isn't a valid formula. */
export function parseFormula(src: string): Node | null {
  const found = tokenize(src);
  if (!found || found.length === 0 || found.length > 200) return null;
  const tokens: Token[] = found;
  let p = 0;
  const peek = () => tokens[p];
  const isOp = (v: string) => {
    const tk = peek();
    return tk?.t === "op" && tk.v === v;
  };
  function primary(): Node | null {
    const tk = tokens[p++];
    if (!tk) return null;
    if (tk.t === "num") return { k: "num", v: tk.v };
    if (tk.t === "id") return { k: "id", v: tk.v };
    if (tk.v === "-") {
      const a = primary();
      return a && { k: "neg", a };
    }
    if (tk.v === "(") {
      const e = sum();
      if (!e || !isOp(")")) return null;
      p++;
      return e;
    }
    return null;
  }
  function product(): Node | null {
    let a = primary();
    while (a && (isOp("*") || isOp("/"))) {
      const op = (tokens[p++] as { v: "*" | "/" }).v;
      const b = primary();
      if (!b) return null;
      a = { k: "bin", op, a, b };
    }
    return a;
  }
  function sum(): Node | null {
    let a = product();
    while (a && (isOp("+") || isOp("-"))) {
      const op = (tokens[p++] as { v: "+" | "-" }).v;
      const b = product();
      if (!b) return null;
      a = { k: "bin", op, a, b };
    }
    return a;
  }
  const tree = sum();
  return tree && p === tokens.length ? tree : null;
}

/** Every column key a formula uses. */
export function formulaKeys(src: string): string[] | null {
  const tree = parseFormula(src);
  if (!tree) return null;
  const keys = new Set<string>();
  const walk = (n: Node) => {
    if (n.k === "id") keys.add(n.v);
    else if (n.k === "neg") walk(n.a);
    else if (n.k === "bin") {
      walk(n.a);
      walk(n.b);
    }
  };
  walk(tree);
  return [...keys];
}

/**
 * The formula's value. A column left blank counts as 0 (so "Paid ₹6999" with nobody
 * paid still adds up), but if every column it uses is blank, or it divides by 0, the
 * answer is `null` — shown as "—", never a made-up number.
 */
export function evaluateFormula(
  src: string,
  values: Record<string, number | null | undefined>,
): number | null {
  const tree = parseFormula(src);
  if (!tree) return null;
  let anyValue = false;
  const ev = (n: Node): number | null => {
    if (n.k === "num") return n.v;
    if (n.k === "id") {
      const v = values[n.v];
      if (typeof v === "number" && Number.isFinite(v)) {
        anyValue = true;
        return v;
      }
      return 0;
    }
    if (n.k === "neg") {
      const a = ev(n.a);
      return a === null ? null : -a;
    }
    const a = ev(n.a);
    const b = ev(n.b);
    if (a === null || b === null) return null;
    if (n.op === "+") return a + b;
    if (n.op === "-") return a - b;
    if (n.op === "*") return a * b;
    return b === 0 ? null : a / b;
  };
  const result = ev(tree);
  return anyValue && result !== null && Number.isFinite(result) ? result : null;
}
