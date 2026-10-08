#!/usr/bin/env python3
"""Token usage per session and per subagent from Claude Code transcripts."""
import argparse
import glob
import json
import os


def fmt(n):
    if n >= 1_000_000:
        return f"{n / 1_000_000:.1f}M"
    if n >= 1_000:
        return f"{n / 1_000:.1f}k"
    return str(n)


def scan(path):
    seen, turns, total, maxctx, model = set(), 0, 0, 0, None
    with open(path, errors="ignore") as fh:
        for line in fh:
            try:
                d = json.loads(line)
            except ValueError:
                continue
            m = d.get("message") or {}
            if d.get("type") != "assistant" or "usage" not in m or m.get("id") in seen:
                continue
            seen.add(m.get("id"))
            u = m["usage"]
            ctx = sum(u.get(k, 0) or 0 for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"))
            total += ctx + (u.get("output_tokens", 0) or 0)
            maxctx = max(maxctx, ctx)
            model = model or m.get("model")
            turns += 1
    return turns, total, maxctx, model


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project_dir")
    ap.add_argument("--session")
    a = ap.parse_args()
    base = a.project_dir.rstrip("/") + "/"
    if a.session:
        for f in sorted(glob.glob(f"{base}{a.session}*/subagents/**/agent-*.jsonl", recursive=True)):
            meta = {}
            try:
                meta = json.load(open(f[:-6] + ".meta.json"))
            except (OSError, ValueError):
                pass
            turns, total, maxctx, model = scan(f)
            print(f"{meta.get('description', os.path.basename(f)):32} {meta.get('agentType', '?'):18} turns={turns} tokens={fmt(total)} maxctx={fmt(maxctx)} {model}")
        return
    for f in sorted(glob.glob(base + "*.jsonl")):
        sid = os.path.basename(f)[:-6]
        turns, total, _, _ = scan(f)
        subs = glob.glob(f"{base}{sid}/subagents/**/agent-*.jsonl", recursive=True)
        sub_turns = sub_total = 0
        for s in subs:
            t, tot, _, _ = scan(s)
            sub_turns += t
            sub_total += tot
        print(f"{sid[:8]} turns={turns} main={fmt(total)} subs={len(subs)}/{sub_turns}t subtokens={fmt(sub_total)}")


if __name__ == "__main__":
    main()
