import {execFileSync} from "node:child_process";
import {readdirSync} from "node:fs";
import {fileURLToPath} from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const git = (...args) => execFileSync("git", args, {encoding:"utf8"}).trim();
const [action, sha] = process.argv.slice(2);
const revert = action === "--revert";
if (!action?.trim() || (revert ? !/^[a-f0-9]{7,40}$/i.test(sha || "") : sha !== undefined))
  throw Error('Usage: node scripts/publish.mjs "message" | --revert SHA');
if (git("branch","--show-current") !== "main" ||
    git("remote","get-url","--push","origin") !== "https://github.com/duxbslc/patsy.git")
  throw Error("Expected Patsy main and its GitHub origin");
const before = git("rev-parse","HEAD");
if (git("ls-remote","--exit-code","origin","refs/heads/main").split(/\s/)[0] !== before)
  throw Error("Local and remote main differ. Inspect history first.");
if (git("diff","--name-only") || (revert && git("status","--porcelain")))
  throw Error("Unstaged changes or unclean rollback workspace");
let message = action;
if (revert) {
  const target = git("rev-parse","--verify",sha+"^{commit}");
  git("merge-base","--is-ancestor",target,before);
  message = "Откат " + target + " — " + git("show","-s","--format=%s",target);
  git("revert","--no-commit",target);
}
git("diff","--cached","--check");
const tree = git("write-tree");
if (tree === git("rev-parse","HEAD^{tree}")) throw Error("Nothing staged");
for (const test of readdirSync("tests").filter(name=>name.endsWith(".mjs")))
  execFileSync(process.execPath, ["tests/"+test], {stdio:"inherit"});
if (tree !== git("write-tree") || git("diff","--name-only") || before !== git("rev-parse","HEAD"))
  throw Error("Files changed during checks");
console.log(git("commit","-m",message));
const after = git("rev-parse","HEAD");
console.log(before, "->", after);
if (tree !== git("rev-parse","HEAD^{tree}")) throw Error("Commit differs from tested tree");
git("push","origin",after+":refs/heads/main");
if (git("ls-remote","origin","refs/heads/main").split(/\s/)[0] !== after)
  throw Error("Could not verify remote main");
console.log("Published",after);
