#!/usr/bin/env bash
# claude-setup bootstrap — installs ONLY the basics + Claude Code (latest)
# and hands control over to Claude, which walks through the rest of the
# setup as a conversation (per CLAUDE.md in this repo).
set -euo pipefail
bold() { printf '\033[1m%s\033[0m\n' "$*"; }

bold "claude-setup bootstrap"

# 1) minimal prerequisites
if [[ "$(uname)" == "Darwin" ]]; then
  command -v brew >/dev/null || /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  for t in git jq gh node; do command -v $t >/dev/null || brew install $t; done
else
  need=(); for t in git jq curl; do command -v $t >/dev/null || need+=($t); done
  [ ${#need[@]} -gt 0 ] && { sudo apt-get update && sudo apt-get install -y "${need[@]}"; }
  command -v node >/dev/null || { curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
    export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"; nvm install --lts; }
fi

# 2) Claude Code — latest, official installer
if ! command -v claude >/dev/null; then
  curl -fsSL https://claude.ai/install.sh | bash
  export PATH="$HOME/.local/bin:$PATH"
fi
echo "✓ claude $(claude --version 2>/dev/null | head -1)"

# 3) hand control over to Claude
bold "Launching Claude — it will finish the setup with you interactively."
echo "(After signing in, type: 'run setup')"
cd "$(dirname "$0")"
exec claude
