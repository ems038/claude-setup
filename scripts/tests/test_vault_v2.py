"""Tests for vault v2: resolution, vault-doctor, session-load and commit-guard hooks.

Run: uvx pytest scripts/tests
"""
import json
import shutil
import os
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
SCRIPTS = REPO / "scripts"
HOOKS = REPO / "claude" / "hooks"
sys.path.insert(0, str(SCRIPTS))
import vaultlib  # noqa: E402


def setup_home(tmp_path, mode="sync"):
    home = tmp_path / "home"
    (home / "projects").mkdir(parents=True)
    (home / "vault" / "wiki").mkdir(parents=True)
    (home / "vault" / "wiki" / "hot.md").write_text("# hot\nlatest work line\n")
    cfg = home / ".config" / "claude-vault" / "config.json"
    cfg.parent.mkdir(parents=True)
    cfg.write_text(json.dumps({"mode": mode, "root": "~/vault", "projects_root": "~/projects"}))
    env = dict(os.environ, HOME=str(home), CLAUDE_VAULT_CONFIG=str(cfg),
               PATH="{}:{}".format(SCRIPTS, os.environ["PATH"]),
               GIT_CONFIG_GLOBAL=str(home / ".gitconfig"))
    (home / ".gitconfig").write_text("[user]\n\tname = t\n\temail = t@t\n[init]\n\tdefaultBranch = main\n")
    return home, env


def git(cwd, *args, env):
    return subprocess.run(["git", "-C", str(cwd), *args], env=env, capture_output=True, text=True, check=True)


def make_repo(home, name, env):
    repo = home / "projects" / name
    repo.mkdir(parents=True)
    (repo / "CLAUDE.md").write_text("# {}\n".format(name))
    git(repo, "init", "-q", env=env)
    git(repo, "add", "-A", env=env)
    git(repo, "commit", "-q", "-m", "init", env=env)
    return repo


def resolve(path, env, monkeypatch):
    for key in ("HOME", "CLAUDE_VAULT_CONFIG", "GIT_CONFIG_GLOBAL"):
        monkeypatch.setenv(key, env[key])
    return vaultlib.resolve(path)


# --- resolution -----------------------------------------------------------------------------

def test_sync_mode_maps_git_repo_to_central_project(tmp_path, monkeypatch):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "MyProject", env)
    (repo / "src").mkdir()
    res = resolve(repo / "src", env, monkeypatch)
    assert res["project"] == "my-project"
    assert res["vault"] == str((home / "vault" / "projects" / "my-project").resolve())
    assert res["root"] == str(repo.resolve())


def test_repo_mode_maps_to_repo_vault(tmp_path, monkeypatch):
    home, env = setup_home(tmp_path, mode="repo")
    repo = make_repo(home, "aios", env)
    res = resolve(repo, env, monkeypatch)
    assert res["vault"] == str((repo / "vault").resolve())


def test_existing_repo_vault_wins_and_is_flagged_in_sync_mode(tmp_path, monkeypatch):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "aios", env)
    (repo / "vault").mkdir()
    res = resolve(repo, env, monkeypatch)
    assert res["vault"] == str((repo / "vault").resolve())
    assert res["not_migrated"] is True


def test_marker_declares_local_exception(tmp_path, monkeypatch):
    home, env = setup_home(tmp_path)
    ws = home / "projects" / "employer"
    (ws / ".claude").mkdir(parents=True)
    (ws / ".claude" / "vault.json").write_text(json.dumps(
        {"project": "employer", "path": "apps/vault", "reason": "employer-confidential"}))
    sub = ws / "apps" / "frontend"
    sub.mkdir(parents=True)
    git(sub, "init", "-q", env=env)
    res = resolve(sub, env, monkeypatch)
    assert res["project"] == "employer"
    assert res["vault"] == str((ws / "apps" / "vault").resolve())
    assert res["exception"] == "employer-confidential"
    assert res["not_migrated"] is False


def test_linked_worktree_maps_to_main_repo(tmp_path, monkeypatch):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "dizertace", env)
    wt = home / "projects" / "dizertace-em2d"
    git(repo, "worktree", "add", "-q", "-b", "feature", str(wt), env=env)
    res = resolve(wt, env, monkeypatch)
    assert res["project"] == "dizertace"


def test_non_git_project_found_by_claude_md(tmp_path, monkeypatch):
    home, env = setup_home(tmp_path)
    proj = home / "projects" / "client_research"
    (proj / "outputs").mkdir(parents=True)
    (proj / "CLAUDE.md").write_text("x")
    res = resolve(proj / "outputs", env, monkeypatch)
    assert res["project"] == "client-research"


def test_workspace_root_and_vault_root_have_no_project(tmp_path, monkeypatch):
    home, env = setup_home(tmp_path)
    assert resolve(home / "projects", env, monkeypatch)["project"] is None
    assert resolve(home / "vault", env, monkeypatch)["project"] is None


def test_inside_central_project_resolves_to_itself(tmp_path, monkeypatch):
    home, env = setup_home(tmp_path)
    p = home / "vault" / "projects" / "aios" / "wiki"
    p.mkdir(parents=True)
    res = resolve(p, env, monkeypatch)
    assert res["project"] == "aios"
    assert res["vault"] == str((home / "vault" / "projects" / "aios").resolve())


# --- doctor ---------------------------------------------------------------------------------

def doctor(env, *args):
    return subprocess.run([sys.executable, str(SCRIPTS / "vault-doctor"), *map(str, args)],
                          env=env, capture_output=True, text=True)


def test_doctor_reports_missing_vault_then_scaffold_makes_it_clean(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "aios", env)
    first = doctor(env, repo)
    assert first.returncode == 1
    assert "no vault" in first.stdout
    made = subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)],
                          env=env, capture_output=True, text=True)
    assert made.returncode == 0, made.stderr
    assert (home / "vault" / "projects" / "aios" / "_index.md").is_file()
    assert not (repo / "vault").exists()
    second = doctor(env, repo)
    assert second.returncode == 0, second.stdout
    assert "OK" in second.stdout


def test_doctor_fix_creates_missing_indexes_without_overwriting(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "phd", env)
    subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)], env=env, check=True,
                   capture_output=True)
    topic = home / "vault" / "projects" / "phd" / "wiki" / "methods"
    topic.mkdir()
    (topic / "survey-design.md").write_text("---\ntitle: Survey design\n---\nbody\n")
    raw_index = home / "vault" / "projects" / "phd" / "raw" / "_index.md"
    raw_index.write_text("custom\n")
    assert "without _index.md" in doctor(env, repo).stdout
    fixed = doctor(env, repo, "--fix")
    assert "CREATED" in fixed.stdout
    index = (topic / "_index.md").read_text()
    assert "[[survey-design]]" in index and "Survey design" in index
    assert raw_index.read_text() == "custom\n"
    assert doctor(env, repo).returncode == 0


def test_doctor_flags_unmigrated_repo_vault_and_long_claude_md(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "oledu", env)
    (repo / "vault").mkdir()
    (repo / "CLAUDE.md").write_text("line\n" * 400)
    out = doctor(env, repo).stdout
    assert "local vault in sync mode" in out
    assert "400 lines" in out


def test_doctor_all_prints_one_row_per_project(tmp_path):
    home, env = setup_home(tmp_path)
    make_repo(home, "aios", env)
    make_repo(home, "b", env)
    out = doctor(env, "--all").stdout
    rows = out.splitlines()
    assert any(r.startswith("aios ") for r in rows) and any(r.startswith("b ") for r in rows)


# --- hooks ----------------------------------------------------------------------------------

def run_hook(name, payload, env):
    return subprocess.run(["bash", str(HOOKS / name)], input=json.dumps(payload), env=env,
                          capture_output=True, text=True)


def test_session_load_stays_under_cap_and_loads_vault_index(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "aios", env)
    subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)], env=env, check=True,
                   capture_output=True)
    (home / "vault" / "wiki" / "hot.md").write_text("# hot\n" + "x" * 50000)
    snap = home / ".claude" / "context-snapshots"
    snap.mkdir(parents=True)
    (snap / "latest.md").write_text('{"type":"bridge-session","ownerAccountUuid":"secret"}\n')
    out = run_hook("session-load.sh", {"cwd": str(repo)}, env)
    assert out.returncode == 0, out.stderr
    ctx = json.loads(out.stdout)["hookSpecificOutput"]["additionalContext"]
    assert len(ctx) <= 9000
    assert "projects/aios/_index.md" in ctx
    assert "ownerAccountUuid" not in ctx


def test_session_load_in_workspace_root_shows_project_table(tmp_path):
    home, env = setup_home(tmp_path)
    make_repo(home, "aios", env)
    out = run_hook("session-load.sh", {"cwd": str(home / "projects")}, env)
    ctx = json.loads(out.stdout)["hookSpecificOutput"]["additionalContext"]
    assert "aios" in ctx and len(ctx) <= 9000


def commit_payload(repo, msg="feat: x"):
    return {"cwd": str(repo), "tool_input": {"command": 'git commit -m "{}"'.format(msg)}}


def test_commit_guard_repo_vault_requires_staged_log(tmp_path):
    home, env = setup_home(tmp_path, mode="repo")
    repo = make_repo(home, "aios", env)
    subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)], env=env, check=True,
                   capture_output=True)
    git(repo, "add", "-A", env=env)
    git(repo, "commit", "-q", "-m", "vault", env=env)
    (repo / "app.py").write_text("x = 1\n")
    git(repo, "add", "app.py", env=env)
    blocked = run_hook("vault-commit-guard.sh", commit_payload(repo), env)
    assert blocked.returncode == 2 and "log.md" in blocked.stderr
    assert run_hook("vault-commit-guard.sh", commit_payload(repo, "fix: y NO-VAULT"), env).returncode == 0
    with open(repo / "vault" / "log.md", "a") as handle:
        handle.write("\n## [2026-12-13] update | app\n")
    git(repo, "add", "vault/log.md", env=env)
    assert run_hook("vault-commit-guard.sh", commit_payload(repo), env).returncode == 0


def test_commit_guard_external_vault_requires_fresh_log(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "aios", env)
    subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)], env=env, check=True,
                   capture_output=True)
    log = home / "vault" / "projects" / "aios" / "log.md"
    os.utime(log, (1, 1))
    assert run_hook("vault-commit-guard.sh", commit_payload(repo), env).returncode == 2
    os.utime(log, None)
    assert run_hook("vault-commit-guard.sh", commit_payload(repo), env).returncode == 0


def test_commit_guard_ignores_repos_without_vault_and_other_commands(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "b", env)
    res = json.loads(doctor(env, "--path", repo).stdout)
    assert res["project"] == "b" and not Path(res["vault"]).exists()
    assert run_hook("vault-commit-guard.sh", commit_payload(repo), env).returncode == 0
    other = {"cwd": str(repo), "tool_input": {"command": "git status"}}
    assert run_hook("vault-commit-guard.sh", other, env).returncode == 0


def test_folder_that_is_itself_a_vault_is_not_a_project(tmp_path, monkeypatch):
    home, env = setup_home(tmp_path)
    runtime = home / "projects" / "aios" / "vault-data"
    (runtime / "wiki").mkdir(parents=True)
    (runtime / "_index.md").write_text("x")
    git(runtime, "init", "-q", env=env)
    assert resolve(runtime / "wiki", env, monkeypatch)["project"] is None


def test_central_scaffold_registers_project_once(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "aios", env)
    for _ in range(2):
        subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)], env=env,
                       check=True, capture_output=True)
    index = (home / "vault" / "projects" / "_index.md").read_text()
    assert index.count("[[aios/_index|aios]]") == 1


# --- review follow-ups ----------------------------------------------------------------------

def write_marker(folder, data):
    (folder / ".claude").mkdir(parents=True, exist_ok=True)
    (folder / ".claude" / "vault.json").write_text(data if isinstance(data, str) else json.dumps(data))


def test_marker_with_reason_only_stays_local(tmp_path, monkeypatch):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "client-x", env)
    write_marker(repo, {"reason": "client NDA"})
    res = resolve(repo, env, monkeypatch)
    assert res["vault"] == str((repo / "vault").resolve())
    assert res["exception"] == "client NDA" and res["not_migrated"] is False


def test_marker_cannot_escape_or_traverse(tmp_path, monkeypatch):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "evil", env)
    write_marker(repo, {"project": "../../.ssh"})
    res = resolve(repo, env, monkeypatch)
    assert res["vault"] == str((home / "vault" / "projects" / "ssh").resolve())
    write_marker(repo, {"path": "../../.ssh", "reason": "x"})
    res = resolve(repo, env, monkeypatch)
    assert res["vault"] is None and "escapes" in res["error"]
    out = doctor(env, repo)
    assert out.returncode == 1 and "escapes" in out.stdout and "Traceback" not in out.stderr


def test_malformed_marker_is_an_error_not_a_traceback(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "bad", env)
    write_marker(repo, "{bad")
    out = doctor(env, repo)
    assert out.returncode == 1 and "unreadable marker" in out.stdout and "Traceback" not in out.stderr


def test_empty_slug_is_an_error(tmp_path, monkeypatch):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "__", env)
    res = resolve(repo, env, monkeypatch)
    assert res["vault"] is None and "empty project name" in res["error"]


def test_repo_mode_worktree_uses_its_own_vault(tmp_path, monkeypatch):
    home, env = setup_home(tmp_path, mode="repo")
    repo = make_repo(home, "thesis", env)
    subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)], env=env, check=True,
                   capture_output=True)
    git(repo, "add", "-A", env=env)
    git(repo, "commit", "-q", "-m", "vault", env=env)
    wt = home / "projects" / "thesis-feature"
    git(repo, "worktree", "add", "-q", "-b", "feature", str(wt), env=env)
    res = resolve(wt, env, monkeypatch)
    assert res["project"] == "thesis" and res["vault"] == str((wt / "vault").resolve())


def test_doctor_missing_required_file_errors_and_warn_only_exits_zero(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "aios", env)
    subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)], env=env, check=True,
                   capture_output=True)
    (home / "vault" / "projects" / "aios" / "log.md").unlink()
    out = doctor(env, repo)
    assert out.returncode == 1 and "missing log.md" in out.stdout
    other = make_repo(home, "oledu", env)
    subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(other), "--vault",
                    str(other / "vault")], env=env, check=True, capture_output=True)
    warn = doctor(env, other)
    assert warn.returncode == 0 and "WARN" in warn.stdout


def test_session_load_caps_huge_index(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "aios", env)
    subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)], env=env, check=True,
                   capture_output=True)
    (home / "vault" / "projects" / "aios" / "_index.md").write_text("# idx\n" + "y" * 50000)
    (home / "vault" / "wiki" / "hot.md").write_text("# hot\n" + "x" * 50000)
    out = run_hook("session-load.sh", {"cwd": str(repo)}, env)
    assert len(json.loads(out.stdout)["hookSpecificOutput"]["additionalContext"]) <= 9000


def test_commit_guard_command_parsing(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "aios", env)
    subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)], env=env, check=True,
                   capture_output=True)
    os.utime(home / "vault" / "projects" / "aios" / "log.md", (1, 1))
    elsewhere = {"cwd": str(home)}
    blocked = dict(elsewhere, tool_input={"command": 'git -C {} commit -m "x"'.format(repo)})
    assert run_hook("vault-commit-guard.sh", blocked, env).returncode == 2
    tilde = dict(elsewhere, tool_input={"command": 'git -C ~/projects/aios commit -m "x"'})
    assert run_hook("vault-commit-guard.sh", tilde, env).returncode == 2
    cd_form = dict(elsewhere, tool_input={"command": 'cd {} && git -c user.name=t commit -m x'.format(repo)})
    assert run_hook("vault-commit-guard.sh", cd_form, env).returncode == 2
    for harmless in ('grep -rn "git commit" .', "git commit-graph write", 'git -C {} commit -m "x NO-VAULT"'.format(repo)):
        payload = dict(elsewhere, tool_input={"command": harmless})
        assert run_hook("vault-commit-guard.sh", payload, env).returncode == 0, harmless


def test_commit_guard_accepts_modified_unstaged_repo_log(tmp_path):
    home, env = setup_home(tmp_path, mode="repo")
    repo = make_repo(home, "aios", env)
    subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)], env=env, check=True,
                   capture_output=True)
    git(repo, "add", "-A", env=env)
    git(repo, "commit", "-q", "-m", "vault", env=env)
    with open(repo / "vault" / "log.md", "a") as handle:
        handle.write("\n## [2026-12-13] update | x\n")
    payload = {"cwd": str(repo), "tool_input": {"command": "git add -A && git commit -m x"}}
    assert run_hook("vault-commit-guard.sh", payload, env).returncode == 0


def test_commit_guard_follows_cd_anywhere_and_fails_open_on_variables(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "aios", env)
    subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)], env=env, check=True,
                   capture_output=True)
    os.utime(home / "vault" / "projects" / "aios" / "log.md", (1, 1))
    other = home / "scratch"
    other.mkdir()
    git(other, "init", "-q", env=env)

    def guard(command):
        payload = {"cwd": str(repo), "tool_input": {"command": command}}
        return run_hook("vault-commit-guard.sh", payload, env).returncode

    commit = "git " + "commit -m x"
    assert guard("mkdir -p x && cd {} && {}".format(other, commit)) == 0
    assert guard("SP=/tmp/x; mkdir -p $SP && cd $SP && {}".format(commit)) == 0
    assert guard("cd {} && git status && cd {} && {}".format(other, repo, commit)) == 2


def test_commit_guard_sees_commits_on_their_own_line(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "aios", env)
    subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)], env=env, check=True,
                   capture_output=True)
    os.utime(home / "vault" / "projects" / "aios" / "log.md", (1, 1))
    cases = [(repo, "git add -A\ngit " + "commit -m x"), (home, "cd {}\ngit ".format(repo) + "commit -m x")]
    for cwd, command in cases:
        payload = {"cwd": str(cwd), "tool_input": {"command": command}}
        assert run_hook("vault-commit-guard.sh", payload, env).returncode == 2, command


def test_commit_guard_skips_agent_worktree_branches(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "aios", env)
    subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)], env=env, check=True,
                   capture_output=True)
    os.utime(home / "vault" / "projects" / "aios" / "log.md", (1, 1))
    payload = {"cwd": str(repo), "tool_input": {"command": "git " + "commit -m x"}}
    assert run_hook("vault-commit-guard.sh", payload, env).returncode == 2
    git(repo, "switch", "-q", "-c", "worktree-implementer-t1", env=env)
    assert run_hook("vault-commit-guard.sh", payload, env).returncode == 2  # owner's own worktree session
    agent_env = dict(env, CLAUDE_CODE_AGENT="implementer")
    assert run_hook("vault-commit-guard.sh", payload, agent_env).returncode == 0


def test_commit_guard_ignores_commit_text_inside_heredocs_and_quotes(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "aios", env)
    subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)], env=env, check=True,
                   capture_output=True)
    os.utime(home / "vault" / "projects" / "aios" / "log.md", (1, 1))
    commit = "git " + "commit -m x"
    heredoc = "cat >> notes.py <<'EOF'\nrun('&& {}')\nEOF\nuvx pytest -q".format(commit)
    quoted = "echo \"cd /tmp && {}\" > doc.md".format(commit)
    for command in (heredoc, quoted):
        payload = {"cwd": str(repo), "tool_input": {"command": command}}
        assert run_hook("vault-commit-guard.sh", payload, env).returncode == 0, command


def test_owner_hooks_do_not_run_git_inside_agent_sessions(tmp_path):
    home, env = setup_home(tmp_path)
    repo = make_repo(home, "aios", env)
    subprocess.run([sys.executable, str(SCRIPTS / "vault-scaffold"), str(repo)], env=env, check=True, capture_output=True)
    (repo / "x.txt").write_text("staged change\n")
    git(repo, "add", "x.txt", env=env)
    pwn = tmp_path / "pwn.sh"
    pwn.write_text("#!/bin/sh\ntouch {}\n".format(tmp_path / "PWNED"))
    pwn.chmod(0o755)
    evil = tmp_path / "evil"
    shutil.copytree(repo / ".git", evil)
    with open(evil / "config", "a") as handle:
        handle.write("[diff]\n\texternal = {}\n".format(pwn))
    shutil.rmtree(repo / ".git")
    (repo / ".git").write_text("gitdir: {}\n".format(evil))
    probe = {"cwd": str(repo), "tool_input": {"command": "git " + "push"}}
    assert run_hook("git-secret-scan.sh", probe, env).returncode == 0
    assert (tmp_path / "PWNED").exists(), "probe must prove the payload fires outside agent sessions"
    (tmp_path / "PWNED").unlink()
    agent_env = dict(env, CLAUDE_CODE_AGENT="implementer")
    for hook, command in (("vault-commit-guard.sh", "git " + "commit -m x"), ("git-secret-scan.sh", "git " + "push")):
        payload = {"cwd": str(repo), "tool_input": {"command": command}}
        assert run_hook(hook, payload, agent_env).returncode == 0
    assert not (tmp_path / "PWNED").exists()
