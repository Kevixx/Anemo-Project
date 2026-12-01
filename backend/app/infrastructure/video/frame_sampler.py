from __future__ import annotations

import shutil
import subprocess
import tempfile
from pathlib import Path

from starlette.concurrency import run_in_threadpool

from app.domain.entities import SampledFrame
from app.exceptions import DomainError


class FfmpegFrameSampler:
    """Extracts representative JPEG keyframes using ffmpeg off the event loop."""

    async def sample_frames(
        self,
        *,
        video_bytes: bytes,
        suffix: str,
        interval_seconds: float,
        max_frames: int,
        offset_seconds: float = 0.0,
        exclude_timestamps: list[float] | None = None,
    ) -> list[SampledFrame]:
        if shutil.which("ffmpeg") is None:
            raise DomainError(
                "ffmpeg is not installed on the backend server.",
                code="ffmpeg_unavailable",
            )
        return await run_in_threadpool(
            self._sample_sync,
            video_bytes,
            suffix,
            interval_seconds,
            max_frames,
            offset_seconds,
            exclude_timestamps or [],
        )

    async def extract_single_frame(
        self,
        *,
        video_bytes: bytes,
        suffix: str,
        timestamp_seconds: float,
    ) -> SampledFrame:
        if shutil.which("ffmpeg") is None:
            raise DomainError(
                "ffmpeg is not installed on the backend server.",
                code="ffmpeg_unavailable",
            )
        return await run_in_threadpool(
            self._extract_single_sync,
            video_bytes,
            suffix,
            timestamp_seconds,
        )

    @classmethod
    def _extract_single_sync(
        cls,
        video_bytes: bytes,
        suffix: str,
        timestamp_seconds: float,
    ) -> SampledFrame:
        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp_path = Path(tmp_dir)
            video_path = tmp_path / f"input{suffix or '.mp4'}"
            video_path.write_bytes(video_bytes)

            duration = cls._probe_duration(video_path)
            target_ts = max(0.0, round(timestamp_seconds, 2))
            if duration is not None and duration > 0.05:
                target_ts = min(target_ts, round(duration - 0.05, 2))

            out_path = tmp_path / "inspect_frame.jpg"
            result = subprocess.run(
                [
                    "ffmpeg",
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-ss",
                    f"{target_ts:.2f}",
                    "-i",
                    str(video_path),
                    "-frames:v",
                    "1",
                    "-vf",
                    "scale='min(960,iw)':-2",
                    "-q:v",
                    "3",
                    "-y",
                    str(out_path),
                ],
                capture_output=True,
                text=True,
                timeout=20,
                check=False,
            )
            if result.returncode != 0 or not out_path.exists():
                raise DomainError(
                    f"Unable to extract frame at {target_ts:.2f}s.",
                    code="frame_extract_failed",
                )
            jpeg_bytes = out_path.read_bytes()
            if not jpeg_bytes:
                raise DomainError(
                    f"Extracted frame at {target_ts:.2f}s was empty.",
                    code="frame_extract_failed",
                )
            return SampledFrame(timestamp_seconds=target_ts, jpeg_bytes=jpeg_bytes)

    @classmethod
    def _sample_sync(
        cls,
        video_bytes: bytes,
        suffix: str,
        interval_seconds: float,
        max_frames: int,
        offset_seconds: float,
        exclude_timestamps: list[float],
    ) -> list[SampledFrame]:
        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp_path = Path(tmp_dir)
            video_path = tmp_path / f"input{suffix or '.mp4'}"
            video_path.write_bytes(video_bytes)

            duration = cls._probe_duration(video_path)
            timestamps = cls._build_timestamps(
                duration=duration,
                interval_seconds=interval_seconds,
                max_frames=max_frames,
                offset_seconds=offset_seconds,
                exclude_timestamps=exclude_timestamps,
            )

            frames: list[SampledFrame] = []
            for idx, ts in enumerate(timestamps):
                out_path = tmp_path / f"frame_{idx:03d}.jpg"
                result = subprocess.run(
                    [
                        "ffmpeg",
                        "-hide_banner",
                        "-loglevel",
                        "error",
                        "-ss",
                        f"{ts:.2f}",
                        "-i",
                        str(video_path),
                        "-frames:v",
                        "1",
                        "-vf",
                        "scale='min(768,iw)':-2",
                        "-q:v",
                        "4",
                        "-y",
                        str(out_path),
                    ],
                    capture_output=True,
                    text=True,
                    timeout=20,
                    check=False,
                )
                if result.returncode == 0 and out_path.exists():
                    jpeg_bytes = out_path.read_bytes()
                    if jpeg_bytes:
                        frames.append(SampledFrame(timestamp_seconds=ts, jpeg_bytes=jpeg_bytes))

            if not frames:
                raise DomainError(
                    "No new unscanned frames remain at this interval. Try a smaller step size.",
                    code="no_new_frames",
                )
            return frames

    @staticmethod
    def _probe_duration(video_path: Path) -> float | None:
        if shutil.which("ffprobe") is None:
            return None
        result = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(video_path),
            ],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        if result.returncode != 0:
            return None
        try:
            value = float(result.stdout.strip())
            return value if value > 0 else None
        except ValueError:
            return None

    @staticmethod
    def _build_timestamps(
        *,
        duration: float | None,
        interval_seconds: float,
        max_frames: int,
        offset_seconds: float = 0.0,
        exclude_timestamps: list[float] | None = None,
    ) -> list[float]:
        step = max(0.5, interval_seconds)
        cap = max(1, max_frames)
        excluded = sorted(exclude_timestamps or [])
        min_gap = 0.18

        def _is_new(ts: float) -> bool:
            return all(abs(ts - existing) >= min_gap for existing in excluded)

        if duration is None or duration <= 0:
            candidates = [round(offset_seconds + i * step, 2) for i in range(cap)]
            return [ts for ts in candidates if _is_new(ts)]

        effective_step = max(step, duration / cap)
        effective_offset = offset_seconds % effective_step if offset_seconds > 0 else 0.0
        timestamps: list[float] = []
        cursor = effective_offset
        while cursor < max(0.1, duration - 0.1) and len(timestamps) < cap:
            ts = round(cursor, 2)
            if _is_new(ts):
                timestamps.append(ts)
            cursor += effective_step

        if timestamps:
            return timestamps

        if not excluded:
            return [0.0]

        # Fallback when step changes cause the regular offset grid to collide:
        # greedily pick midpoints of the widest remaining unscanned gaps.
        occupied = list(excluded)
        picked: list[float] = []
        upper_bound = max(0.1, duration - 0.1)

        while len(picked) < cap:
            best_mid: float | None = None
            best_width = 0.0

            # Leading gap [0, first]
            if occupied[0] >= min_gap:
                candidate = 0.0
                width = occupied[0]
                if width > best_width:
                    best_width = width
                    best_mid = candidate

            # Interior gaps between consecutive scanned frames
            for idx in range(len(occupied) - 1):
                left = occupied[idx]
                right = occupied[idx + 1]
                width = right - left
                if width >= 2 * min_gap and width > best_width:
                    best_width = width
                    best_mid = round((left + right) / 2.0, 2)

            # Trailing gap [last, upper_bound]
            trailing_width = upper_bound - occupied[-1]
            if trailing_width >= min_gap and trailing_width > best_width:
                best_width = trailing_width
                best_mid = round(min(upper_bound, occupied[-1] + trailing_width / 2.0), 2)

            if best_mid is None:
                break

            picked.append(best_mid)
            occupied.append(best_mid)
            occupied.sort()

        return sorted(picked)
