/**
 * Minimal gitignore/CODEOWNERS-style matcher. Supports `*`, `**`, `?`, a leading `/` (anchored),
 * a trailing `/` (directory) and patterns without a slash matching at any depth.
 * Good enough for scanning; not a full gitignore implementation (no negation precedence).
 */
export function globToRegExp(pattern: string): RegExp {
  let p = pattern.trim();
  if (p.endsWith("/")) p = p.slice(0, -1);
  const anchored = p.startsWith("/") || p.slice(0, -1).includes("/");
  if (p.startsWith("/")) p = p.slice(1);
  let re = "";
  for (let i = 0; i < p.length; i++) {
    const c = p[i] as string;
    if (c === "*") {
      if (p[i + 1] === "*") {
        // `**/` matches zero or more directories; a trailing `**` matches everything below.
        if (p[i + 2] === "/") {
          re += "(?:.*/)?";
          i += 2;
        } else {
          re += ".*";
          i += 1;
        }
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  const prefix = anchored ? "^" : "^(?:.*/)?";
  // A pattern matching a directory also matches everything inside it.
  return new RegExp(`${prefix}${re}(?:/.*)?$`);
}

export function matchesAny(path: string, patterns: string[]): boolean {
  return patterns.some((p) => globToRegExp(p).test(path));
}

/** Reads gitignore-style lines: drops comments, blanks and negations. */
export function patternLines(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && !l.startsWith("!"));
}
