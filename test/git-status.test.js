import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parsePorcelainZ } from "../src/git/executor.js";

const CLI = fileURLToPath(new URL("../bin/cli.js", import.meta.url));
const hasGit = spawnSync("git", ["--version"]).status === 0;
const git = (cwd, ...args) => spawnSync("git", args, { cwd, encoding: "utf8" });

test("parsePorcelainZ reads plain, untracked and renamed entries", () => {
  const out = " M src/a.js\0?? my file.txt\0R  new.js\0old.js\0";
  assert.deepEqual(parsePorcelainZ(out), [
    { x: " ", y: "M", path: "src/a.js", origPath: null },
    { x: "?", y: "?", path: "my file.txt", origPath: null },
    { x: "R", y: " ", path: "new.js", origPath: "old.js" }
  ]);
  assert.deepEqual(parsePorcelainZ(""), []);
});

test("--files accepts renamed paths and paths with spaces", { skip: !hasGit && "git not installed" }, (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "gitsmith-status-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  git(dir, "init", "-q");
  git(dir, "config", "user.email", "dev@example.com");
  git(dir, "config", "user.name", "dev");
  spawnSync(process.execPath, [CLI, "init"], { cwd: dir });
  writeFileSync(path.join(dir, "a.txt"), "a\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "init");
  git(dir, "mv", "a.txt", "b.txt");
  writeFileSync(path.join(dir, "my file.txt"), "x\n");

  const run = (file) =>
    JSON.parse(
      spawnSync(process.execPath, [CLI, "-t", "chore", "-s", "config", "-m", "move files", "--files", file, "--dry-run", "--json"], {
        cwd: dir,
        encoding: "utf8"
      }).stdout
    );

  assert.equal(run("b.txt").ok, true);
  assert.equal(run("my file.txt").ok, true);
  assert.equal(run("missing.txt").ok, false);
});
