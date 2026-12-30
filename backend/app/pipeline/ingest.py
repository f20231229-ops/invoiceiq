"""Stage 1: hash, page count, store the original, create the run."""
from __future__ import annotations

import hashlib
import uuid

import pymupdf
from sqlmodel import Session, select

from app.models import Run
from app.schemas import IngestResult
from app.settings import Settings


class BadUpload(Exception):
    pass


def check_pdf_bytes(data: bytes, s: Settings) -> None:
    """Cheap checks before the file is opened: size and the PDF signature."""
    if len(data) > s.max_upload_mb * 1024 * 1024:
        raise BadUpload(f"The file is larger than the {s.max_upload_mb} MB limit.")
    if not data.startswith(b"%PDF-"):
        raise BadUpload("The file is not a PDF (it does not start with the PDF signature).")


def ingest(session: Session, data: bytes, file_name: str, s: Settings, sample_name: str | None = None) -> IngestResult:
    check_pdf_bytes(data, s)
    try:
        with pymupdf.open(stream=data, filetype="pdf") as doc:
            pages = doc.page_count
    except Exception as ex:  # noqa: BLE001 (library raises various types for corrupt files)
        raise BadUpload(f"The PDF could not be opened: {type(ex).__name__}") from ex
    if pages < 1 or pages > s.max_pages:
        raise BadUpload(f"The PDF must have between 1 and {s.max_pages} pages (this one has {pages}).")
    sha = hashlib.sha256(data).hexdigest()
    run_id = uuid.uuid4().hex[:12]
    s.upload_dir.mkdir(parents=True, exist_ok=True)
    path = s.upload_dir / f"{run_id}.pdf"
    path.write_bytes(data)
    prior = session.exec(select(Run).where(Run.sha256 == sha, Run.status == "completed")
                         .order_by(Run.created_at)).first()  # type: ignore[arg-type]
    session.add(Run(id=run_id, file_name=file_name, file_path=str(path), sha256=sha, sample_name=sample_name,
                    llm_mode=s.llm_mode))
    session.commit()
    return IngestResult(run_id=run_id, file_name=file_name, file_path=str(path), sha256=sha, page_count=pages,
                        prior_run_id_same_hash=prior.id if prior else None)
