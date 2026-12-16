import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Guards in .github/workflows/weekly-eval.yml that must not disappear quietly in a later edit.
const workflow = readFileSync(path.resolve(__dirname, "../../../.github/workflows/weekly-eval.yml"), "utf8");

/** The text of one job: from "  <name>:" to the next job at the same indentation. */
function job(name: string): string {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  expect(start, `job ${name}`).toBeGreaterThan(-1);
  const rest = workflow.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z][a-z-]*:\n/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

describe("weekly evaluation workflow", () => {
  it("publishes only figures from the cleared phishing source, checked before the push", () => {
    const publish = job("publish");
    expect(publish).toContain("EVAL_PUBLISH_SOURCE: ${{ vars.EVAL_PUBLISH_SOURCE }}");
    const check = publish.indexOf('npx tsx scripts/check-eval-result.mts --publish-source "$EVAL_PUBLISH_SOURCE" in/summary.json');
    const push = publish.indexOf("git push -q origin HEAD:refs/heads/eval-data");
    expect(check).toBeGreaterThan(-1);
    expect(push).toBeGreaterThan(check);
    expect(publish).not.toMatch(/push[^\n]*\|\|\s*true/);
  });

  it("publishes only after the rows are stored privately, and only from main", () => {
    const publish = job("publish");
    expect(publish).toContain("needs: [measure, store-private]");
    expect(publish).toContain("needs.store-private.result == 'success'");
    expect(publish).toContain("github.ref == 'refs/heads/main'");
  });

  it("keeps secrets and write rights out of the job that opens the phishing links", () => {
    const measure = job("measure");
    expect(measure).not.toMatch(/secrets\./);
    expect(measure).toContain("persist-credentials: false");
    expect(workflow).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(measure).toContain("rm out/rows.json");
    expect(measure).toContain("retention-days: 1");
  });

  it("gives the secrets only to jobs on main, each in its own environment", () => {
    const store = job("store-private");
    expect(store).toContain("github.ref == 'refs/heads/main'");
    expect(store).toMatch(/\n {4}environment: privat\n/);
    expect(job("publish")).toMatch(/\n {4}environment: datenzweige\n/);
    // Secrets appear only in the jobs with an environment.
    expect(job("measure")).not.toMatch(/environment:/);
  });

  it("checks out the deploy key only after installing and checking", () => {
    const publish = job("publish");
    const install = publish.indexOf("- run: npm ci");
    const check = publish.indexOf("check-eval-result.mts");
    const key = publish.indexOf("ssh-key: ${{ secrets.EVAL_DATA_DEPLOY_KEY }}");
    expect(install).toBeGreaterThan(-1);
    expect(key).toBeGreaterThan(install);
    expect(key).toBeGreaterThan(check);
    // The first checkout of publish persists no credentials.
    expect(publish.slice(0, install)).toContain("persist-credentials: false");
  });

  it("removes the key and the decrypted rows also after a failure", () => {
    const store = job("store-private");
    expect(store).toMatch(/trap 'rm -f "\$RUNNER_TEMP\/age\.key"/);
    expect(store).toMatch(/- name: Remove the decrypted rows\n\s+if: always\(\)/);
  });
});
