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
        )

    @classmethod
    def _sample_sync(
        cls,
        video_bytes: bytes,
        suffix: str,
        interval_seconds: float,
        max_frames: int,
    ) -> list[SampledFrame]:
        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp_path = Path(tmp_dir)
            video_path = tmp_path / f"input{suffix or '.mp4'}"
            video_path.write_bytes(video_bytes)

            duration = cls._probe_duration(video_path)
            timestamps = cls._build_timestamps(duration, interval_seconds, max_frames)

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
                    "Unable to extract any frames from this video clip.",
                    code="frame_extraction_failed",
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
        duration: float | None,
        interval_seconds: float,
        max_frames: int,
    ) -> list[float]:
        step = max(0.5, interval_seconds)
        cap = max(1, max_frames)

        if duration is None or duration <= 0:
            return [round(i * step, 2) for i in range(cap)]

        # Spread evenly across the full clip if interval * max_frames < duration
        effective_step = max(step, duration / cap)
        timestamps: list[float] = []
        cursor = 0.0
        while cursor < max(0.1, duration - 0.1) and len(timestamps) < cap:
            timestamps.append(round(cursor, 2))
            cursor += effective_step

        if not timestamps:
            timestamps.append(0.0)
        return timestamps
