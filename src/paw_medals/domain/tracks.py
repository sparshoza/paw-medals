"""GPS track normalization and anti-cheat validation. Pure Python, no geo library."""

import math
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

EARTH_RADIUS_M = 6_371_008.8

MAX_SEGMENT_SPEED_MPS = 12.0  # TELEPORT if any segment is faster
MAX_AVG_SPEED_MPS = 6.0  # TOO_FAST if distance / elapsed is higher
MAX_GAP_S = 60  # GAP if consecutive points are further apart
MIN_POINTS_PER_MIN = 2  # TOO_FEW_POINTS if the average is lower


@dataclass(frozen=True)
class TrackPoint:
    t: datetime
    lat: float
    lon: float


class TrackFlag(StrEnum):
    TOO_FAST = "too_fast"
    TELEPORT = "teleport"
    GAP = "gap"
    TOO_SHORT = "too_short"
    TOO_FEW_POINTS = "too_few_points"


@dataclass(frozen=True)
class TrackResult:
    distance_m: int
    elapsed_s: int
    flags: frozenset[TrackFlag]

    @property
    def ok(self) -> bool:
        return not self.flags


def normalize(points: Iterable[TrackPoint]) -> list[TrackPoint]:
    """Sort by time; drop exact duplicates and repeated timestamps, keeping the first."""
    ordered = sorted(points, key=lambda p: p.t)  # stable, so first-seen wins on ties
    out: list[TrackPoint] = []
    for p in ordered:
        if out and out[-1].t == p.t:
            continue
        out.append(p)
    return out


def haversine_m(a: TrackPoint, b: TrackPoint) -> float:
    phi1, phi2 = math.radians(a.lat), math.radians(b.lat)
    dphi = phi2 - phi1
    dlmb = math.radians(b.lon - a.lon)
    h = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlmb / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(h)))


def validate_track(points: Sequence[TrackPoint], required_distance_m: int | None) -> TrackResult:
    pts = normalize(points)
    flags: set[TrackFlag] = set()
    distance = 0.0
    for prev, cur in zip(pts, pts[1:], strict=False):
        seg_m = haversine_m(prev, cur)
        seg_s = (cur.t - prev.t).total_seconds()
        distance += seg_m
        if seg_s > MAX_GAP_S:
            flags.add(TrackFlag.GAP)
        if seg_m / seg_s > MAX_SEGMENT_SPEED_MPS:
            flags.add(TrackFlag.TELEPORT)

    elapsed = (pts[-1].t - pts[0].t).total_seconds() if len(pts) >= 2 else 0.0
    if len(pts) < 2 or len(pts) / (elapsed / 60) < MIN_POINTS_PER_MIN:
        flags.add(TrackFlag.TOO_FEW_POINTS)
    if elapsed > 0 and distance / elapsed > MAX_AVG_SPEED_MPS:
        flags.add(TrackFlag.TOO_FAST)

    distance_m = round(distance)
    if required_distance_m is not None and distance_m < required_distance_m:
        flags.add(TrackFlag.TOO_SHORT)
    return TrackResult(distance_m=distance_m, elapsed_s=round(elapsed), flags=frozenset(flags))
