"""Vault v2 shared logic: config, project/vault resolution, layout checks, index generation.

Spec: docs/superpowers/specs/2026-12-13-vault-v2-design.md. Python 3 stdlib only.
"""
import datetime
import json
import os
import re
import subprocess
from pathlib import Path

TEMPLATES = (Path(__file__).resolve().parent.parent
             / "packs" / "context-management" / "templates" / "repo-vault")
REQUIRED = ["CLAUDE.md", "_index.md", "log.md", "raw/_index.md", "wiki/_index.md",
            "wiki/overview.md", "output/_index.md"]
# Besides dot folders. evidence = raw artifact runs (screenshots, json), not notes.
SKIP_DIRS = {"_templates", "node_modules", "evidence"}
INDEX_NAMES = ("_index.md", "index.md")
MAX_CLAUDE_MD_LINES = 300
STALE_DIRTY_DAYS = 7


def home():
    return Path(os.path.expanduser("~"))


def load_config():
    """User config written at setup; defaults to repo mode when absent."""
    path = Path(os.environ.get("CLAUDE_VAULT_CONFIG",
                               str(home() / ".config" / "claude-vault" / "config.json")))
    cfg = {"mode": "repo", "root": "~/vault", "projects_root": "~/projects"}
    if path.is_file():
        try:
            cfg.update(json.loads(path.read_text(encoding="utf-8")))
        except ValueError:
            cfg["error"] = "unreadable config {}".format(path)
    for key in ("root", "projects_root"):
        cfg[key] = Path(os.path.expanduser(cfg[key])).resolve()
    return cfg


def slug(name):
    """Project folder name -> central vault folder name (lowercase kebab-case)."""
    name = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "-", name)
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def _under(path, parent):
    return path == parent or parent in path.parents


def git_main_root(path):
    """Root of the main worktree (linked worktrees map to their main repo), or None."""
    out = _git_lines(path, "rev-parse", "--path-format=absolute", "--git-common-dir", timeout=5)
    common = Path(out[0].strip()) if out else None
    return common.parent.resolve() if common and common.name == ".git" else None


def is_vault(folder):
    """A folder that is itself a vault (e.g. a runtime vault repo), not a project."""
    return (folder / "_index.md").is_file() and (folder / "wiki").is_dir()


def _vault_for(cfg, root, name):
    local = root / "vault"
    if local.is_dir() or cfg["mode"] != "sync":
        return local
    return cfg["root"] / "projects" / name


def _find_marker(start, top):
    """Nearest ancestor of start (below top) holding .claude/vault.json -> (folder, marker)."""
    for anc in [start, *start.parents]:
        if anc == top or top not in anc.parents:
            return None
        if (anc / ".claude" / "vault.json").is_file():
            return anc, anc / ".claude" / "vault.json"
    return None


def _apply_marker(res, cfg, anc, marker):
    """Fill res from a marker. A marker with path or reason keeps the vault local; it may never
    point outside its project folder or into the synced root."""
    try:
        data = json.loads(marker.read_text(encoding="utf-8"))
    except ValueError:
        data = {"error": "unreadable marker {}".format(marker)}
    name = slug(str(data.get("project") or anc.name))
    res.update(project=name or None, root=str(anc), source="marker")
    if data.get("error") or not name:
        res["error"] = data.get("error") or "marker gives an empty project name: {}".format(marker)
        return
    if data.get("path") or data.get("reason"):
        vault = (anc / os.path.expanduser(str(data.get("path") or "vault"))).resolve()
        res["exception"] = str(data.get("reason") or "local")
        if not _under(vault, anc):
            res["error"] = "marker path escapes the project folder: {}".format(marker)
            return
        if _under(vault, cfg["root"]):
            res["error"] = "local-exception vault lies inside the synced root: {}".format(vault)
            return
    else:
        vault = _vault_for(cfg, anc, name)
    res["vault"] = str(vault)


def resolve(path, cfg=None):
    """Which project a directory belongs to and where its vault is (dict, JSON-safe).

    An "error" key means the project could not be resolved safely (vault is then None).
    """
    cfg = cfg or load_config()
    here = Path(path).expanduser().resolve()
    res = {"mode": cfg["mode"], "dir": str(here), "project": None, "root": None, "vault": None,
           "source": None, "exception": None, "not_migrated": False}
    if cfg.get("error"):
        res["error"] = cfg["error"]
    vroot, proot, top = cfg["root"], cfg["projects_root"], home().resolve()

    if _under(here, vroot):
        parts = here.relative_to(vroot).parts
        if len(parts) >= 2 and parts[0] == "projects":
            central = vroot / "projects" / parts[1]
            res.update(project=parts[1], root=str(central), vault=str(central), source="central")
        else:
            res["source"] = "vault-root"
        return res

    root = git_main_root(here)
    if root is not None and (root == top or not _under(root, top)):
        root = None
    found = _find_marker(here, top) or (_find_marker(root, top) if root else None)
    if found:
        _apply_marker(res, cfg, *found)
        return _finish(res, cfg)

    source = "git"
    if root is None:
        source = "folder"
        for anc in [here, *here.parents]:
            if anc == proot or not _under(anc, proot):
                break
            if (anc / "CLAUDE.md").is_file() or (anc / "vault").is_dir():
                root = anc
                break
    if root is None:
        res["source"] = "workspace" if _under(here, proot) else None
        return res
    if is_vault(root):
        res["source"] = "vault-root"
        return res
    name = slug(root.name)
    if not name:
        res.update(root=str(root), source=source,
                   error="folder name gives an empty project name: {}".format(root))
        return res
    vault = _vault_for(cfg, root, name)
    worktree = _git_lines(here, "rev-parse", "--show-toplevel", timeout=5) if source == "git" else None
    if worktree and Path(worktree[0]).resolve() != root and (Path(worktree[0]) / "vault").is_dir():
        vault = Path(worktree[0]).resolve() / "vault"  # linked worktree: its own checkout of vault/
    res.update(project=name, root=str(root), vault=str(vault), source=source)
    return _finish(res, cfg)


def _finish(res, cfg):
    if cfg["mode"] == "sync" and res["exception"] is None and res["vault"]:
        res["not_migrated"] = Path(res["vault"]).parent != cfg["root"] / "projects"
    return res


# --- checks ---------------------------------------------------------------------------------

def _is_note_dir(name):
    return name not in SKIP_DIRS and not name.startswith(".")


def note_folders(vault):
    """Folders below the vault that hold notes (directly or deeper) and therefore need an index."""
    vault = Path(vault)
    entries = []
    for folder, dirs, files in os.walk(vault):
        dirs[:] = sorted(d for d in dirs if _is_note_dir(d))
        own = any(f.endswith(".md") and f not in INDEX_NAMES for f in files)
        entries.append((Path(folder), list(dirs), own))
    deep = {}
    for folder, dirs, own in reversed(entries):  # children before parents
        deep[folder] = own or any(deep.get(folder / d) for d in dirs)
    return [f for f, _, _ in entries if f != vault and deep[f]]


def _git_lines(root, *args, timeout=10):
    try:
        out = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True,
                             timeout=timeout)
    except (OSError, subprocess.SubprocessError):
        return None
    return out.stdout.splitlines() if out.returncode == 0 else None


def check(res, today=None):
    """Findings for one resolved project: list of (level, message); level ERROR|WARN|INFO."""
    if res.get("error"):
        return [("ERROR", res["error"])]
    if not res["project"]:
        return []
    found = []
    vault = Path(res["vault"])
    root = Path(res["root"])
    if not vault.is_dir():
        return [("ERROR", "no vault at {} — run `vault-scaffold {}`".format(vault, root))]
    if res["not_migrated"]:
        found.append(("WARN", "local vault in sync mode: if this project's data may be synced, move "
                      "it to {}/projects/{}; if it must stay local, declare it in "
                      ".claude/vault.json (path + reason) — ask the user"
                      .format(load_config()["root"], res["project"])))
    missing = [r for r in REQUIRED if not (vault / r).exists()]
    if missing:
        found.append(("ERROR", "missing {} (vault-doctor --fix)".format(", ".join(missing[:6]))))
    if (vault / "index.md").exists() and not (vault / "_index.md").exists():
        found.append(("WARN", "legacy index.md layout"))
    no_index = [f for f in note_folders(vault) if not (f / "_index.md").exists()]
    if no_index:
        found.append(("WARN", "{} folders without _index.md, e.g. {} (vault-doctor --fix)".format(
            len(no_index), no_index[0].relative_to(vault))))
    if res["source"] != "central":
        claude_md = root / "CLAUDE.md"
        if not claude_md.is_file():
            found.append(("WARN", "project CLAUDE.md missing"))
        else:
            lines = len(claude_md.read_text(encoding="utf-8", errors="ignore").splitlines())
            if lines > MAX_CLAUDE_MD_LINES:
                found.append(("WARN", "CLAUDE.md has {} lines (> {}) — move detail into the vault"
                              .format(lines, MAX_CLAUDE_MD_LINES)))
        dirty = _git_lines(root, "status", "--porcelain")
        if dirty is None:
            found.append(("INFO", "not a git repository"))
        elif dirty:
            now = today or datetime.date.today()
            paths = [root / line[3:].split(" -> ")[-1].strip('"') for line in dirty]
            ages = [(now - datetime.date.fromtimestamp(p.stat().st_mtime)).days
                    for p in paths if p.exists()]
            if ages and max(ages) > STALE_DIRTY_DAYS:
                found.append(("WARN", "{} uncommitted changes, oldest {} days".format(
                    len(dirty), max(ages))))
    return found


# --- fixing ---------------------------------------------------------------------------------

def _title(note):
    text = note.read_text(encoding="utf-8", errors="ignore")
    m = re.search(r"^title:\s*['\"]?(.+?)['\"]?\s*$", text, re.M) or re.search(r"^# (.+)$", text, re.M)
    return m.group(1).strip() if m else note.stem


def write_missing_indexes(vault):
    """Create _index.md in note folders lacking one (newest first). Never overwrites."""
    created = []
    for folder in note_folders(Path(vault)):
        index = folder / "_index.md"
        if index.exists():
            continue
        notes = sorted((p for p in folder.glob("*.md") if p.name not in INDEX_NAMES),
                       key=lambda p: p.stat().st_mtime, reverse=True)
        subs = sorted(d.name for d in folder.iterdir() if d.is_dir() and _is_note_dir(d.name))
        lines = ["# {}".format(folder.name), "", "Generated by vault-doctor --fix; keep newest first.", ""]
        lines += ["- [[{}/_index]] — folder".format(s) for s in subs]
        lines += ["- [[{}]] — {} ({})".format(n.stem, _title(n),
                  datetime.date.fromtimestamp(n.stat().st_mtime).isoformat()) for n in notes]
        with open(index, "x", encoding="utf-8") as handle:
            handle.write("\n".join(lines) + "\n")
        created.append(index)
    return created


def candidate_projects(proot):
    """Project folders in the workspace: top level plus git repos / CLAUDE.md one level down."""
    out = []
    for top in sorted(p for p in Path(proot).iterdir() if p.is_dir() and not p.name.startswith(".")):
        out.append(top)
        for sub in sorted(p for p in top.iterdir() if p.is_dir() and not p.name.startswith(".")):
            if sub.name != "vault" and any((sub / m).exists() for m in (".git", "CLAUDE.md", "vault")):
                out.append(sub)
    return out


# --- scaffolding ----------------------------------------------------------------------------

NOTE_TEMPLATES = "_templates"  # copied verbatim: their placeholders are filled per note later
IGNORED_NAMES = {".DS_Store"}


def template_files():
    """Template files as POSIX paths relative to the template root, sorted."""
    if not TEMPLATES.is_dir():
        raise FileNotFoundError("template folder missing: {}".format(TEMPLATES))
    return [p.relative_to(TEMPLATES).as_posix() for p in sorted(TEMPLATES.rglob("*"))
            if p.is_file() and p.name not in IGNORED_NAMES]


def render(rel, project, stamp):
    text = (TEMPLATES / rel).read_text(encoding="utf-8")
    if rel.split("/", 1)[0] == NOTE_TEMPLATES:
        return text
    return text.replace("{{project}}", project).replace("{{date}}", stamp)


def scaffold_vault(vault, project, today=None):
    """Create missing folders/files of the canonical layout in vault; never overwrite."""
    vault = Path(vault)
    stamp = (today or datetime.date.today()).isoformat()
    files = template_files()
    created = register_central(vault, project, stamp)
    if not vault.exists():
        vault.mkdir(parents=True)
        created.append(vault)
    for rel in files:
        dest = vault / rel
        for parent in reversed(dest.relative_to(vault).parents):
            folder = vault / parent
            if not folder.exists():
                folder.mkdir()
                created.append(folder)
        if dest.exists():
            continue
        with open(str(dest), "x", encoding="utf-8") as handle:
            handle.write(render(rel, project, stamp))
        created.append(dest)
    return created


def register_central(vault, project, stamp):
    """For a vault under <root>/projects/: ensure projects/_index.md and list the project once."""
    cfg = load_config()
    projects = cfg["root"] / "projects"
    if vault.resolve().parent != projects.resolve():
        return []
    created = []
    index = projects / "_index.md"
    if not index.exists():
        projects.mkdir(parents=True, exist_ok=True)
        index.write_text("# projects\n\nOne folder per project (vault v2, sync mode); newest first.\n\n",
                         encoding="utf-8")
        created.append(index)
    line = "- [[{}/_index|{}]] — added {}".format(vault.name, project, stamp)
    text = index.read_text(encoding="utf-8")
    if "[[{}/_index|".format(vault.name) not in text:
        head, sep, rest = text.partition("\n\n- ")
        index.write_text(head + "\n\n" + line + "\n" + (sep.lstrip("\n") + rest if sep else ""),
                         encoding="utf-8")
    return created
