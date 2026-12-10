// The commit-msg hook must never clobber or remove a hook someone else wrote,
// and must not block commits in a repo that has no gitsmith config.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HOOK_MARKER } from "../src/commands/hook.js";

const CLI = fileURLToPath(new URL("../bin/cli.js", import.meta.url));
const hasGit = spawnSync("git", ["--version"]).status === 0;

function gitsmith(cwd, ...args) {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, NO_COLOR: "1" }
  });
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

function createRepo(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "gitsmith-hook-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  spawnSync("git", ["init", "-q"], { cwd: dir });
  return dir;
}

const FOREIGN_HOOK = "#!/bin/sh\necho custom hook\n";

test("hook install and uninstall leave a foreign hook alone", { skip: !hasGit && "git not installed" }, (t) => {
  const dir = createRepo(t);
  const hookPath = path.join(dir, ".git", "hooks", "commit-msg");
  mkdirSync(path.dirname(hookPath), { recursive: true });
  writeFileSync(hookPath, FOREIGN_HOOK);

  const install = gitsmith(dir, "hook", "install");
  assert.equal(install.code, 1);
  assert.match(install.stderr, /already exists/);
  assert.equal(readFileSync(hookPath, "utf8"), FOREIGN_HOOK);

  const uninstall = gitsmith(dir, "hook", "uninstall");
  assert.equal(uninstall.code, 1);
  assert.match(uninstall.stderr, /not written by gitsmith/);
  assert.equal(readFileSync(hookPath, "utf8"), FOREIGN_HOOK);

  assert.equal(gitsmith(dir, "hook", "install", "--force").code, 0);
  assert.match(readFileSync(hookPath, "utf8"), new RegExp(HOOK_MARKER));
});

test("hook install is idempotent and uninstall removes only its own hook", { skip: !hasGit && "git not installed" }, (t) => {
  const dir = createRepo(t);
  const hookPath = path.join(dir, ".git", "hooks", "commit-msg");

  assert.equal(gitsmith(dir, "hook", "install").code, 0);
  assert.equal(gitsmith(dir, "hook", "install").code, 0);
  assert.equal(gitsmith(dir, "hook", "uninstall").code, 0);
  assert.equal(existsSync(hookPath), false);

  const again = gitsmith(dir, "hook", "uninstall");
  assert.equal(again.code, 0);
  assert.match(again.stdout, /No commit-msg hook installed/);
});

test("check --file skips, without failing, when the repo has no config", { skip: !hasGit && "git not installed" }, (t) => {
  const dir = createRepo(t);
  const messageFile = path.join(dir, "MSG");
  writeFileSync(messageFile, "wip\n");

  const result = gitsmith(dir, "check", "--file", messageFile);
  assert.equal(result.code, 0);
  assert.match(result.stderr, /no \.commitconfig\.json found; skipping/);
});
