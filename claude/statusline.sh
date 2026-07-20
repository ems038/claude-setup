#!/bin/bash
# Claude Code status line — modulární. Prvky se zapínají v ~/.claude/statusline.conf:
#   SHOW_MODEL=1 SHOW_CONTEXT=1 SHOW_RATELIMITS=1 SHOW_COST=1 SHOW_TIMER=1 SHOW_GIT=1
# Chybějící conf = vše zapnuto. Funguje na Linuxu (GNU) i macOS (BSD).
input=$(cat)

# defaults + user config
SHOW_MODEL=1; SHOW_CONTEXT=1; SHOW_RATELIMITS=1; SHOW_COST=1; SHOW_TIMER=1; SHOW_GIT=1
[ -f "$HOME/.claude/statusline.conf" ] && . "$HOME/.claude/statusline.conf"

MODEL=$(echo "$input" | jq -r '.model.display_name // "—"')
DIR=$(echo "$input" | jq -r '.workspace.current_dir // "~"')
PCT=$(echo "$input" | jq -r '.context_window.used_percentage // 0' | cut -d. -f1)
PCT=${PCT:-0}
TOKENS=$(echo "$input" | jq -r '.context_window.total_input_tokens // 0')
TOKENS=${TOKENS:-0}
TOKENS_K=$(( (TOKENS + 500) / 1000 ))
COST=$(echo "$input" | jq -r '.cost.total_cost_usd // 0')
DURATION_MS=$(echo "$input" | jq -r '.cost.total_duration_ms // 0' | cut -d. -f1)
SESSION_ID=$(echo "$input" | jq -r '.session_id // "default"')

# ANSI colors
G=$'\033[32m'; Y=$'\033[33m'; R=$'\033[31m'; C=$'\033[36m'
D=$'\033[2m';  B=$'\033[1m';  N=$'\033[0m';  M=$'\033[35m'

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

# --- Session timer ---
# Primárně total_duration_ms z payloadu; fallback: first-seen soubor per session.
session_timer() {
    local secs=0
    if [ "$DURATION_MS" -gt 0 ] 2>/dev/null; then
        secs=$(( DURATION_MS / 1000 ))
    else
        local tfile="/tmp/claude-session-start-${SESSION_ID}"
        [ -f "$tfile" ] || date +%s > "$tfile"
        secs=$(( $(date +%s) - $(cat "$tfile") ))
    fi
    if [ "$secs" -ge 3600 ]; then
        printf '%dh%02dm' $((secs/3600)) $(( (secs%3600)/60 ))
    else
        printf '%dm' $((secs/60))
    fi
}

# --- Rate limits z Anthropic API (cache 180 s) ---
CACHE_FILE="/tmp/claude-rate-limits-cache.json"
CACHE_MAX_AGE=180

fetch_rate_limits() {
    local now=$(date +%s)
    local use_cache=false
    if [ -f "$CACHE_FILE" ]; then
        local mtime=$(stat -c %Y "$CACHE_FILE" 2>/dev/null || stat -f %m "$CACHE_FILE" 2>/dev/null)
        local age=$(( now - mtime ))
        [ "$age" -lt "$CACHE_MAX_AGE" ] && use_cache=true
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

SEP=" ${D}|${N} "
LINE1=""
add() { [ -n "$LINE1" ] && LINE1="${LINE1}${SEP}$1" || LINE1="$1"; }

# --- Prvek: model ---
[ "$SHOW_MODEL" = 1 ] && add "${B}${M}${MODEL}${N}"

# --- Prvek: context window ---
if [ "$SHOW_CONTEXT" = 1 ]; then
    CTX_COLOR=$(pick_color "$PCT")
    CTX_BAR=$(make_bar "$PCT" 10)
    add "ctx ${CTX_COLOR}${CTX_BAR}${N} ${PCT}% ${D}${TOKENS_K}k${N}"
fi

# --- Prvek: rate limity 5h/7d ---
if [ "$SHOW_RATELIMITS" = 1 ]; then
    RATE_DATA=$(fetch_rate_limits)
    if [ -n "$RATE_DATA" ]; then
        R5=$(echo "$RATE_DATA" | jq -r '.five_hour.utilization // 0' | cut -d. -f1); R5=${R5:-0}
        R7=$(echo "$RATE_DATA" | jq -r '.seven_day.utilization // 0' | cut -d. -f1); R7=${R7:-0}
        R5_RESET=$(echo "$RATE_DATA" | jq -r '.five_hour.resets_at // empty')
        R7_RESET=$(echo "$RATE_DATA" | jq -r '.seven_day.resets_at // empty')
        R5_AT=""; R7_AT=""
        [ -n "$R5_RESET" ] && R5_AT=$(date -d "$R5_RESET" +"%H:%M" 2>/dev/null || date -j -f "%Y-%m-%dT%H:%M:%S" "${R5_RESET%%[.+Z]*}" +"%H:%M" 2>/dev/null)
        [ -n "$R7_RESET" ] && R7_AT=$(date -d "$R7_RESET" +"%a %H:%M" 2>/dev/null || date -j -f "%Y-%m-%dT%H:%M:%S" "${R7_RESET%%[.+Z]*}" +"%a %H:%M" 2>/dev/null)
        [ -n "$R5_AT" ] && R5_AT=" ${D}↻${R5_AT}${N}"
        [ -n "$R7_AT" ] && R7_AT=" ${D}↻${R7_AT}${N}"
        add "5h $(pick_color "$R5")$(make_bar "$R5" 10)${N} ${R5}%${R5_AT}"
        add "7d $(pick_color "$R7")$(make_bar "$R7" 10)${N} ${R7}%${R7_AT}"
    fi
fi

# --- Prvek: cena session ---
[ "$SHOW_COST" = 1 ] && add "$(printf '$%.2f' "$COST")"

# --- Prvek: session timer ---
[ "$SHOW_TIMER" = 1 ] && add "${D}⏱${N} $(session_timer)"

echo "$LINE1"

# --- Řádek 2: složka + git branch ---
if [ "$SHOW_GIT" = 1 ]; then
    BRANCH=""
    if git rev-parse --git-dir > /dev/null 2>&1; then
        BRANCH=$(git branch --show-current 2>/dev/null)
        [ -n "$BRANCH" ] && BRANCH=" ${D}on${N} ${C}${BRANCH}${N}"
    fi
    echo "${B}${C}${DIR##*/}${N}${BRANCH}"
fi
