import time

from fastapi.testclient import TestClient

from app.main import app


def wait_done(c: TestClient, rid: str) -> dict:
    for _ in range(100):
        d = c.get(f"/api/runs/{rid}").json()
        if d["run"]["status"] != "running":
            return d
        time.sleep(0.1)
    raise AssertionError("run did not finish")


def test_health_and_samples() -> None:
    with TestClient(app) as c:
        h = c.get("/api/health").json()
        assert h["status"] == "ok" and h["llm"]["provider"] == "fake"
        names = [s["name"] for s in c.get("/api/samples").json()]
        assert "H1_clean_explicit_po" in names and len(names) >= 30


def test_run_sample_events_review_and_dashboard() -> None:
    with TestClient(app) as c:
        c.post("/api/admin/reset")
        rid = c.post("/api/runs/sample/H1_clean_explicit_po").json()["run_id"]
        d = wait_done(c, rid)
        assert d["decision"]["decision"] == "APPROVED"
        stages = [e["stage"] for e in d["events"] if e["status"] == "completed"]
        assert stages == ["ingest", "triage", "extract", "normalise", "vendor_check", "po_match", "rules", "decide", "explain", "persist"]
        with c.stream("GET", f"/api/runs/{rid}/events") as r:
            body = "".join(r.iter_text())
        assert "event: end" in body and body.count("event: stage") == len(d["events"])
        # same file again is a duplicate
        rid2 = c.post("/api/runs/sample/H1_clean_explicit_po").json()
        assert rid2["duplicate_of"] == rid
        d2 = wait_done(c, rid2["run_id"])
        assert d2["decision"]["decision"] == "REJECTED" and "DUP_FILE" in d2["decision"]["reason_codes"]
        # review flow
        rid3 = c.post("/api/runs/sample/X12_po_not_found").json()["run_id"]
        wait_done(c, rid3)
        assert any(q["id"] == rid3 for q in c.get("/api/review/queue").json())
        assert c.post(f"/api/runs/{rid3}/review", json={"action": "reject", "note": "x"}).status_code == 422
        ok = c.post(f"/api/runs/{rid3}/review", json={"action": "reject", "note": "No such PO, vendor to resubmit"})
        assert ok.status_code == 200 and ok.json()["final_decision"] == "REJECTED"
        assert c.post(f"/api/runs/{rid3}/review", json={"action": "approve", "note": "again please"}).status_code == 409
        dash = c.get("/api/dashboard").json()
        assert dash["total_runs"] == 3 and dash["overrides"] == 1 and dash["touchless_count"] == 1


def test_simulate_changes_decision_when_tolerance_changes() -> None:
    with TestClient(app) as c:
        c.post("/api/admin/reset")
        rid = c.post("/api/runs/sample/X09_amount_3pct_over").json()["run_id"]
        d = wait_done(c, rid)
        assert d["decision"]["decision"] == "NEEDS_REVIEW"
        sim = c.post(f"/api/runs/{rid}/simulate", json={"rules_overrides": {"R07": {"params": {"auto_pct": "0.04"}}}}).json()
        assert sim["decision"] == "APPROVED" and sim["changed"] is True


def test_upload_rejects_non_pdf() -> None:
    with TestClient(app) as c:
        r = c.post("/api/runs", files={"file": ("x.pdf", b"not a pdf", "application/pdf")})
        assert r.status_code == 415 and "not a PDF" in r.json()["detail"]
