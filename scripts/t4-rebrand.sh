#!/usr/bin/env bash
# Re-applies t4code branding on top of upstream text. Idempotent: run it after every upstream merge
# (sync-upstream.sh does), and when resolving a conflict take upstream's side, then run this again.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

rewrite() { # rewrite <sed-expr> <git-grep-pattern> <pathspec...>
  local expr=$1 pattern=$2
  shift 2
  { git grep -lzE "$pattern" -- "$@" || true; } | xargs -0 -r sed -i -E "$expr"
}

# Product name in UI copy, messages, and agent instructions. Docs and the marketing site stay upstream's.
rewrite 's/T3( |%20|\+)Code/T4\1Code/g' 'T3( |%20|\+)Code' \
  apps/desktop apps/server apps/web apps/mobile packages scripts \
  ':!*.md' ':!**/_generated/**' ':!scripts/t4-rebrand.sh' \
  ':!apps/server/src/triage/triagePrompt*.ts' `# must stay byte-identical to .github/triage/PLAYBOOK.md` \
  ':!packages/shared/src/paletteSearch.test.ts' ':!packages/shared/src/speech.test.ts' # fixture text, not branding

# Home directory ~/.t3 -> ~/.t4 (local default, dev runner, remote SSH/WSL runtimes).
rewrite 's#\$HOME/\.t3\b#$HOME/.t4#g; s#~/\.t3\b#~/.t4#g; s#, "\.t3"([,)])#, ".t4"\1#g; s#/\.t3/worktrees/#/.t4/worktrees/#g' \
  '\$HOME/\.t3\b|~/\.t3\b|, "\.t3"[,)]|/\.t3/worktrees/' \
  apps/desktop/src/wsl/DesktopWslEnvironment.ts \
  apps/server/src/device/SshDeviceHost.ts \
  apps/server/src/cli/browser.ts \
  apps/server/src/project/AgentSessionScanner.ts \
  apps/server/src/project/AgentSessionScanner.test.ts \
  packages/ssh/src/tunnel.test.ts \
  scripts/dev-runner.test.ts \
  apps/server/scripts/migrate-dev-db.ts \
  apps/server/scripts/t3-sqlite-state.ts \
  packages/ssh/src/tunnel.ts \
  scripts/dev-runner.ts

# Desktop tests that assert the app's own link scheme, profile folder, or state directory.
rewrite 's#\bt3code(-dev)?:(//|app\b)#t4code\1:\2#g; s#\bT3CODE://#T4CODE://#g; s#x-scheme-handler/t3code\b#x-scheme-handler/t4code#g; s#scheme: "t3code"#scheme: "t4code"#g; s#/t3code-dev"#/t4code-dev"#g; s#\bt3code-v2\b#t4code#g; s#/Users/alice/\.t3/(dev|userdata)"#/Users/alice/.t4/\1"#g' \
  't3code(-dev)?:|T3CODE://|x-scheme-handler/t3code|scheme: "t3code"|/t3code-dev"|t3code-v2|/Users/alice/\.t3/(dev|userdata)"' \
  apps/desktop/src/app/DesktopAppIdentity.test.ts \
  apps/desktop/src/app/DesktopClerk.test.ts \
  apps/desktop/src/app/DesktopEnvironment.test.ts \
  apps/desktop/src/app/DesktopLifecycle.test.ts \
  apps/desktop/src/app/DesktopLinuxUrlHandler.test.ts \
  apps/desktop/src/app/DesktopPreReadyPlatform.test.ts \
  apps/desktop/src/app/DesktopUserData.test.ts \
  apps/desktop/src/window/DesktopWindow.test.ts

# Installer file name.
rewrite 's/artifactName: "T3-Code-/artifactName: "T4-Code-/' 'artifactName: "T3-Code-' scripts/build-desktop-artifact.ts

# "T3 thread(s)" in tool-activity rows and their translation catalogs. Model-facing server text stays.
rewrite 's/T3 thread/T4 thread/g' 'T3 thread' \
  apps/web/src apps/mobile/src packages/shared/src packages/client-runtime/src ':!*.md'
