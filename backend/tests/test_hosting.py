"""Hosted-deployment behaviour: passphrase, upload limits, recorded-only mode, static UI."""
import time

import pymupdf
from fastapi.testclient import TestClient

from app import main
from app.main import app

PASS = {"X-Access-Passphrase": "s3cret"}


def tiny_pdf(text: str = "hello") -> bytes:
    doc = pymupdf.open()
    doc.new_page().insert_text((72, 72), text)
    return doc.tobytes()


def wait_done(c: TestClient, rid: str) -> dict:
    for _ in range(150):
        d = c.get(f"/api/runs/{rid}").json()
        if d["run"]["status"] != "running":
            return d
        time.sleep(0.1)
    raise AssertionError("run did not finish")


def test_reset_and_rule_edits_need_the_passphrase(monkeypatch) -> None:
    monkeypatch.setenv("ACCESS_PASSPHRASE", "s3cret")
    with TestClient(app) as c:
        assert c.get("/api/health").json()["access"]["passphrase_required"] is True
        assert c.post("/api/admin/reset").status_code == 401
        assert c.post("/api/admin/reset", headers={"X-Access-Passphrase": "wrong"}).status_code == 401
        assert c.put("/api/rules/overrides", json={"rules_overrides": {}}).status_code == 401
        assert c.post("/api/admin/reset", headers=PASS).status_code == 200
        assert c.post("/api/access/check", headers=PASS).json() == {"ok": True}


def test_open_when_no_passphrase_is_configured(monkeypatch) -> None:
    monkeypatch.delenv("ACCESS_PASSPHRASE", raising=False)
    with TestClient(app) as c:
        assert c.post("/api/admin/reset").status_code == 200


def test_live_model_is_locked_without_the_passphrase(monkeypatch, tmp_path) -> None:
    # fake provider in live mode stands in for "a live model". Start from an empty cache.
    monkeypatch.setenv("ACCESS_PASSPHRASE", "s3cret")
    monkeypatch.setenv("REPLAY_CACHE_DIR", str(tmp_path / "cache"))
    with TestClient(app) as c:
        c.post("/api/admin/reset", headers=PASS)
        rid = c.post("/api/runs/sample/H1_clean_explicit_po").json()["run_id"]   # no header: recorded answers only
        d = wait_done(c, rid)
        assert d["decision"]["decision"] == "NEEDS_REVIEW" and "PIPELINE_ERROR" in d["decision"]["reason_codes"]
        assert "recorded responses" in d["decision"]["rule_trace"][0]["message"]
        c.post("/api/admin/reset", headers=PASS)
        rid = c.post("/api/runs/sample/H1_clean_explicit_po", headers=PASS).json()["run_id"]  # unlocked: live call, recorded
        assert wait_done(c, rid)["decision"]["decision"] == "APPROVED"
        c.post("/api/admin/reset", headers=PASS)
        rid = c.post("/api/runs/sample/H1_clean_explicit_po").json()["run_id"]   # now it replays without the passphrase
        assert wait_done(c, rid)["decision"]["decision"] == "APPROVED"
        assert c.post("/api/runs/sample/H1_clean_explicit_po", headers={"X-Access-Passphrase": "bad"}).status_code == 401


def test_unknown_document_gets_a_clear_message_when_nothing_is_recorded(monkeypatch) -> None:
    monkeypatch.setenv("ACCESS_PASSPHRASE", "s3cret")
    with TestClient(app) as c:
        r = c.post("/api/runs", files={"file": ("new.pdf", tiny_pdf("never seen"), "application/pdf")})
        assert r.status_code == 422
        assert "recorded" in r.json()["detail"] and "passphrase" in r.json()["detail"]
        with_pass = c.post("/api/runs", headers=PASS, files={"file": ("new.pdf", tiny_pdf("never seen"), "application/pdf")})
        assert with_pass.status_code == 200   # fake provider can start a run (it will fail safe at extraction)


def test_upload_limits(monkeypatch) -> None:
    monkeypatch.setenv("MAX_UPLOAD_MB", "1")
    monkeypatch.setenv("MAX_PAGES", "2")
    monkeypatch.delenv("ACCESS_PASSPHRASE", raising=False)
    with TestClient(app) as c:
        big = b"%PDF-1.4\n" + b"0" * (2 * 1024 * 1024)
        r = c.post("/api/runs", files={"file": ("big.pdf", big, "application/pdf")})
        assert r.status_code == 413 and "1 MB" in r.json()["detail"]
        r = c.post("/api/runs", files={"file": ("bad.pdf", b"%PDF-1.4 but not really a pdf", "application/pdf")})
        assert r.status_code == 400
        doc = pymupdf.open()
        for _ in range(3):
            doc.new_page()
        r = c.post("/api/runs", files={"file": ("long.pdf", doc.tobytes(), "application/pdf")})
        assert r.status_code == 400 and "between 1 and 2 pages" in r.json()["detail"]
        assert c.post("/api/runs", files={"file": ("x.txt", b"hello", "text/plain")}).status_code == 415


def test_recorded_upload_is_accepted_without_the_passphrase(monkeypatch) -> None:
    monkeypatch.setenv("ACCESS_PASSPHRASE", "s3cret")
    from app.settings import DATA_DIR
    data = (DATA_DIR / "invoices/happy/H2_bundled_tax_inclusive.pdf").read_bytes()
    with TestClient(app) as c:
        c.post("/api/admin/reset", headers=PASS)
        wait_done(c, c.post("/api/runs/sample/H2_bundled_tax_inclusive", headers=PASS).json()["run_id"])  # records it
        c.post("/api/admin/reset", headers=PASS)
        r = c.post("/api/runs", files={"file": ("H2.pdf", data, "application/pdf")})
        assert r.status_code == 200
        assert wait_done(c, r.json()["run_id"])["decision"]["decision"] == "APPROVED"


def test_static_ui_and_spa_fallback(monkeypatch, tmp_path) -> None:
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<html>app</html>")
    (tmp_path / "assets" / "a.js").write_text("console.log(1)")
    (tmp_path / "secret.txt").write_text("nope")
    monkeypatch.setattr(main, "STATIC_DIR", tmp_path / "assets")   # secret.txt sits outside this root
    (tmp_path / "assets" / "index.html").write_text("<html>app</html>")
    with TestClient(app) as c:
        assert "app" in c.get("/").text
        assert "app" in c.get("/runs/abc123").text                 # client-side route survives refresh
        assert c.get("/a.js").text == "console.log(1)"
        assert c.get("/api/does-not-exist").status_code == 404
        assert c.get("/api/does-not-exist").headers["content-type"].startswith("application/json")
        assert "nope" not in c.get("/..%2fsecret.txt").text and "nope" not in c.get("/../secret.txt").text
