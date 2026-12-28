import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const RAIZ = join(import.meta.dir, "..");
const workflow = readFileSync(join(RAIZ, ".github/workflows/release.yml"), "utf8");

describe("Athena Release workflow", () => {
  test("solo publica por dispatch manual, no por cada push a main", () => {
    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).not.toContain("\n  push:\n");
    expect(workflow).toContain("cancel-in-progress: false");
  });

  test("no mueve tags ni reemplaza releases o artefactos existentes", () => {
    expect(workflow).not.toContain("git tag -f");
    expect(workflow).not.toContain("git push --force");
    expect(workflow).not.toContain("--clobber");
    expect(workflow).not.toContain("gh release edit");
    expect(workflow).toContain("already exists");
  });
});
