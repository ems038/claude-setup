"""Tests for scripts/vault-scaffold (run: uvx pytest scripts/tests)."""
import datetime
import subprocess
import sys
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "vault-scaffold"

EXPECTED = [
    "CLAUDE.md",
    "_index.md",
    "log.md",
    "_templates/source.md",
    "_templates/wiki.md",
    "_templates/decision-record.md",
    "_templates/gap-doc.md",
    "_templates/output.md",
    "raw/_index.md",
    "wiki/_index.md",
    "wiki/overview.md",
    "wiki/architecture/_index.md",
    "wiki/decisions/_index.md",
    "wiki/gaps/_index.md",
    "output/_index.md",
]


def run(*args):
    return subprocess.run([sys.executable, str(SCRIPT), *map(str, args)],
                          capture_output=True, text=True)


def vault_files(vault):
    return sorted(p.relative_to(vault).as_posix() for p in vault.rglob("*") if p.is_file())


def test_fresh_scaffold_creates_full_tree(tmp_path):
    result = run(tmp_path)
    assert result.returncode == 0, result.stderr
    vault = tmp_path / "vault"
    assert vault_files(vault) == sorted(EXPECTED)
    created = [line for line in result.stdout.splitlines() if line.startswith("CREATED ")]
    assert "CREATED {}".format(vault / "log.md") in created
    assert "CREATED {}".format(vault / "wiki" / "decisions") in created


def test_second_run_creates_nothing(tmp_path):
    run(tmp_path)
    result = run(tmp_path)
    assert result.returncode == 0, result.stderr
    assert "CREATED" not in result.stdout
    assert result.stdout.startswith("OK nothing to create")


def test_existing_file_content_is_preserved(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    (vault / "log.md").write_text("my own log\n", encoding="utf-8")
    (vault / "notes.md").write_text("keep me\n", encoding="utf-8")
    result = run(tmp_path)
    assert result.returncode == 0, result.stderr
    assert (vault / "log.md").read_text(encoding="utf-8") == "my own log\n"
    assert (vault / "notes.md").read_text(encoding="utf-8") == "keep me\n"
    assert "CREATED {}".format(vault / "log.md") not in result.stdout
    assert (vault / "_index.md").is_file()


def test_placeholders_filled_outside_templates(tmp_path):
    result = run(tmp_path, "--project", "acme-demo")
    assert result.returncode == 0, result.stderr
    vault = tmp_path / "vault"
    today = datetime.date.today().isoformat()
    for rel in EXPECTED:
        text = (vault / rel).read_text(encoding="utf-8")
        if rel.startswith("_templates/"):
            continue
        assert "{{" not in text, rel
    assert "acme-demo" in (vault / "wiki" / "overview.md").read_text(encoding="utf-8")
    assert "acme-demo" in (vault / "CLAUDE.md").read_text(encoding="utf-8")
    assert "## [{}] scaffold".format(today) in (vault / "log.md").read_text(encoding="utf-8")


def test_note_templates_keep_their_placeholders(tmp_path):
    run(tmp_path)
    adr = (tmp_path / "vault" / "_templates" / "decision-record.md").read_text(encoding="utf-8")
    assert "{{title}}" in adr and "{{date}}" in adr


def test_project_defaults_to_repo_folder_name(tmp_path):
    repo = tmp_path / "my-repo"
    repo.mkdir()
    run(repo)
    assert "my-repo" in (repo / "vault" / "wiki" / "overview.md").read_text(encoding="utf-8")


def test_every_folder_has_index(tmp_path):
    run(tmp_path)
    vault = tmp_path / "vault"
    folders = [vault] + [p for p in vault.rglob("*") if p.is_dir() and p.name != "_templates"]
    for folder in folders:
        assert (folder / "_index.md").is_file(), folder


def test_missing_repo_path_is_an_error(tmp_path):
    result = run(tmp_path / "nope")
    assert result.returncode == 1
    assert result.stderr.startswith("ERROR")
    assert not (tmp_path / "nope").exists()


def test_vault_path_that_is_a_file_is_an_error(tmp_path):
    (tmp_path / "vault").write_text("x", encoding="utf-8")
    result = run(tmp_path)
    assert result.returncode == 1


def test_usage_error_exit_code(tmp_path):
    assert run().returncode == 2
    assert run(tmp_path, "--bogus").returncode == 2
