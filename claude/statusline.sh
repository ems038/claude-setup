#!/bin/bash
input=$(cat)

# Extract data from Claude Code's JSON payload
MODEL=$(echo "$input" | jq -r '.model.display_name // "—"')
DIR=$(echo "$input" | jq -r '.workspace.current_dir // "~"')
PCT=$(echo "$input" | jq -r '.context_window.used_percentage // 0' | cut -d. -f1)
PCT=${PCT:-0}
TOKENS=$(echo "$input" | jq -r '.context_window.total_input_tokens // 0')
TOKENS=${TOKENS:-0}
TOKENS_K=$(( (TOKENS + 500) / 1000 ))
COST=$(echo "$input" | jq -r '.cost.total_cost_usd // 0')

# ANSI colors
G=$'\033[32m'    # green
Y=$'\033[33m'    # yellow
R=$'\033[31m'    # red
C=$'\033[36m'    # cyan
D=$'\033[2m'     # dim
B=$'\033[1m'     # bold
N=$'\033[0m'     # reset

make_bar() {
    local pct=${1:-0} width=${2:-10}
    local filled=$((pct * width / 100))
    [ "$filled" -gt "$width" ] && filled=$width
    [ "$filled" -lt 0 ] && filled=0
    local empty=$((width - filled))
    local bar=""
    for ((i=0; i<filled; i++)); do bar+="█"; done
    for ((i=0; i<empty; i++)); do bar+="░"; done
    echo "$bar"
}

pick_color() {
    local pct=${1:-0}
    if [ "$pct" -ge 90 ]; then echo "$R"
    elif [ "$pct" -ge 70 ]; then echo "$Y"
    else echo "$G"; fi
}

# --- Fetch real rate limits from Anthropic API (cached 180s) ---
CACHE_FILE="/tmp/claude-rate-limits-cache.json"
CACHE_MAX_AGE=180

fetch_rate_limits() {
    local now=$(date +%s)
    local use_cache=false

    if [ -f "$CACHE_FILE" ]; then
        local mtime=$(stat -c %Y "$CACHE_FILE" 2>/dev/null || stat -f %m "$CACHE_FILE" 2>/dev/null)
        local age=$(( now - mtime ))
        if [ "$age" -lt "$CACHE_MAX_AGE" ]; then
            use_cache=true
        fi
    fi

    if [ "$use_cache" = true ]; then
        cat "$CACHE_FILE"
    else
        local token=$(jq -r '.claudeAiOauth.accessToken' ~/.claude/.credentials.json 2>/dev/null)
        if [ -n "$token" ] && [ "$token" != "null" ]; then
            local result=$(curl -s --max-time 3 \
                -H "Authorization: Bearer $token" \
                -H "anthropic-beta: oauth-2025-04-20" \
                "https://api.anthropic.com/api/oauth/usage" 2>/dev/null)
            if echo "$result" | jq -e '.five_hour' >/dev/null 2>&1; then
                echo "$result" > "$CACHE_FILE"
                echo "$result"
            elif [ -f "$CACHE_FILE" ]; then
                cat "$CACHE_FILE"
            fi
        elif [ -f "$CACHE_FILE" ]; then
            cat "$CACHE_FILE"
        fi
    fi
}

RATE_DATA=$(fetch_rate_limits)

# --- Context window progress bar ---
CTX_COLOR=$(pick_color "$PCT")
CTX_BAR=$(make_bar "$PCT" 10)

# --- Line 1: Model + bars + cost ---
M=$'\033[35m'    # magenta for model
LINE1="${B}${M}${MODEL}${N} ${D}|${N} ctx ${CTX_COLOR}${CTX_BAR}${N} ${PCT}% ${D}${TOKENS_K}k${N}"

# --- Real rate limit bars ---
if [ -n "$RATE_DATA" ]; then
    R5=$(echo "$RATE_DATA" | jq -r '.five_hour.utilization // 0' | cut -d. -f1)
    R5=${R5:-0}
    R5_COLOR=$(pick_color "$R5")
    R5_BAR=$(make_bar "$R5" 10)

    R7=$(echo "$RATE_DATA" | jq -r '.seven_day.utilization // 0' | cut -d. -f1)
    R7=${R7:-0}
    R7_COLOR=$(pick_color "$R7")
    R7_BAR=$(make_bar "$R7" 10)

    # Reset times (ISO -> compact local time)
    R5_RESET=$(echo "$RATE_DATA" | jq -r '.five_hour.resets_at // empty')
    R7_RESET=$(echo "$RATE_DATA" | jq -r '.seven_day.resets_at // empty')
    R5_AT=""; R7_AT=""
    [ -n "$R5_RESET" ] && R5_AT=$(date -d "$R5_RESET" +"%H:%M" 2>/dev/null || date -j -f "%Y-%m-%dT%H:%M:%S" "${R5_RESET%%[.+Z]*}" +"%H:%M" 2>/dev/null)
    [ -n "$R7_RESET" ] && R7_AT=$(date -d "$R7_RESET" +"%a %H:%M" 2>/dev/null || date -j -f "%Y-%m-%dT%H:%M:%S" "${R7_RESET%%[.+Z]*}" +"%a %H:%M" 2>/dev/null)
    [ -n "$R5_AT" ] && R5_AT=" ${D}↻${R5_AT}${N}"
    [ -n "$R7_AT" ] && R7_AT=" ${D}↻${R7_AT}${N}"

    LINE1="${LINE1} ${D}|${N} 5h ${R5_COLOR}${R5_BAR}${N} ${R5}%${R5_AT} ${D}|${N} 7d ${R7_COLOR}${R7_BAR}${N} ${R7}%${R7_AT}"
fi

# Session cost
COST_FMT=$(printf '$%.2f' "$COST")
LINE1="${LINE1} ${D}|${N} ${COST_FMT}"

# --- Line 2: Repo + git branch ---
BRANCH=""
if git rev-parse --git-dir > /dev/null 2>&1; then
    BRANCH=$(git branch --show-current 2>/dev/null)
    [ -n "$BRANCH" ] && BRANCH=" ${D}on${N} ${C}${BRANCH}${N}"
fi

FOLDER="${DIR##*/}"
LINE2="${B}${C}${FOLDER}${N}${BRANCH}"

echo "$LINE1"
echo "$LINE2"
