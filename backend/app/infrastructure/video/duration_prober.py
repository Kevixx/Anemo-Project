from __future__ import annotations

import shutil
import subprocess
import tempfile
from pathlib import Path

from starlette.concurrency import run_in_threadpool


class FfprobeDurationProber:
    async def probe_duration_seconds(self, content: bytes, suffix: str) -> float | None:
        if not content or shutil.which("ffprobe") is None:
            return None
        return await run_in_threadpool(self._probe_sync, content, suffix)

    @staticmethod
    def _probe_sync(content: bytes, suffix: str) -> float | None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            video_path = Path(tmp_dir) / f"clip{suffix}"
            video_path.write_bytes(content)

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

        raw_value = result.stdout.strip()
        try:
            duration = float(raw_value)
        except ValueError:
            return None
        return round(duration, 2) if duration > 0 else None
