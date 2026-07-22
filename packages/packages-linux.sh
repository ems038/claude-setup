#!/usr/bin/env bash
# Linux (Debian/Ubuntu) equivalent of the Brewfile. Idempotent; prompts per group.
set -euo pipefail
ask() { read -rp "$1 [y/N] " r; [[ "${r,,}" == y* ]]; }

# ── CLI basics ───────────────────────────────────────────────────────────
if ask "CLI basics (git, gh, jq, curl, tmux, cmake, sqlite3, ffmpeg, ghostscript, ripgrep, rclone, zip)?"; then
  sudo apt-get update
  sudo apt-get install -y git gh jq curl tmux cmake sqlite3 ffmpeg ghostscript \
    ripgrep rclone zip unzip
fi

# ── Runtimes ─────────────────────────────────────────────────────────────
if ask "Node.js via nvm (v24)?"; then
  [ -d "$HOME/.nvm" ] || curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
  export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"
  nvm install 24 && nvm alias default 24
fi
if ask "Python 3 + venv + pip?"; then
  sudo apt-get install -y python3 python3-venv python3-pip python3-dev
fi
if ask "uv/uvx (needed by MCP servers: mysql, wandb, elevenlabs, semantic-scholar)?"; then
  command -v uv >/dev/null || curl -LsSf https://astral.sh/uv/install.sh | sh
fi
if ask "Rust via rustup (+ rust-research-mcp for the research-hub MCP)?"; then
  command -v rustup >/dev/null || { curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y; . "$HOME/.cargo/env"; }
  cargo install rust-research-mcp || true
fi
if ask "Java 21 + Maven?"; then
  sudo apt-get install -y openjdk-21-jdk maven
fi
if ask "DB clients (psql, mysql)?"; then
  sudo apt-get install -y postgresql-client default-mysql-client
fi

# ── Docker ───────────────────────────────────────────────────────────────
if ask "Docker (docker-ce + compose plugin, oficiální repo)?"; then
  if ! command -v docker >/dev/null; then
    sudo apt-get install -y ca-certificates curl gnupg
    sudo install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
      | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
    sudo apt-get update
    sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
    sudo usermod -aG docker "$USER" && echo "→ log out and back in for the docker group to take effect"
  else echo "  ✓ docker already installed"; fi
fi

# ── LaTeX ────────────────────────────────────────────────────────────────
if ask "LaTeX (texlive: latex-extra, fonts-extra, bibtex-extra, lang-european, xetex, luatex, biber, latexmk)?"; then
  sudo apt-get install -y texlive-latex-base texlive-latex-extra texlive-latex-recommended \
    texlive-fonts-recommended texlive-fonts-extra texlive-bibtex-extra \
    texlive-lang-european texlive-xetex texlive-luatex texlive-pictures biber latexmk
fi

# ── Applications ─────────────────────────────────────────────────────────
if ask "Google Chrome (deb) — required for the chrome-devtools MCP?"; then
  command -v google-chrome >/dev/null || {
    wget -qO /tmp/chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
    sudo apt-get install -y /tmp/chrome.deb && rm /tmp/chrome.deb; }
fi
if ask "VS Code (microsoft repo)?"; then
  command -v code >/dev/null || sudo snap install code --classic
fi
if ask "Obsidian (snap)?"; then
  command -v obsidian >/dev/null || sudo snap install obsidian --classic
fi

echo "Done. Firefox/Thunderbird usually ship with the distro; otherwise: sudo apt install firefox thunderbird"
