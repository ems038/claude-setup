---
name: chrome-debug
description: Launch/reuse a single persistent Chrome debug profile and drive it via the chrome-devtools MCP — for ANY project or repo. Invoke whenever the task means looking at or interacting with a website or web app in a real browser: "check the frontend", "use chrome", "use the browser", "open the app", "load localhost", "screenshot the page", "click/fill/test in the browser", "check it renders", "drive the UI", or any chrome-devtools MCP call. Always uses ONE fixed profile (~/.config/chrome-debug) on remote-debugging port 9222 so logins, cookies, and saved passwords persist across sessions; opens a new window in that profile rather than a throwaway one.
---

# chrome-debug

## About

One persistent Chrome debug profile, reused every time, driven through the
`chrome-devtools` MCP. Project-agnostic — any frontend, web app, localhost or
site. Because the profile persists, logins, cookies and saved passwords survive
between sessions and projects.

## Index

| § | Section | What it covers |
|---|---|---|
| 1 | When to invoke | trigger phrases (browser, frontend, localhost, screenshot, click/fill) and any `mcp__chrome-devtools__*` call |
| 2 | Ensure the debug window is up | idempotent bash: pick the Chrome binary, reuse or launch the profile on :9222, open a URL |
| 3 | Drive it via chrome-devtools MCP | available MCP tools + recovery when MCP cannot connect |
| 4 | Login / credentials rule | pre-filled form → click; empty → pause for the user; which credentials may be typed |

## Key rules (standing — apply for the whole task)

- **Profile:** `~/.config/chrome-debug` — the ONE profile. Never create a
  per-project or throwaway profile; reusing it keeps logins alive.
- **Debug port:** `9222`. **Browser:** Google Chrome Beta → stable Chrome →
  Linux `google-chrome` / `chromium`.
- Run the §2 block before the first chrome-devtools MCP call; on
  `Could not connect to Chrome` re-run it (same profile, no new one).
- New window in the running profile → MCP `new_page`, not a relaunch.
- Never type the user's personal credentials; empty login form → pause and ask
  the user to log in (§4).

## 1. When to invoke

Any task that means seeing or interacting with a browser:
- "check / look at the frontend", "does it render", "how does it look"
- "use chrome", "use the browser", "open the app", "load `localhost:3000`", "open `<url>`"
- "screenshot", "click", "fill the form", "test the flow in the browser"
- Any `mcp__chrome-devtools__*` call — the port must be up first.

## 2. Ensure the debug window is up (idempotent)

Run this before any chrome-devtools MCP call. It reuses the profile if a debug
instance is already running, otherwise launches a new window in it.

```bash
PROFILE="$HOME/.config/chrome-debug"

# Resolve a Chrome binary: Beta preferred, then stable, then Linux.
CHROME=""
for c in \
  "/Applications/Google Chrome Beta.app/Contents/MacOS/Google Chrome Beta" \
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  "$(command -v google-chrome 2>/dev/null)" \
  "$(command -v chromium 2>/dev/null)"; do
  [ -n "$c" ] && [ -x "$c" ] && { CHROME="$c"; break; }
done
[ -z "$CHROME" ] && { echo "No Chrome/Chromium found — install: brew install --cask google-chrome@beta"; exit 1; }

mkdir -p "$PROFILE"

if curl -s http://127.0.0.1:9222/json/version >/dev/null 2>&1; then
  echo "debug chrome already up on :9222 (profile: $PROFILE)"
else
  "$CHROME" \
    --remote-debugging-port=9222 \
    --user-data-dir="$PROFILE" \
    "${1:-about:blank}" \
    >>/tmp/chrome-debug.log 2>&1 &
  # wait for the port instead of a fixed sleep
  for i in $(seq 1 20); do
    curl -s http://127.0.0.1:9222/json/version >/dev/null 2>&1 && break
    sleep 1
  done
  curl -s http://127.0.0.1:9222/json/version | grep -o '"Browser":"[^"]*"' || echo "port did not come up — check /tmp/chrome-debug.log"
fi
```

- Pass the target URL as the first arg to open it directly (e.g. the script with `"http://localhost:3000"`).
- To force a **new window** in the already-running profile without relaunching, use the chrome-devtools MCP `new_page` tool.

## 3. Drive it via chrome-devtools MCP

Once `:9222` is up, the `chrome-devtools` MCP tools attach to this profile:
`new_page`, `navigate_page`, `take_snapshot`, `take_screenshot`, `click`,
`fill` / `fill_form`, `evaluate_script`, `list_console_messages`,
`list_network_requests`, `wait_for`, etc.

Recovery: if any MCP call reports `Could not connect to Chrome`, re-run the
section 2 block — the port died; relaunching reuses the same profile.

## 4. Login / credentials rule (MANDATORY)

Because the profile persists, most sites stay logged in. When a login form does appear:

1. `take_snapshot`, check the username/password `value=` for pre-fill.
2. **Pre-filled** → click the login button yourself.
3. **Empty** → **PAUSE and ask the user to log in**; wait for confirmation before continuing.
4. Never type the user's **personal** credentials (email/SSO/private accounts). Only shared, non-sensitive dev credentials that the user has explicitly provided may be typed via `fill_form`.

Because it's one shared profile, a login done once (by the user) persists for
every future project that uses this skill.
