import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const RAIZ = join(import.meta.dir, "..");
const workflow = readFileSync(join(RAIZ, ".github/workflows/release.yml"), "utf8");
const publishScript = readFileSync(join(RAIZ, "scripts/release-publish.sh"), "utf8");
const ci = readFileSync(join(RAIZ, ".github/workflows/ci.yml"), "utf8");
const androidRelease = readFileSync(join(RAIZ, ".github/workflows/release-android.yml"), "utf8");

describe("Athena Release workflow", () => {
  test("solo publica por dispatch manual, no por cada push a main", () => {
    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).not.toContain("\n  push:\n");
    expect(workflow).toContain("cancel-in-progress: false");
  });

  test("construye antes de crear el release y nunca reemplaza tags o assets", () => {
    expect(workflow).not.toMatch(/^ {2}tag:/m);
    expect(workflow).not.toContain("git tag");
    expect(workflow).not.toContain("git push --force");
    expect(workflow).toContain("bash scripts/release-publish.sh");
    expect(publishScript).not.toContain("git tag -f");
    expect(publishScript).not.toContain("git push --force");
    expect(publishScript).not.toContain("--clobber");
    expect(publishScript).toContain("already exists");
    expect(publishScript).toContain("--draft");
    expect(publishScript).toContain("--cleanup-tag");
  });

  test("CI y build Android fijan Node 24 para las pruebas que usan node:sqlite", () => {
    for (const yml of [ci, androidRelease]) {
      expect(yml).toContain("actions/setup-node@v7");
      expect(yml).toMatch(/node-version:\s*24/);
    }
  });
});
