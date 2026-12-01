from __future__ import annotations

import math
import shutil
import subprocess
import tempfile
from pathlib import Path

from starlette.concurrency import run_in_threadpool

from app.domain.entities import VideoChunk
from app.exceptions import DomainError


class FfmpegVideoSplitter:
    """Splits oversized videos into playable chunks under target_chunk_bytes."""

    async def split_video(
        self,
        *,
        content: bytes,
        suffix: str,
        target_chunk_bytes: int,
    ) -> list[VideoChunk]:
        if shutil.which("ffmpeg") is None:
            raise DomainError(
                "ffmpeg is required on the backend server to split videos larger than 50 MB.",
                code="ffmpeg_unavailable",
            )
        return await run_in_threadpool(
            self._split_sync,
            content,
            suffix,
            target_chunk_bytes,
        )

    @classmethod
    def _split_sync(
        cls,
        content: bytes,
        suffix: str,
        target_chunk_bytes: int,
    ) -> list[VideoChunk]:
        ext = suffix if suffix in (".mp4", ".mov", ".webm") else ".mp4"
        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp_path = Path(tmp_dir)
            input_path = tmp_path / f"input{ext}"
            input_path.write_bytes(content)

            duration = cls._probe_duration(input_path)
            if duration is None or duration <= 0:
                raise DomainError(
                    "Unable to determine duration of large video for splitting.",
                    code="video_split_failed",
                )

            safe_target = max(1024 * 1024, int(target_chunk_bytes * 0.88))
            estimated_parts = max(2, math.ceil(len(content) / safe_target))
            segment_seconds = max(1.0, duration / estimated_parts)

            part_files = cls._segment_stream_copy(
                input_path=input_path,
                out_dir=tmp_path,
                ext=ext,
                segment_seconds=segment_seconds,
            )

            # Fallback to precise time-sliced re-encode if sparse keyframes prevented splitting
            # or if any segment still exceeds the storage target cap.
            needs_reencode = len(part_files) < 2 or any(
                p.stat().st_size > target_chunk_bytes for p in part_files
            )
            if needs_reencode:
                part_files = cls._split_precise_reencode(
                    input_path=input_path,
                    out_dir=tmp_path,
                    duration=duration,
                    part_count=estimated_parts,
                )

            chunks: list[VideoChunk] = []
            for idx, part_path in enumerate(part_files, start=1):
                part_bytes = part_path.read_bytes()
                if not part_bytes:
                    continue
                chunks.append(
                    VideoChunk(
                        part_number=idx,
                        content=part_bytes,
                        duration_seconds=cls._probe_duration(part_path),
                    )
                )

            if not chunks:
                raise DomainError(
                    "Failed to split video into playable parts.",
                    code="video_split_failed",
                )
            return chunks

    @staticmethod
    def _segment_stream_copy(
        *,
        input_path: Path,
        out_dir: Path,
        ext: str,
        segment_seconds: float,
    ) -> list[Path]:
        pattern = str(out_dir / f"copy_%03d{ext}")
        cmd = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(input_path),
            "-map",
            "0:v:0",
            "-map",
            "0:a?",
            "-c",
            "copy",
            "-f",
            "segment",
            "-segment_time",
            f"{segment_seconds:.2f}",
            "-reset_timestamps",
            "1",
        ]
        if ext in (".mp4", ".mov"):
            cmd.extend(["-segment_format_options", "movflags=+faststart"])
        cmd.extend(["-y", pattern])

        result = subprocess.run(cmd, capture_output=True, text=True, timeout=180, check=False)
        if result.returncode != 0:
            return []
        return sorted(out_dir.glob(f"copy_*{ext}"))

    @staticmethod
    def _split_precise_reencode(
        *,
        input_path: Path,
        out_dir: Path,
        duration: float,
        part_count: int,
    ) -> list[Path]:
        slice_seconds = duration / max(2, part_count)
        outputs: list[Path] = []
        for idx in range(max(2, part_count)):
            start = idx * slice_seconds
            if start >= duration - 0.1:
                break
            out_path = out_dir / f"reenc_{idx:03d}.mp4"
            cmd = [
                "ffmpeg",
                "-hide_banner",
                "-loglevel",
                "error",
                "-ss",
                f"{start:.2f}",
                "-i",
                str(input_path),
                "-t",
                f"{slice_seconds:.2f}",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "24",
                "-c:a",
                "aac",
                "-movflags",
                "+faststart",
                "-y",
                str(out_path),
            ]
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=180, check=False)
            if res.returncode == 0 and out_path.exists() and out_path.stat().st_size > 0:
                outputs.append(out_path)
        return outputs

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
            timeout=15,
            check=False,
        )
        if result.returncode != 0:
            return None
        try:
            value = float(result.stdout.strip())
            return round(value, 2) if value > 0 else None
        except ValueError:
            return None
