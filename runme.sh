#!/usr/bin/env bash
# claude-setup bootstrap — nainstaluje JEN základ + Claude Code (latest)
# a předá řízení Claudovi, který vede zbytek setupu jako rozhovor
# (podle CLAUDE.md v tomhle repu).
set -euo pipefail
bold() { printf '\033[1m%s\033[0m\n' "$*"; }

bold "claude-setup bootstrap"

# 1) minimální prerekvizity
if [[ "$(uname)" == "Darwin" ]]; then
  command -v brew >/dev/null || /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  for t in git jq gh node; do command -v $t >/dev/null || brew install $t; done
else
  need=(); for t in git jq curl; do command -v $t >/dev/null || need+=($t); done
  [ ${#need[@]} -gt 0 ] && { sudo apt-get update && sudo apt-get install -y "${need[@]}"; }
  command -v node >/dev/null || { curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
    export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"; nvm install --lts; }
fi

# 2) Claude Code — latest, oficiální installer
if ! command -v claude >/dev/null; then
  curl -fsSL https://claude.ai/install.sh | bash
  export PATH="$HOME/.local/bin:$PATH"
fi
echo "✓ claude $(claude --version 2>/dev/null | head -1)"

# 3) předání řízení Claudovi
bold "Spouštím Clauda — dokončí setup s tebou interaktivně."
echo "(Po přihlášení napiš: 'proveď setup')"
cd "$(dirname "$0")"
exec claude
