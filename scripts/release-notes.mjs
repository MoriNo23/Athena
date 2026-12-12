// Release body from Conventional Commit subjects.
//
// Reads `git log --pretty=%s <prev-tag>..HEAD` on stdin and prints the release
// body grouped in Spanish sections. Bullets keep the commit language (house
// rule: commits are English, release page is Spanish). No dependencies: the
// release runner only needs Node.
//
// Section titles live here so the workflow stays a one-liner.

import { pathToFileURL } from "node:url";

const SECTIONS = [
  ["feat", "Novedades"],
  ["fix", "Correcciones"],
  ["perf", "Mejoras"],
  ["refactor", "Mejoras"],
  ["chore", "Mantenimiento"],
];

/** Commit types that never reach the public release page. */
const OMITTED = new Set(["docs", "test", "ci", "build", "style"]);

/** `type(scope)!: description` — the scope and the breaking `!` are dropped:
    the section already says the type, and the description is what reads. */
const SUBJECT = /^([a-z]+)(?:\([^)]*\))?!?:\s+(.+)$/;

/** Types we know. Anything else keeps its subject untouched in «Otros». */
const KNOWN = new Set([...SECTIONS.map(([t]) => t), ...OMITTED]);

/**
 * @param {readonly string[]} subjects commit subjects, one per line
 * @returns {string} markdown; never empty
 */
export function buildReleaseNotes(subjects) {
  /** @type {Map<string, string[]>} */
  const groups = new Map(SECTIONS.map(([, title]) => [title, []]));
  groups.set("Otros", []);

  for (const raw of subjects) {
    const subject = String(raw).trim();
    if (!subject) continue;
    const match = SUBJECT.exec(subject);
    if (!match || !KNOWN.has(match[1])) {
      // unknown type or no prefix: show it whole instead of losing it
      groups.get("Otros")?.push(subject);
      continue;
    }
    const [, type, body] = match;
    if (OMITTED.has(type)) continue;
    const section = SECTIONS.find(([t]) => t === type)?.[1] ?? "Otros";
    groups.get(section)?.push(body);
  }

  const lines = [];
  for (const [title, items] of groups) {
    if (items.length === 0) continue;
    lines.push(`## ${title}`, "", ...items.map((item) => `- ${item}`), "");
  }
  if (lines.length === 0) return "## Cambios\n\n- Sin cambios registrados.\n";
  return `${lines.join("\n").trimEnd()}\n`;
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const { readFileSync } = await import("node:fs");
  const input = readFileSync(0, "utf8").split(/\r?\n/);
  process.stdout.write(buildReleaseNotes(input));
}
