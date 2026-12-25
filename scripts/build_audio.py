#!/usr/bin/env python3
"""
Destraba Build-Time Audio Generator (Kokoro-82M ONNX + FFmpeg EBU R128 Loudnorm).

Generates universal iOS/Android/Desktop-compatible MP3 audio (48 kbps, 24 kHz mono):
- Level-aware speaking speeds per card:
    * A1-A2: normal=0.96, slow=0.78
    * B1-C1: normal=1.05, slow=0.82
- Level-aware speaking speeds per voice/interview prompt:
    * A1-A2: 0.94
    * B1-C1: 1.00

Features:
- SHA-256 verification of Apache-2.0 Kokoro v1.0 ONNX model & voice weights.
- Automatic US/UK phonemizer mapping ('en-US' -> 'en-us', 'en-GB' -> 'en-gb').
- Real sample_rate handling + silent-buffer guard.
- 2-pass FFmpeg EBU R128 loudness normalization (I=-16 LUFS, TP=-1.5 dBTP, LRA=11) so all 6
  voices achieve uniform perceived loudness (< 1.5 dB spread).
- Incremental build cache (scripts/.audio_cache.json) keyed by v2 sha256(text|voice|lang|speed).
- --measure-loudness utility to verify per-voice median dBFS parity across all generated MP3s.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import statistics
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf

ROOT_DIR = Path(__file__).resolve().parent.parent
CONTENT_DIR = ROOT_DIR / "content"
PACKS_DIR = CONTENT_DIR / "packs"
PUBLIC_DIR = ROOT_DIR / "frontend" / "public"
MODELS_DIR = Path(__file__).resolve().parent / "models"
CACHE_FILE = Path(__file__).resolve().parent / ".audio_cache.json"

MODEL_URL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx"
VOICES_URL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin"

MODEL_SHA256 = "7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5"
VOICES_SHA256 = "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"

CACHE_VERSION = "v2"


def find_ffmpeg() -> str:
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        return ffmpeg
    try:
        import imageio_ffmpeg  # type: ignore[import-not-found]

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        pass
    raise RuntimeError(
        "ffmpeg not found in PATH. Install it (e.g. `winget install Gyan.FFmpeg`) and restart your shell."
    )


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest().lower()


def download_file(url: str, dest: Path, expected_sha256: str) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    print(f"Downloading {dest.name} from {url} ...")

    def progress(block_num: int, block_size: int, total_size: int) -> None:
        if total_size > 0:
            pct = min(100.0, (block_num * block_size / total_size) * 100.0)
            sys.stdout.write(f"\r  {dest.name}: {pct:5.1f}%")
            sys.stdout.flush()

    urllib.request.urlretrieve(url, tmp, reporthook=progress)
    sys.stdout.write("\n")

    actual_sha = sha256_file(tmp)
    if actual_sha != expected_sha256.lower():
        tmp.unlink(missing_ok=True)
        raise RuntimeError(
            f"SHA-256 mismatch for {dest.name}! expected={expected_sha256}, actual={actual_sha}"
        )
    tmp.replace(dest)
    print(f"Verified SHA-256 for {dest.name} OK.")


def ensure_models() -> tuple[Path, Path]:
    model_path = MODELS_DIR / "kokoro-v1.0.onnx"
    voices_path = MODELS_DIR / "voices-v1.0.bin"

    if not model_path.exists():
        download_file(MODEL_URL, model_path, MODEL_SHA256)
    elif sha256_file(model_path) != MODEL_SHA256:
        raise RuntimeError(f"Corrupted local model {model_path.name}: SHA-256 mismatch.")

    if not voices_path.exists():
        download_file(VOICES_URL, voices_path, VOICES_SHA256)
    elif sha256_file(voices_path) != VOICES_SHA256:
        raise RuntimeError(f"Corrupted local voices {voices_path.name}: SHA-256 mismatch.")

    return model_path, voices_path


def accent_to_kokoro_lang(accent: str) -> str:
    return "en-gb" if accent == "en-GB" else "en-us"


def card_speeds_for_cefr(cefr: str) -> tuple[float, float]:
    if cefr in ("A1", "A2"):
        return (0.96, 0.78)
    return (1.05, 0.82)


def prompt_speed_for_cefr(cefr: str) -> float:
    return 0.94 if cefr in ("A1", "A2") else 1.00


def trim_and_check_audio(samples: np.ndarray, sample_rate: int, label: str) -> np.ndarray:
    """Trim dead leading/trailing silence using real sample_rate and guard against silent TTS output."""
    if sample_rate <= 0:
        raise RuntimeError(f"Invalid sample_rate={sample_rate} for {label}")

    audio = np.asarray(samples, dtype=np.float32)
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    if audio.size == 0:
        raise RuntimeError(f"Kokoro returned empty audio buffer for {label}")

    rms_raw = float(np.sqrt(np.mean(audio**2)))
    if rms_raw < 1e-4:
        raise RuntimeError(f"Kokoro returned near-silent buffer (rms={rms_raw:.6f}) for {label}")

    abs_audio = np.abs(audio)
    threshold = 0.008
    non_silent = np.where(abs_audio > threshold)[0]
    if non_silent.size > 0:
        pad = int(0.065 * sample_rate)
        start = max(0, int(non_silent[0]) - pad)
        end = min(len(audio), int(non_silent[-1]) + pad)
        audio = audio[start:end]

    # Soft peak safety before handing to FFmpeg loudnorm
    peak = float(np.max(np.abs(audio)))
    if peak > 0.98:
        audio = audio * (0.98 / peak)
    return np.clip(audio, -1.0, 1.0)


def parse_loudnorm_json(stderr_text: str) -> dict[str, Any] | None:
    match = re.search(r"\{\s*\"input_i\"\s*:\s*.*?\}", stderr_text, flags=re.DOTALL)
    if not match:
        return None
    try:
        return json.loads(match.group(0))
    except Exception:
        return None


def encode_mp3_loudnorm(ffmpeg_bin: str, samples: np.ndarray, sample_rate: int, out_mp3: Path) -> None:
    """Encode WAV -> MP3 48kbps 24kHz mono with 2-pass FFmpeg EBU R128 loudnorm (-16 LUFS)."""
    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp_wav:
        wav_path = Path(tmp_wav.name)

    try:
        sf.write(wav_path, samples, sample_rate, subtype="PCM_16")

        # Pass 1: measure true loudness statistics
        pass1 = subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-i",
                str(wav_path),
                "-af",
                "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json",
                "-f",
                "null",
                "-",
            ],
            capture_output=True,
            text=True,
            check=True,
        )
        stats = parse_loudnorm_json(pass1.stderr)

        # Build Pass 2 filter: linear 2-pass loudnorm when measurement is valid
        if (
            stats
            and stats.get("input_i") not in (None, "-inf", "inf")
            and float(stats["input_i"]) > -60.0
        ):
            af_filter = (
                "loudnorm=I=-16:TP=-1.5:LRA=11:linear=true:"
                f"measured_I={stats['input_i']}:"
                f"measured_TP={stats['input_tp']}:"
                f"measured_LRA={stats['input_lra']}:"
                f"measured_thresh={stats['input_thresh']}:"
                f"offset={stats['target_offset']}"
            )
        else:
            af_filter = "loudnorm=I=-16:TP=-1.5:LRA=11"

        subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-loglevel",
                "error",
                "-i",
                str(wav_path),
                "-af",
                af_filter,
                "-ar",
                "24000",
                "-ac",
                "1",
                "-c:a",
                "libmp3lame",
                "-b:a",
                "48k",
                "-write_xing",
                "1",
                str(out_mp3),
            ],
            check=True,
        )
    finally:
        wav_path.unlink(missing_ok=True)


def content_hash(text: str, voice_id: str, lang: str, speed: float) -> str:
    payload = f"{CACHE_VERSION}|{text}|{voice_id}|{lang}|{speed:.2f}|loudnorm16".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()[:16]


def load_cache() -> dict[str, str]:
    if CACHE_FILE.exists():
        try:
            return json.loads(CACHE_FILE.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def save_cache(cache: dict[str, str]) -> None:
    CACHE_FILE.write_text(json.dumps(cache, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def collect_jobs(only_pack: str | None) -> list[dict[str, Any]]:
    jobs: list[dict[str, Any]] = []

    for pack_file in sorted(PACKS_DIR.glob("*.json")):
        pack = json.loads(pack_file.read_text(encoding="utf-8"))
        pack_id = pack["pack_id"]
        if only_pack and pack_id != only_pack:
            continue
        for card in pack["cards"]:
            lang = accent_to_kokoro_lang(card["accent"])
            normal_speed, slow_speed = card_speeds_for_cefr(card["cefr"])
            jobs.append(
                {
                    "label": f"{pack_id}/{card['id']}_normal",
                    "text": card["text"],
                    "voice_id": card["voice_id"],
                    "lang": lang,
                    "speed": normal_speed,
                    "out_rel": card["audio_normal"].lstrip("/"),
                }
            )
            jobs.append(
                {
                    "label": f"{pack_id}/{card['id']}_slow",
                    "text": card["text"],
                    "voice_id": card["voice_id"],
                    "lang": lang,
                    "speed": slow_speed,
                    "out_rel": card["audio_slow"].lstrip("/"),
                }
            )

    interview_file = CONTENT_DIR / "interview_prompts.json"
    if interview_file.exists() and (only_pack is None or only_pack == "interview-sim-15"):
        interview = json.loads(interview_file.read_text(encoding="utf-8"))
        for prompt in interview["prompts"]:
            lang = accent_to_kokoro_lang(prompt["accent"])
            speed = prompt_speed_for_cefr(prompt["cefr"])
            jobs.append(
                {
                    "label": f"interview-sim-15/{prompt['id']}",
                    "text": prompt["question"],
                    "voice_id": prompt["voice_id"],
                    "lang": lang,
                    "speed": speed,
                    "out_rel": prompt["audio_url"].lstrip("/"),
                }
            )

    return jobs


def measure_loudness_report(ffmpeg_bin: str, jobs: list[dict[str, Any]]) -> int:
    """Measure median mean_volume (dBFS) per voice across all generated MP3s."""
    by_voice: dict[str, list[float]] = {}
    mean_re = re.compile(r"mean_volume:\s*(-?[0-9.]+)\s*dB")

    for job in jobs:
        mp3_path = PUBLIC_DIR / job["out_rel"]
        if not mp3_path.exists():
            print(f"MISSING: {job['out_rel']}", file=sys.stderr)
            return 1
        res = subprocess.run(
            [ffmpeg_bin, "-i", str(mp3_path), "-af", "volumedetect", "-f", "null", "-"],
            capture_output=True,
            text=True,
            check=True,
        )
        m = mean_re.search(res.stderr)
        if m:
            by_voice.setdefault(job["voice_id"], []).append(float(m.group(1)))

    medians: list[float] = []
    print("\nLoudness parity report (median mean_volume dBFS by voice):")
    for voice_id in sorted(by_voice.keys()):
        vals = by_voice[voice_id]
        med = statistics.median(vals)
        medians.append(med)
        print(f"  {voice_id:12s} | n={len(vals):3d} | median={med:6.2f} dBFS | min={min(vals):6.2f} | max={max(vals):6.2f}")

    spread = max(medians) - min(medians) if medians else 0.0
    print(f"Voice median spread: {spread:.2f} dB (target < 1.50 dB)")
    return 0 if spread < 1.5 else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate Destraba MP3 audio assets using Kokoro-82M ONNX.")
    parser.add_argument("--force", action="store_true", help="Regenerate all files ignoring incremental cache.")
    parser.add_argument("--pack", type=str, default=None, help="Only build audio for a specific pack_id.")
    parser.add_argument(
        "--measure-loudness",
        action="store_true",
        help="Measure median dBFS per voice across all MP3s without regenerating.",
    )
    args = parser.parse_args()

    ffmpeg_bin = find_ffmpeg()
    jobs = collect_jobs(args.pack)

    if args.measure_loudness:
        return measure_loudness_report(ffmpeg_bin, jobs)

    from kokoro_onnx import Kokoro

    model_path, voices_path = ensure_models()
    cache = load_cache()

    pending: list[tuple[dict[str, Any], str, Path]] = []
    for job in jobs:
        out_path = PUBLIC_DIR / job["out_rel"]
        h = content_hash(job["text"], job["voice_id"], job["lang"], job["speed"])
        if not args.force and out_path.exists() and out_path.stat().st_size >= 1024 and cache.get(job["out_rel"]) == h:
            continue
        pending.append((job, h, out_path))

    if not pending:
        print(f"All {len(jobs)} audio files are up to date (0 generated).")
        return 0

    print(f"Loading Kokoro ONNX ({model_path.name})... Pending: {len(pending)}/{len(jobs)} MP3 files.", flush=True)
    kokoro = Kokoro(str(model_path), str(voices_path))

    for i, (job, h, out_path) in enumerate(pending, start=1):
        samples, sample_rate = kokoro.create(
            job["text"],
            voice=job["voice_id"],
            speed=job["speed"],
            lang=job["lang"],
        )
        cleaned = trim_and_check_audio(samples, sample_rate, job["label"])
        encode_mp3_loudnorm(ffmpeg_bin, cleaned, sample_rate, out_path)
        cache[job["out_rel"]] = h
        if i % 10 == 0 or i == len(pending):
            save_cache(cache)
            size_kb = out_path.stat().st_size / 1024
            print(
                f"  [{i:3d}/{len(pending):3d}] {job['label']} ({job['voice_id']}, {job['lang']}, {job['speed']}x) -> {size_kb:.1f} KB",
                flush=True,
            )

    save_cache(cache)
    print(f"DONE: Generated {len(pending)} MP3 files.", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
