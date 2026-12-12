/**
 * `scripts/release-notes.mjs` decides what the public release page says, so the
 * grouping, the stripping and the fallbacks are pinned here.
 */
import { describe, expect, test } from "bun:test";
import { buildReleaseNotes } from "../scripts/release-notes.mjs";

describe("buildReleaseNotes", () => {
  test("groups commits and keeps section order", () => {
    const body = buildReleaseNotes([
      "chore(deps): bump vite (#23)",
      "fix(reader): keep the last line visible (#21)",
      "feat(teleprompter): give headings their own cadence (#20)",
      "perf(scroll): prune the front window (#19)",
    ]);

    expect(body).toBe(
      [
        "## Novedades",
        "",
        "- give headings their own cadence (#20)",
        "",
        "## Correcciones",
        "",
        "- keep the last line visible (#21)",
        "",
        "## Mejoras",
        "",
        "- prune the front window (#19)",
        "",
        "## Mantenimiento",
        "",
        "- bump vite (#23)",
        "",
      ].join("\n"),
    );
  });

  test("strips type, scope and the breaking marker, keeping the PR link", () => {
    const body = buildReleaseNotes(["feat(api)!: drop the legacy route (#12)"]);
    expect(body).toContain("- drop the legacy route (#12)");
    expect(body).not.toContain("feat(api)!");
  });

  test("omits docs, test, ci, build and style", () => {
    const body = buildReleaseNotes([
      "docs(openspec): archive the change",
      "test: pin the grouping",
      "ci: split the workflow",
      "build: bump target",
      "style: tidy imports",
    ]);
    expect(body).toBe("## Cambios\n\n- Sin cambios registrados.\n");
  });

  test("unknown or missing prefixes land in Otros, never vanish", () => {
    const body = buildReleaseNotes(["wip: half a thing", "plain subject"]);
    expect(body).toContain("## Otros");
    expect(body).toContain("- wip: half a thing");
    expect(body).toContain("- plain subject");
  });

  test("an empty range still yields a readable body", () => {
    expect(buildReleaseNotes([])).toBe("## Cambios\n\n- Sin cambios registrados.\n");
    expect(buildReleaseNotes(["", "   "])).toBe(
      "## Cambios\n\n- Sin cambios registrados.\n",
    );
  });
});
