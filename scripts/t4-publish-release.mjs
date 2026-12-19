// Publish release/ (built by `pnpm dist:desktop:win:x64`) to GitHub Releases. Usage:
//   node scripts/t4-publish-release.mjs [-m "note"]... [--tag TAG] [--dry-run]
// An existing tag gets its assets and notes replaced; gh falls back to the token git stores.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const root = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const run = (cmd, args, options = {}) =>
  NodeChildProcess.execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  }).trim();
const fail = (message) => {
  process.stderr.write(`${message}\n`);
  process.exit(1);
};

const notes = [];
let tag = "";
let dryRun = false;
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i] === "-m") notes.push(argv[(i += 1)] ?? fail("-m needs a value"));
  else if (argv[i] === "--tag") tag = argv[(i += 1)] ?? fail("--tag needs a value");
  else if (argv[i] === "--dry-run") dryRun = true;
  else fail(`未知参数: ${argv[i]}`);
}

const latestPath = "release/latest.yml";
if (!NodeFS.existsSync(latestPath))
  fail(`找不到 ${latestPath}，请先运行 pnpm dist:desktop:win:x64。`);
const version = /^version:\s*(\S+)/m.exec(NodeFS.readFileSync(latestPath, "utf8"))?.[1];
if (!version) fail(`${latestPath} 里没有 version。`);
const exe = `release/T4-Code-${version}-x64.exe`;
const files = [exe, `${exe}.blockmap`, latestPath];
for (const file of files) if (!NodeFS.existsSync(file)) fail(`缺少 ${file}`);

const repo = run("git", ["remote", "get-url", "origin"])
  .replace(/^(git@github\.com:|https:\/\/github\.com\/)/, "")
  .replace(/\.git$/, "");
const commit = run("git", ["rev-parse", "HEAD"]);
const now = new Date();
const pad = (n) => String(n).padStart(2, "0");
const day = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
tag ||= `t4code-v${version}-${day}`;
const title = `T4 Code ${version} (${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())})`;

if (run("git", ["status", "--porcelain"])) {
  process.stderr.write(
    `警告：工作区有未提交的改动，安装包可能不是由提交 ${commit.slice(0, 10)} 构建的。\n`,
  );
}
if (!run("git", ["branch", "-r", "--contains", commit])) {
  fail(
    `提交 ${commit.slice(0, 10)} 还没有推送到 origin，先 git push，否则发布说明里的提交在 GitHub 上找不到。`,
  );
}

const sha256 = await new Promise((done, reject) => {
  const hash = NodeCrypto.createHash("sha256");
  NodeFS.createReadStream(exe)
    .on("data", (chunk) => hash.update(chunk))
    .on("end", () => done(hash.digest("hex").toUpperCase()))
    .on("error", reject);
});

const ghEnv = { ...process.env };
const ghReady = () =>
  NodeChildProcess.spawnSync("gh", ["auth", "status"], { env: ghEnv, stdio: "ignore" }).status ===
  0;
if (!ghEnv.GH_TOKEN && !ghReady()) {
  const stored = NodeChildProcess.spawnSync("git", ["credential", "fill"], {
    input: "protocol=https\nhost=github.com\n\n",
    encoding: "utf8",
  }).stdout;
  const token = /^password=(.*)$/m.exec(stored ?? "")?.[1];
  if (token) ghEnv.GH_TOKEN = token.trim();
}
if (!dryRun && !ghReady()) fail("没有可用的 GitHub 登录：运行 gh auth login，或设置 GH_TOKEN。");
const gh = (args) =>
  NodeChildProcess.execFileSync("gh", args, {
    env: ghEnv,
    stdio: ["ignore", "inherit", "inherit"],
  });

if (notes.length === 0) {
  // Our own commits since the previous release; the upstream merge's commits stay out.
  let since = "";
  try {
    const tags = run(
      "gh",
      ["release", "list", "-R", repo, "-L", "5", "--json", "tagName", "--jq", ".[].tagName"],
      {
        env: ghEnv,
      },
    ).split("\n");
    const previous = tags.find((name) => name && name !== tag);
    if (previous) {
      since = run(
        "gh",
        [
          "release",
          "view",
          previous,
          "-R",
          repo,
          "--json",
          "targetCommitish",
          "--jq",
          ".targetCommitish",
        ],
        {
          env: ghEnv,
        },
      );
    }
  } catch {
    since = "";
  }
  try {
    const subjects = run("git", [
      "log",
      "--first-parent",
      "--no-merges",
      "--pretty=%s",
      ...(since ? [`${since}..HEAD`] : ["-15"]),
    ]);
    notes.push(...subjects.split("\n").filter(Boolean).slice(0, 15));
  } catch {
    // No range to describe; the commit and checksum below still identify the build.
  }
}

const body = [
  `Windows x64 installer built from commit \`${commit}\`.`,
  ...(notes.length > 0 ? ["", ...notes.map((line) => `- ${line}`)] : []),
  "",
  `SHA-256: \`${sha256}\``,
  "",
].join("\n");

console.log(
  `repo:  ${repo}\ntag:   ${tag}\ntitle: ${title}\nfiles: ${files.join(", ")}\n----\n${body}`,
);
if (dryRun) process.exit(0);

const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t4-release-"));
try {
  const notesFile = NodePath.join(dir, "notes.md");
  NodeFS.writeFileSync(notesFile, body);
  let exists = true;
  try {
    run("gh", ["release", "view", tag, "-R", repo], { env: ghEnv });
  } catch {
    exists = false;
  }
  if (exists) {
    gh(["release", "upload", tag, ...files, "-R", repo, "--clobber"]);
    gh([
      "release",
      "edit",
      tag,
      "-R",
      repo,
      "--target",
      commit,
      "--title",
      title,
      "--notes-file",
      notesFile,
    ]);
  } else {
    gh([
      "release",
      "create",
      tag,
      ...files,
      "-R",
      repo,
      "--target",
      commit,
      "--title",
      title,
      "--notes-file",
      notesFile,
      "--latest",
    ]);
  }
} finally {
  NodeFS.rmSync(dir, { recursive: true, force: true });
}
console.log(`https://github.com/${repo}/releases/tag/${tag}`);
