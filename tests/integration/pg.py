"""Throwaway PostgreSQL cluster for local integration runs (CI sets TEST_DATABASE_URL instead)."""

import os
import shutil
import socket
import subprocess
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

WINDOWS_DEFAULT_BIN = Path("C:/Program Files/PostgreSQL/16/bin")


def find_pg_bin() -> Path | None:
    env = os.environ.get("PG_BIN")
    if env and Path(env).is_dir():
        return Path(env)
    if WINDOWS_DEFAULT_BIN.is_dir():
        return WINDOWS_DEFAULT_BIN
    pg_config = shutil.which("pg_config")
    if pg_config:
        out = subprocess.run(  # noqa: S603
            [pg_config, "--bindir"], capture_output=True, text=True, check=False
        ).stdout.strip()
        if out and Path(out).is_dir():
            return Path(out)
    return None


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _run(binary: Path, name: str, *args: str) -> None:
    exe = shutil.which(name, path=str(binary)) or str(binary / name)
    # A started server inherits the child's pipes, so never capture them (it would hang).
    subprocess.run(  # noqa: S603
        [exe, *args],
        check=True,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


@contextmanager
def temporary_postgres(bin_dir: Path) -> Iterator[str]:
    """Start a trust-auth cluster on a free port, yield a SQLAlchemy URL, then remove it."""
    root = Path(tempfile.mkdtemp(prefix="paw-pg-"))
    data = root / "data"
    port = _free_port()
    started = False
    try:
        _run(bin_dir, "initdb", "-D", str(data), "-U", "postgres", "-A", "trust", "-E", "UTF8")
        options = f"-p {port} -c listen_addresses=127.0.0.1"
        _run(
            bin_dir, "pg_ctl", "start", "-D", str(data), "-w", "-l", str(root / "pg.log"),
            "-o", options,
        )  # fmt: skip
        started = True
        _run(bin_dir, "createdb", "-h", "127.0.0.1", "-p", str(port), "-U", "postgres", "paw_test")
        yield f"postgresql+psycopg://postgres@127.0.0.1:{port}/paw_test"
    finally:
        if started:
            _run(bin_dir, "pg_ctl", "stop", "-D", str(data), "-m", "immediate", "-w")
        shutil.rmtree(root, ignore_errors=True)
