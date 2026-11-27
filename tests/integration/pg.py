"""Throwaway PostgreSQL cluster for local integration runs (CI sets TEST_DATABASE_URL instead)."""

import os
import shutil
import socket
import subprocess
import tempfile
import time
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


def _run(binary: Path, name: str, *args: str, check: bool = True) -> None:
    exe = shutil.which(name, path=str(binary)) or str(binary / name)
    # A started server inherits the child's pipes, so never capture them (it would hang).
    subprocess.run(  # noqa: S603
        [exe, *args],
        check=check,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def _rmtree(path: Path) -> None:
    for _ in range(10):
        shutil.rmtree(path, ignore_errors=True)
        if not path.exists():
            return
        time.sleep(0.5)


@contextmanager
def temporary_postgres(bin_dir: Path) -> Iterator[str]:
    """Start a trust-auth cluster on a free port, yield a SQLAlchemy URL, then remove it."""
    root = Path(tempfile.mkdtemp(prefix="paw-pg-"))
    data = root / "data"
    log = root / "pg.log"
    port = _free_port()
    try:
        _run(bin_dir, "initdb", "-D", str(data), "-U", "postgres", "-A", "trust", "-E", "UTF8")
        options = f"-p {port} -c listen_addresses=127.0.0.1"
        _run(bin_dir, "pg_ctl", "start", "-D", str(data), "-w", "-l", str(log), "-o", options)
        _run(bin_dir, "createdb", "-h", "127.0.0.1", "-p", str(port), "-U", "postgres", "paw_test")
        yield f"postgresql+psycopg://postgres@127.0.0.1:{port}/paw_test"
    except subprocess.CalledProcessError:
        if log.exists():
            tail = "".join(log.read_text(errors="replace").splitlines(keepends=True)[-30:])
            print("PostgreSQL log tail:", tail, sep="\n")  # noqa: T201
        raise
    finally:
        try:
            if (data / "postmaster.pid").exists():
                _run(bin_dir, "pg_ctl", "stop", "-D", str(data), "-m", "fast", "-w", check=False)
        finally:
            _rmtree(root)
