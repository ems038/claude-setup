#!/usr/bin/env python3
"""Build the paper review view: a single HTML page that shows a LaTeX manuscript
block by block with the changes against a baseline, the comment each change answers,
reviewer findings with proposed wording, and places for the author's decisions.

Usage: python3 build.py config.json
Config keys: title, eyebrow, baseline, final, out, stages [{id, path}] (snapshots in
order; a block is attributed to the first stage that contains it), flat_stage (id of a
stage whose changes are attributed by substring), flat_map [[substring, unit]],
comments {unit: quote}, findings (path to JSON list: id, who, unit, find, problem,
proposal, stance, note), facts [[label, value]].
"""
import difflib
import html
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).parent
SKILLS = Path.home() / ".claude" / "skills"
ENVS = ("table", "figure", "equation", "align", "align*", "multline", "enumerate",
        "itemize", "description", "abstract")
HEAD = re.compile(r"^\\(section|subsection|subsubsection)\*?\{")


def body_lines(path):
    lines = Path(path).read_text().split("\n")
    start = next(i for i, l in enumerate(lines) if l.startswith("\\begin{abstract}"))
    end = next((i for i, l in enumerate(lines) if l.startswith("\\printbibliography")), len(lines))
    return [(i + 1, l) for i, l in enumerate(lines[start:end], start)]


def blocks_of(path):
    out, cur, depth, env = [], [], 0, None

    def flush():
        nonlocal cur, env
        if cur:
            src = "\n".join(l for _, l in cur).strip("\n")
            if src.strip():
                out.append({"line": cur[0][0], "src": src, "env": env})
        cur, env = [], None

    for no, line in body_lines(path):
        s = line.strip()
        if s.startswith("%"):
            continue
        if depth == 0 and HEAD.match(s):
            flush()
            cur = [(no, line)]
            if s.count("{") > s.count("}"):
                env = "head-open"
                continue
            env = "head"
            flush()
            continue
        if env == "head-open":
            cur.append((no, line))
            if sum(l.count("{") - l.count("}") for _, l in cur) <= 0:
                env = "head"
                flush()
            continue
        for m in re.finditer(r"\\(begin|end)\{([a-z*]+)\}", s):
            if m.group(2) in ENVS:
                if m.group(1) == "begin":
                    if depth == 0:
                        if cur and m.group(2) not in ("enumerate", "itemize", "description"):
                            flush()
                        env = env or m.group(2)
                    depth += 1
                else:
                    depth = max(0, depth - 1)
        if not s and depth == 0:
            flush()
            continue
        cur.append((no, line))
        if depth == 0 and env in ("table", "figure", "equation", "align", "align*", "multline", "abstract"):
            flush()
    flush()
    return out


CITES = {}
ACC = {"'": "\u0301", "`": "\u0300", '"': "\u0308", "^": "\u0302", "~": "\u0303", "v": "\u030c", "c": "\u0327", "u": "\u0306", "r": "\u030a"}


def detex(t):
    import unicodedata
    t = re.sub(r"\{?\\([\'`\"^~]|[vcur](?![a-z]))\s*\{?\\?([A-Za-z])\}?\}?", lambda m: unicodedata.normalize("NFC", m.group(2) + ACC[m.group(1)]), t)
    return re.sub(r"[{}\\]", "", t).strip()


def load_bib(path):
    text = Path(path).read_text()
    for m in re.finditer(r"@\w+\{([^,\s]+),(.*?)\n\}", text, re.S):
        key, body = m.group(1), m.group(2)
        au = re.search(r"\bauthor\s*=\s*\{(.*)\},?\s*\n", body)
        yr = re.search(r"\byear\s*=\s*\{?(\d{4})", body)
        names = [a.strip() for a in re.split(r"\s+and\s+", au.group(1))] if au else []
        fam = [detex(n.split(",")[0] if "," in n else (n[1:-1] if n.startswith("{") else n.split()[-1])) for n in names if n]
        label = (fam[0] + (" et al." if len(fam) > 1 else "")) if fam else key
        CITES[key] = (label, yr.group(1) if yr else "n.d.")


def cite(keys, narrative):
    out = []
    for k in keys:
        name, year = CITES.get(k.strip(), (k.strip(), ""))
        out.append("%s (%s)" % (name, year) if narrative else "%s, %s" % (name, year))
    return ("⟪" + "; ".join(out) + "⟫") if narrative else ("⟦" + "; ".join(out) + "⟧")


def braces(text, cmd):
    """Return the balanced argument of the first \\cmd{...} in text, or ''."""
    i = text.find("\\" + cmd + "{")
    if i < 0:
        return ""
    j = i + len(cmd) + 2
    depth, k = 1, j
    while k < len(text) and depth:
        depth += text[k] == "{"
        depth -= text[k] == "}"
        k += 1
    return text[j:k - 1]


def plain(src, marks=False):
    t = src
    if marks:
        for _ in range(3):
            t = re.sub(r"\\(?:emph|textit)\{([^{}]*)\}", "⟨i⟩\\1⟨/i⟩", t)
            t = re.sub(r"\\textbf\{([^{}]*)\}", "⟨b⟩\\1⟨/b⟩", t)
    t = re.sub(r"(?m)(?<!\\)%.*$", "", t)
    t = re.sub(r"\\label\{[^}]*\}", "", t)
    t = re.sub(r"\\(?:parencite|cite)\{([^}]*)\}", lambda m: cite(m.group(1).split(","), False), t)
    t = re.sub(r"\\textcite\{([^}]*)\}", lambda m: cite(m.group(1).split(","), True), t)
    t = re.sub(r"\\(?:ref|eqref)\{([^}]*)\}", lambda m: "→" + m.group(1).split(":")[-1], t)
    t = re.sub(r"\\(?:begin|end)\{[a-z*]+\}(\[[^\]]*\])?(\{[^}]*\})?", "", t)
    t = re.sub(r"\\item\[([^\]]*)\]", r"\n• \1 ", t)
    t = t.replace("\\item", "\n•")
    for _ in range(4):
        t = re.sub(r"\\enquote\{([^{}]*)\}", "“\\1”", t)
        t = re.sub(r"\\(?:emph|textbf|textit|text|enquote|mbox|textsc)\{([^{}]*)\}", r"\1", t)
        t = re.sub(r"\\(?:section|subsection|subsubsection|paragraph)\*?\{([^{}]*)\}", r"\1", t)
    t = t.replace("~", " ").replace("\\&", "&").replace("\\%", "%").replace("\\$", "$").replace("{,}", ",")
    t = t.replace("\\,", " ").replace("``", "“").replace("''", "”").replace("\\S", "§").replace("\\ ", " ")
    t = re.sub(r"(?<=\d)--(?=\d)", "–", t)
    t = re.sub(r"\\(?:vspace|hspace|fontsize|leftskip|rightskip)\*?(?:\{[^{}]*\})*(?:=[0-9a-z.]+)?", "", t)
    t = re.sub(r"\\(?:noindent|selectfont|bfseries|par|centering|small|footnotesize|clearpage|toprule|midrule|bottomrule|addlinespace)\b", "", t)
    t = re.sub(r"\\\\(\[[^\]]*\])?", " ", t)
    t = re.sub(r"\n(?!•)", " ", t)
    if "KEYWORDS" in t:
        t = re.sub(r"[{}]", "", t).replace("KEYWORDS", "Keywords:")
    t = re.sub(r"[ \t]+", " ", t)
    return t.strip()


def norm(src):
    return re.sub(r"\s+", " ", plain(src)).strip()


def esc(t):
    t = html.escape(t, quote=False)
    t = t.replace("⟨i⟩", "<em>").replace("⟨/i⟩", "</em>").replace("⟨b⟩", "<strong>").replace("⟨/b⟩", "</strong>")
    t = re.sub(r"⟦([^⟧]*)⟧", r'<span class="cite">\1</span>', t)
    t = re.sub(r"⟪([^⟫]*)⟫", r'<span class="cite t">\1</span>', t)
    return t.replace("\n", "<br>")


def word_diff(a, b):
    ta, tb = re.findall(r"\S+|\s+", a), re.findall(r"\S+|\s+", b)
    sm = difflib.SequenceMatcher(None, ta, tb, autojunk=False)
    out = []
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "equal":
            out.append(html.escape("".join(tb[j1:j2]), quote=False))
            continue
        if i2 > i1:
            out.append("<del>" + html.escape("".join(ta[i1:i2]), quote=False) + "</del>")
        if j2 > j1:
            out.append("<ins>" + html.escape("".join(tb[j1:j2]), quote=False) + "</ins>")
    return "".join(out).replace("\n", "<br>").replace("⟦", "(").replace("⟧", ")").replace("⟪", "").replace("⟫", "")


def group_end(text, i):
    """Index after the balanced {...} group that starts at text[i]."""
    depth, k = 0, i
    while k < len(text):
        depth += text[k] == "{"
        depth -= text[k] == "}"
        k += 1
        if depth == 0:
            break
    return k


def table_html(src):
    m = re.search(r"\\begin\{(tabularx?|tabular)\}", src)
    if not m:
        return ""
    i = m.end()
    for _ in range(2 if m.group(1) == "tabularx" else 1):
        while i < len(src) and src[i].isspace():
            i += 1
        if i < len(src) and src[i] == "{":
            i = group_end(src, i)
    j = src.find("\\end{" + m.group(1) + "}", i)
    body = re.sub(r"(?m)(?<!\\)%.*$", "", src[i:j])
    body = re.sub(r"\\(toprule|midrule|bottomrule|addlinespace|hline)(\[[^\]]*\])?", "", body)
    rows, first = [], True
    for row in re.split(r"\\\\(?:\[[^\]]*\])?", body):
        if not row.strip():
            continue
        cells = []
        for cell in re.split(r"(?<!\\)&", row):
            span = 1
            mc = re.match(r"\s*\\multicolumn\{(\d+)\}", cell)
            if mc:
                span = int(mc.group(1))
                k = group_end(cell, cell.index("{", mc.end()))
                cell = cell[k:].strip()
                cell = cell[1:group_end(cell, 0) - 1] if cell.startswith("{") else cell
            tag = "th" if first else "td"
            cells.append("<%s%s>%s</%s>" % (tag, ' colspan="%d"' % span if span > 1 else "", esc(plain(cell, True)), tag))
        rows.append("<tr>" + "".join(cells) + "</tr>")
        first = False
    return '<div class="tbl-wrap"><table>' + "".join(rows) + "</table></div>"


def rich(b, pages):
    """Typeset-like HTML of one block."""
    src, k = b["src"], b["kind"]
    if k == "math":
        return '<div class="eq">' + html.escape(re.sub(r"\\label\{[^}]*\}", "", src), quote=False) + "</div>"
    if k in ("table", "figure"):
        cap = esc(plain(braces(src, "caption"), True))
        inner = ""
        if k == "table":
            inner = table_html(src)
        else:
            img = re.search(r"\\includegraphics(?:\[[^\]]*\])?\{([^}]*)\}", src)
            if img:
                inner = '<img alt="" src="%s">' % html.escape(img.group(1))
            else:
                pg = pages.get(norm(braces(src, "caption"))[:40])
                inner = ('<img alt="" src="%s">' % pg) if pg else '<p class="muted">Diagram (TikZ), viz PDF.</p>'
        label = "Table" if k == "table" else "Figure"
        return '<figure class="fl"><figcaption><b>%s.</b> %s</figcaption>%s</figure>' % (label, cap, inner)
    return esc(plain(src, True))


def two_sided(a, b):
    """Before text with deletions marked, after text with insertions marked, and the number of changed words."""
    ta, tb = re.findall(r"\S+|\s+", a), re.findall(r"\S+|\s+", b)
    sm = difflib.SequenceMatcher(None, ta, tb, autojunk=False)
    before, after, n = [], [], 0
    e = lambda xs: html.escape("".join(xs), quote=False)
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "equal":
            before.append(e(ta[i1:i2]))
            after.append(e(tb[j1:j2]))
            continue
        if i2 > i1:
            before.append("<del>" + e(ta[i1:i2]) + "</del>")
        if j2 > j1:
            after.append("<ins>" + e(tb[j1:j2]) + "</ins>")
        n += max(sum(1 for x in ta[i1:i2] if x.strip()), sum(1 for x in tb[j1:j2] if x.strip()))
    fix = lambda t: t.replace("\n", "<br>").replace("⟦", "(").replace("⟧", ")").replace("⟪", "").replace("⟫", "")
    return fix("".join(before)), fix("".join(after)), n


def quiet_diff(a, b, small=2):
    """Inline diff for readers: citation changes and hunks of at most `small` words are not marked.
    Returns the HTML and the number of marked hunks."""
    tok = lambda t: re.findall(r"⟦[^⟧]*⟧|⟪[^⟫]*⟫|\S+|\s+", t)
    key = lambda x: "⟦⟧" if x[0] in "⟦⟪" else x
    ta, tb = tok(a), tok(b)
    sm = difflib.SequenceMatcher(None, [key(x) for x in ta], [key(x) for x in tb], autojunk=False)
    words = lambda xs: sum(1 for x in xs if x.strip() and x[0] not in "⟦⟪")
    out, marked = [], 0
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        new = esc("".join(tb[j1:j2]))
        if op == "equal" or max(words(ta[i1:i2]), words(tb[j1:j2])) <= small:
            out.append(new)
            continue
        marked += 1
        if i2 > i1:
            out.append("<del>" + esc("".join(ta[i1:i2])) + "</del>")
        if j2 > j1:
            out.append("<ins>" + new + "</ins>")
    return "".join(out), marked


def kind_of(b):
    s = b["src"].lstrip()
    m = HEAD.match(s)
    if m:
        return {"section": "h1", "subsection": "h2", "subsubsection": "h3"}[m.group(1)]
    if b["env"] in ("table", "figure"):
        return b["env"]
    if b["env"] in ("equation", "align", "align*", "multline"):
        return "math"
    if s.startswith("\\begin{abstract}"):
        return "abstract"
    return "para"


def main():
    cfg = json.loads(Path(sys.argv[1]).read_text())
    if cfg.get("bib"):
        load_bib(cfg["bib"])
    base, fin = blocks_of(cfg.get("baseline") or cfg["final"]), blocks_of(cfg["final"])
    for b in base + fin:
        b["n"] = norm(b["src"])
        b["kind"] = kind_of(b)
    base = [b for b in base if re.search(r"[A-Za-z]{3}", b["n"])]
    fin = [b for b in fin if re.search(r"[A-Za-z]{3}", b["n"])]

    pages = {}
    outdir = Path(cfg["out"]).parent
    if cfg.get("pdf"):
        import subprocess
        n = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", cfg["pdf"]], capture_output=True, text=True).stdout).group(1))
        text = [re.sub(r"\s+", " ", subprocess.run(["pdftotext", "-f", str(p), "-l", str(p), cfg["pdf"], "-"], capture_output=True, text=True).stdout) for p in range(1, n + 1)]
        for b in fin:
            if b["kind"] == "figure" and "includegraphics" not in b["src"]:
                key = norm(braces(b["src"], "caption"))[:40]
                hit = next((p for p, t in enumerate(text, 1) if re.sub(r"[^A-Za-z]", "", key)[:25] in re.sub(r"[^A-Za-z]", "", t)), None)
                if hit:
                    (outdir / "pages").mkdir(exist_ok=True)
                    subprocess.run(["pdftoppm", "-png", "-r", "80", "-f", str(hit), "-l", str(hit), "-singlefile", cfg["pdf"], str(outdir / "pages" / ("p%d" % hit))])
                    pages[key] = "pages/p%d.png" % hit

    stages = [(s["id"], {norm(x["src"]) for x in blocks_of(s["path"])}) for s in cfg.get("stages", [])]
    flat = cfg.get("flat_stage")
    flat_map = cfg.get("flat_map", [])

    def unit_of(b):
        for sid, texts in stages:
            if b["n"] in texts:
                if sid == flat:
                    hits = [u for sub, u in flat_map if sub in b["src"]]
                    return sorted(set(hits), key=hits.index) or [sid]
                return [sid]
        hits = [u for sub, u in flat_map if sub in b["src"]]
        return sorted(set(hits), key=hits.index)

    sm = difflib.SequenceMatcher(None, [b["n"] for b in base], [b["n"] for b in fin], autojunk=False)
    rows = []
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "equal":
            rows += [("same", None, fin[j]) for j in range(j1, j2)]
            continue
        olds, news = list(base[i1:i2]), list(fin[j1:j2])
        pairs, used = {}, set()
        for nb in news:
            best, score = None, 0.55
            for k, ob in enumerate(olds):
                if k in used or ob["kind"] != nb["kind"]:
                    continue
                r = difflib.SequenceMatcher(None, ob["n"], nb["n"], autojunk=False).ratio()
                if r > score:
                    best, score = k, r
            if best is not None:
                used.add(best)
                pairs[id(nb)] = olds[best]
        for k, ob in enumerate(olds):
            if k not in used:
                rows.append(("removed", ob, None))
        for nb in news:
            rows.append(("changed", pairs[id(nb)], nb) if id(nb) in pairs else ("added", None, nb))

    # a block that left one place and arrived at another with small edits is a move, not a removal plus an addition
    gone = [r for r in rows if r[0] == "removed"]
    taken = set()
    for k, (status, ob, nb) in enumerate(rows):
        if status != "added" or len(nb["n"]) < 60:
            continue
        best, score = None, 0.6
        for g in gone:
            if id(g) in taken or g[1]["kind"] != nb["kind"] or g[1]["n"] == nb["n"]:
                continue
            r = difflib.SequenceMatcher(None, g[1]["n"], nb["n"], autojunk=False).quick_ratio()
            if r > score and difflib.SequenceMatcher(None, g[1]["n"], nb["n"], autojunk=False).ratio() > score:
                best, score = g, r
        if best is not None:
            taken.add(id(best))
            best[1]["moved"] = True
            rows[k] = ("movedchg", best[1], nb)
    removed = {r[1]["n"]: r for r in rows if r[0] == "removed"}
    out = []
    for status, ob, nb in rows:
        if status == "added" and nb["n"] in removed:
            status = "moved"
            removed[nb["n"]][1]["moved"] = True
            ob = removed[nb["n"]][1]
        b = nb or ob
        import hashlib
        item = {"s": "moved" if status == "movedchg" else status, "k": b["kind"], "line": b["line"], "src": b["src"]}
        item["id"] = ("r" if status == "removed" else "c") + hashlib.md5(b["n"].encode()).hexdigest()[:10]
        if status in ("moved", "movedchg") and ob is not None:
            item["from"] = ob["line"]
            item["same"] = status == "moved"
        if nb is not None:
            item["after"] = rich(nb, pages)
            item["u"] = unit_of(nb) if status != "same" else []
        if ob is not None and status in ("changed", "removed", "movedchg"):
            item["before"] = rich(ob, pages)
            item["bsrc"] = ob["src"]
            item["bline"] = ob["line"]
        if status in ("changed", "movedchg") and b["kind"] in ("para", "abstract", "h1", "h2", "h3"):
            item["diff"] = word_diff(plain(ob["src"]), plain(nb["src"]))
            item["bd"], item["ad"], item["w"] = two_sided(plain(ob["src"]), plain(nb["src"]))
            item["sdiff"], item["sw"] = quiet_diff(plain(ob["src"], True), plain(nb["src"], True))
        out.append((item, ob))
    blocks = []
    for item, ob in out:
        if item["s"] == "removed" and ob.get("moved"):
            item["s"] = "movedfrom"
        item["i"] = len(blocks)
        blocks.append(item)

    num, app = [0, 0, 0], False
    for item in blocks:
        if item["s"] in ("removed", "movedfrom"):
            continue
        if item["k"] == "h1":
            if "Mathematical details" in item["src"] and not app:
                app, num = True, [0, 0, 0]
            num = [num[0] + 1, 0, 0]
            item["no"] = (chr(64 + num[0]) if app else str(num[0]))
        elif item["k"] == "h2":
            num = [num[0], num[1] + 1, 0]
            item["no"] = "%s.%d" % (chr(64 + num[0]) if app else num[0], num[1])
        elif item["k"] == "h3":
            num[2] += 1
            item["no"] = "%s.%d.%d" % (chr(64 + num[0]) if app else num[0], num[1], num[2])

    findings = json.loads(Path(cfg["findings"]).read_text()) if cfg.get("findings") else []
    for f in findings:
        f["block"] = next((b["i"] for b in blocks if b["s"] not in ("removed", "movedfrom") and f.get("find") and f["find"] in b["src"]), None)
        if f["block"] is None:
            print("finding not anchored:", f["id"], file=sys.stderr)
            continue
        pb = re.sub(r"\s+", " ", plain(blocks[f["block"]]["src"]))
        pf = re.sub(r"\s+", " ", plain(f["find"]))
        i = pb.find(pf)
        if i < 0:
            f["quote"] = pf
            continue
        start = pb.rfind(". ", 0, i) + 2 if pb.rfind(". ", 0, i) >= 0 else 0
        end = i + len(pf) - 1 if pf.endswith(".") else pb.find(". ", i + len(pf))
        f["quote"] = pb[start:(end + 1 if end >= 0 else len(pb))][:600]

    data = {"title": cfg["title"], "eyebrow": cfg.get("eyebrow", ""), "facts": cfg.get("facts", []),
            "comments": cfg.get("comments", {}), "blocks": blocks, "findings": findings}
    page = (HERE / "template.html").read_text()
    page = page.replace("/*KIT*/", (SKILLS / "review-artifact-kit" / "kit.css").read_text())
    page = page.replace("/*DATA*/", json.dumps(data, ensure_ascii=False).replace("<", "\\u003c"))
    page = page.replace("/*ANNOTATE*/", (SKILLS / "artifact-annotate" / "annotate.js").read_text())
    page = page.replace("__TITLE__", html.escape(cfg["title"]))
    Path(cfg["out"]).write_text(page)
    if cfg.get("share"):
        sh = cfg["share"]
        keep = ("s", "k", "line", "after", "before", "u", "sdiff", "sw", "from", "same", "no", "i")
        sdata = {"title": sh["title"], "eyebrow": sh.get("eyebrow", ""), "facts": sh.get("facts", []), "comments": cfg.get("comments", {}),
                 "done": sh.get("done", {}), "minor": sh.get("minor_words", 3),
                 "blocks": [{k: b[k] for k in keep if k in b} for b in blocks]}
        sp = (HERE / "share.html").read_text()
        sp = sp.replace("/*KIT*/", (SKILLS / "review-artifact-kit" / "kit.css").read_text())
        sp = sp.replace("/*DATA*/", json.dumps(sdata, ensure_ascii=False).replace("<", "\\u003c"))
        sp = sp.replace("/*ANNOTATE*/", (SKILLS / "artifact-annotate" / "annotate.js").read_text())
        sp = sp.replace("__TITLE__", html.escape(sh["title"]))
        Path(sh["out"]).write_text(sp)
        print("share page", round(len(sp) / 1024), "KB")
    c = {}
    for b in blocks:
        c[b["s"]] = c.get(b["s"], 0) + 1
    print(len(blocks), "blocks", c, len(findings), "findings", round(len(page) / 1024), "KB")


if __name__ == "__main__":
    main()
