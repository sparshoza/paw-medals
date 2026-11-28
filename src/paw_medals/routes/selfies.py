"""Selfies: proof of presence for runs and finished challenges, plus canned demo selfies."""

import io
import uuid
from datetime import datetime
from pathlib import Path
from typing import Literal, Self

from fastapi import APIRouter, Depends, Request, Response, UploadFile
from PIL import Image
from pydantic import BaseModel, model_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from starlette.middleware.base import RequestResponseEndpoint

from paw_medals.db import get_db
from paw_medals.domain.divisions import size_division
from paw_medals.models import Dog, Enrollment, Race, Run, Sandbox, Selfie
from paw_medals.problems import ProblemError, problem
from paw_medals.races.service import accept_until
from paw_medals.routes.challenges import own_enrollment
from paw_medals.routes.races import own_run_locked
from paw_medals.sandbox.auth import count_write, current_sandbox, get_now
from paw_medals.storage.blobs import BlobStore, get_blob_store

router = APIRouter(tags=["selfies"])

MAX_SELFIE_BYTES = 2 * 1024 * 1024
MAX_SELFIE_PX = 4096  # per side
MAX_SELFIES_PER_SANDBOX = 20
# content type -> (leading magic bytes, file extension, Pillow format)
IMAGE_TYPES: dict[str, tuple[bytes, str, str]] = {
    "image/png": (b"\x89PNG\r\n\x1a\n", "png", "PNG"),
    "image/jpeg": (b"\xff\xd8\xff", "jpg", "JPEG"),
}
MULTIPART_OVERHEAD = 16 * 1024
CANNED_DIR = Path(__file__).resolve().parent.parent / "seed" / "selfies"
# Each canned selfie pictures one dog, so the demo attaches the one of the dog's size division.
# Seniors use their size division. mobile/src/features/demoSelfies.ts holds the same mapping
# (tests/unit/test_demo_selfies.py keeps the two in step).
DEMO_SELFIE_BY_DIVISION: dict[str, str] = {
    "toy": "walk-3.png",
    "small": "walk-5.png",
    "medium": "walk-1.png",
    "large": "walk-2.png",
    "giant": "walk-4.png",
}

Kind = Literal["start", "finish"]


class SelfieOut(BaseModel):
    selfie_id: uuid.UUID
    taken_at: datetime


class DemoSelfieIn(BaseModel):
    run_id: uuid.UUID | None = None
    enrollment_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _exactly_one(self) -> Self:
        if (self.run_id is None) == (self.enrollment_id is None):
            raise ValueError("give exactly one of run_id or enrollment_id")
        return self


def _no_session() -> ProblemError:
    return ProblemError(
        409,
        "no-active-session",
        "No active session",
        "Selfies can only be added during an open run or an unfinished challenge.",
    )


def _read_image(file: UploadFile) -> tuple[bytes, str, str]:
    """Return (bytes, content type, extension) or raise 413 / 415 / 422."""
    spec = IMAGE_TYPES.get(file.content_type or "")
    data = file.file.read(MAX_SELFIE_BYTES + 1)
    if len(data) > MAX_SELFIE_BYTES:
        raise ProblemError(413, "too-large", "Image too large", "Selfies can be 2 MB at most.")
    if spec is None or not data.startswith(spec[0]) or not _decodes(data, spec[2]):
        raise ProblemError(
            415, "unsupported-media", "Unsupported image", "Upload a PNG or JPEG image."
        )
    return data, file.content_type or "", spec[1]


def _too_many_pixels() -> ProblemError:
    return ProblemError(
        422,
        "image-too-large",
        "Image too large",
        f"Selfies can be at most {MAX_SELFIE_PX} by {MAX_SELFIE_PX} pixels.",
    )


def _decodes(data: bytes, expected_format: str) -> bool:
    """True when the image decodes fully as the expected format.

    The pixel size is checked from the header before any decoding work. PNG is checked with
    verify() (CRCs and structure); a JPEG is decoded in full, since its verify() checks nothing.
    """
    try:
        with Image.open(io.BytesIO(data)) as img:
            if img.format != expected_format:
                return False
            width, height = img.size
            if width > MAX_SELFIE_PX or height > MAX_SELFIE_PX:
                raise _too_many_pixels()
            if expected_format == "JPEG":
                img.load()
            else:
                img.verify()
    except ProblemError:
        raise
    except Exception:  # noqa: BLE001  any decode failure (corrupt, bomb, truncated) means reject
        return False
    return True


async def reject_oversized_upload(request: Request, call_next: RequestResponseEndpoint) -> Response:
    """Answer 413 from the Content-Length header, before the body is read."""
    if request.method == "POST" and request.url.path.endswith("/selfies"):
        declared = request.headers.get("content-length", "")
        if declared.isdigit() and int(declared) > MAX_SELFIE_BYTES + MULTIPART_OVERHEAD:
            return problem(413, "too-large", "Image too large", "Selfies can be 2 MB at most.")
    return await call_next(request)


def _open_run(db: Session, sandbox: Sandbox, run_id: uuid.UUID, now: datetime) -> Run:
    """The caller's run, row-locked, if it is open and `now` is inside its session window."""
    run = own_run_locked(db, sandbox, run_id)
    race = db.get(Race, run.race_id)
    if race is None or run.status != "open":
        raise _no_session()
    if not run.started_at <= now <= accept_until(race.window_end):
        raise _no_session()
    return run


def _open_enrollment(db: Session, sandbox: Sandbox, enrollment_id: uuid.UUID) -> Enrollment:
    enrollment = own_enrollment(db, sandbox, enrollment_id)
    if enrollment.finished_at is not None:
        raise _no_session()
    return enrollment


def _enforce_selfie_cap(db: Session, sandbox: Sandbox) -> None:
    """At most MAX_SELFIES_PER_SANDBOX selfies per sandbox.

    count_write has already updated (and so row-locked) the sandbox, so concurrent uploads in
    one sandbox count one at a time.
    """
    taken = db.scalar(
        select(func.count()).select_from(Selfie).where(Selfie.sandbox_id == sandbox.id)
    )
    if (taken or 0) >= MAX_SELFIES_PER_SANDBOX:
        raise ProblemError(
            429,
            "sandbox-limit",
            "Selfie limit reached",
            f"This demo session allows {MAX_SELFIES_PER_SANDBOX} selfies.",
        )


def _record(
    db: Session,
    sandbox: Sandbox,
    now: datetime,
    kind: Kind,
    storage_key: str,
    selfie_id: uuid.UUID,
    run: Run | None,
    enrollment: Enrollment | None,
) -> SelfieOut:
    db.add(
        Selfie(
            id=selfie_id,
            sandbox_id=sandbox.id,
            run_id=run.id if run else None,
            enrollment_id=enrollment.id if enrollment else None,
            kind=kind,
            storage_key=storage_key,
            taken_at=now,
        )
    )
    db.flush()
    return SelfieOut(selfie_id=selfie_id, taken_at=now)


@router.post("/runs/{run_id}/selfies", status_code=201)
def upload_run_selfie(
    run_id: uuid.UUID,
    file: UploadFile,
    kind: Kind,
    sandbox: Sandbox = Depends(current_sandbox),
    _: None = Depends(count_write),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
    blobs: BlobStore = Depends(get_blob_store),
) -> SelfieOut:
    data, content_type, ext = _read_image(file)
    run = _open_run(db, sandbox, run_id, now)
    _enforce_selfie_cap(db, sandbox)
    selfie_id = uuid.uuid4()
    key = f"selfies/{sandbox.id}/{selfie_id}.{ext}"
    out = _record(db, sandbox, now, kind, key, selfie_id, run, None)
    blobs.put(key, data, content_type)
    return out


@router.post("/enrollments/{enrollment_id}/selfies", status_code=201)
def upload_enrollment_selfie(
    enrollment_id: uuid.UUID,
    file: UploadFile,
    sandbox: Sandbox = Depends(current_sandbox),
    _: None = Depends(count_write),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
    blobs: BlobStore = Depends(get_blob_store),
) -> SelfieOut:
    data, content_type, ext = _read_image(file)
    enrollment = _open_enrollment(db, sandbox, enrollment_id)
    _enforce_selfie_cap(db, sandbox)
    selfie_id = uuid.uuid4()
    key = f"selfies/{sandbox.id}/{selfie_id}.{ext}"
    out = _record(db, sandbox, now, "finish", key, selfie_id, None, enrollment)
    blobs.put(key, data, content_type)
    return out


def _enrolled_division(db: Session, enrollment: Enrollment) -> str:
    """The enrolled dog's size division today (seniors keep their size division)."""
    dog = db.get(Dog, enrollment.dog_id)
    if dog is None:  # unreachable: the enrollment row cascades with its dog
        raise _no_session()
    return size_division(dog.weight_lb).value


@router.post("/demo/selfies", status_code=201)
def attach_demo_selfie(
    body: DemoSelfieIn,
    kind: Kind,
    sandbox: Sandbox = Depends(current_sandbox),
    _: None = Depends(count_write),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
    blobs: BlobStore = Depends(get_blob_store),
) -> SelfieOut:
    """Web demo path: attach a canned illustration, never a visitor photo."""
    run: Run | None = None
    enrollment: Enrollment | None = None
    division = ""
    if body.run_id is not None:
        run = _open_run(db, sandbox, body.run_id, now)
        division = run.division  # the size division the run was entered in
    elif body.enrollment_id is not None:
        if kind != "finish":
            raise ProblemError(
                422, "validation-error", "Invalid request", "kind: enrollments take finish selfies"
            )
        enrollment = _open_enrollment(db, sandbox, body.enrollment_id)
        division = _enrolled_division(db, enrollment)
    _enforce_selfie_cap(db, sandbox)
    image = CANNED_DIR / DEMO_SELFIE_BY_DIVISION[division]
    selfie_id = uuid.uuid4()
    key = f"seed/selfies/{image.name}"
    if not blobs.exists(key):
        blobs.put(key, image.read_bytes(), "image/png")
    return _record(db, sandbox, now, kind, key, selfie_id, run, enrollment)
