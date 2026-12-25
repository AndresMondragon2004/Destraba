#!/usr/bin/env python3
"""
Destraba Open Pack Spec v1.1 Validator & Pack Compiler (retrocompatible with v1.0).

Validates:
1. All pack JSON files in content/packs/*.json against content/schema/pack.schema.json.
2. content/interview_prompts.json against content/schema/interview_prompts.schema.json.
3. Semantic & linguistic invariants:
   - Globally unique card IDs, pack IDs, and normalized card texts (no duplicate sentences).
   - cloze_prompt contains exactly one '___' and substituting cloze_answer reconstructs text.
   - cloze_answer is present in accepted_answers.
   - Every connected_speech[].written phrase appears in text (case-insensitive) with NO overlapping spans.
   - Prohibits flap_t phenomenon on en-GB voices.
   - Requires distractors on A1/A2 cards and prevents collisions with accepted_answers or duplicates.
   - Every glossary[].term appears inside text (case-insensitive).
   - voice_id prefix matches accent ('a*' -> en-US, 'b*' -> en-GB).
   - Audio URL paths match expected /audio/<pack_id>/<id>_*.mp3 convention.
   - (--check-audio) All referenced MP3 files exist in frontend/public and are > 1 KB.
   - (--check-sync) frontend/public/packs/*.json + manifest.json exactly match content/.
4. (--sync-public) Writes compiled packs + manifest.json with exact audio_bytes to frontend/public/packs/.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator

ROOT_DIR = Path(__file__).resolve().parent.parent
CONTENT_DIR = ROOT_DIR / "content"
PACKS_DIR = CONTENT_DIR / "packs"
SCHEMA_DIR = CONTENT_DIR / "schema"
PUBLIC_DIR = ROOT_DIR / "frontend" / "public"
PUBLIC_PACKS_DIR = PUBLIC_DIR / "packs"

PACK_ORDER = [
    # 60s viral challenges
    "diagnostic-oido",
    "diagnostic-calcos",
    "diagnostic-5",
    # Foundations & Everyday (A2-B1)
    "basics-everyday-a2",
    "travel-conversation-a2",
    "es-en-traps-cotidiano",
    "everyday-connected",
    # Tech & Remote (B1-C1)
    "remote-standups",
    "tech-interviews",
    "code-reviews-arch",
    "es-en-traps",
]

MIN_AUDIO_BYTES = 1024


def load_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise ValueError(f"Failed to parse JSON {path}: {exc}") from exc


def normalize_text_key(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9'\s]", "", text.lower())).strip()


def infer_track(pack: dict[str, Any]) -> str:
    if "track" in pack and pack["track"]:
        return str(pack["track"])
    audience = pack.get("audience")
    if audience == "diagnostic":
        return "diagnostic"
    if audience == "general":
        return "everyday"
    return "tech_remote"


def validate_voice_accent(voice_id: str, accent: str) -> str | None:
    if voice_id.startswith("a") and accent != "en-US":
        return f"US voice '{voice_id}' must use accent 'en-US' (got '{accent}')"
    if voice_id.startswith("b") and accent != "en-GB":
        return f"UK voice '{voice_id}' must use accent 'en-GB' (got '{accent}')"
    return None


def get_audio_size(audio_url: str) -> int:
    rel = audio_url.lstrip("/")
    audio_path = PUBLIC_DIR / rel
    if not audio_path.exists():
        return 0
    return audio_path.stat().st_size


def check_audio_file(audio_url: str, errors: list[str], ctx: str) -> None:
    rel = audio_url.lstrip("/")
    audio_path = PUBLIC_DIR / rel
    if not audio_path.exists():
        errors.append(f"{ctx}: missing audio file {audio_path.relative_to(ROOT_DIR)}")
        return
    size = audio_path.stat().st_size
    if size < MIN_AUDIO_BYTES:
        errors.append(
            f"{ctx}: audio file {audio_path.relative_to(ROOT_DIR)} is too small ({size} bytes < {MIN_AUDIO_BYTES})"
        )


def build_compiled_outputs(
    loaded_packs: list[tuple[Path, dict[str, Any]]],
    interview_data: dict[str, Any] | None,
    total_cards: int,
    prompt_count: int,
) -> dict[str, str]:
    order_index = {pid: i for i, pid in enumerate(PACK_ORDER)}
    sorted_packs = sorted(
        loaded_packs,
        key=lambda item: (order_index.get(item[1]["pack_id"], 999), item[1]["pack_id"]),
    )

    outputs: dict[str, str] = {}
    manifest_packs: list[dict[str, Any]] = []
    all_audio_urls: list[str] = []
    total_audio_bytes = 0

    for _, pack in sorted_packs:
        pack_id = pack["pack_id"]
        outputs[f"{pack_id}.json"] = json.dumps(pack, ensure_ascii=False, indent=2) + "\n"

        pack_audio_urls: list[str] = []
        pack_audio_bytes = 0
        for card in pack["cards"]:
            pack_audio_urls.append(card["audio_normal"])
            pack_audio_urls.append(card["audio_slow"])
            pack_audio_bytes += get_audio_size(card["audio_normal"])
            pack_audio_bytes += get_audio_size(card["audio_slow"])

        all_audio_urls.extend(pack_audio_urls)
        total_audio_bytes += pack_audio_bytes

        entry: dict[str, Any] = {
            "pack_id": pack_id,
            "title": pack["title"],
            "title_es": pack["title_es"],
            "description_es": pack["description_es"],
            "audience": pack["audience"],
            "track": infer_track(pack),
            "cefr_range": pack["cefr_range"],
            "card_count": len(pack["cards"]),
            "url": f"/packs/{pack_id}.json",
            "audio_urls": pack_audio_urls,
            "audio_bytes": pack_audio_bytes,
        }
        if "challenge_slug" in pack:
            entry["challenge_slug"] = pack["challenge_slug"]
        if "challenge_hook_es" in pack:
            entry["challenge_hook_es"] = pack["challenge_hook_es"]
        manifest_packs.append(entry)

    interview_audio_urls: list[str] = []
    interview_audio_bytes = 0
    if interview_data is not None:
        outputs["interview_prompts.json"] = (
            json.dumps(interview_data, ensure_ascii=False, indent=2) + "\n"
        )
        interview_audio_urls = [p["audio_url"] for p in interview_data["prompts"]]
        interview_audio_bytes = sum(get_audio_size(u) for u in interview_audio_urls)
        all_audio_urls.extend(interview_audio_urls)
        total_audio_bytes += interview_audio_bytes

    manifest = {
        "spec_version": "1.1",
        "total_cards": total_cards,
        "total_interview_prompts": prompt_count,
        "total_audio_files": len(all_audio_urls),
        "total_audio_bytes": total_audio_bytes,
        "packs": manifest_packs,
        "interview_prompts": {
            "pack_id": "interview-sim-15",
            "count": prompt_count,
            "url": "/packs/interview_prompts.json",
            "audio_urls": interview_audio_urls,
            "audio_bytes": interview_audio_bytes,
        },
    }
    outputs["manifest.json"] = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    return outputs


def validate_packs(check_audio: bool, sync_public: bool, check_sync: bool) -> int:
    errors: list[str] = []

    pack_schema = load_json(SCHEMA_DIR / "pack.schema.json")
    prompt_schema = load_json(SCHEMA_DIR / "interview_prompts.schema.json")
    pack_validator = Draft202012Validator(pack_schema)
    prompt_validator = Draft202012Validator(prompt_schema)

    pack_files = sorted(PACKS_DIR.glob("*.json"))
    if not pack_files:
        print(f"ERROR: No pack JSON files found in {PACKS_DIR}", file=sys.stderr)
        return 1

    seen_pack_ids: set[str] = set()
    seen_card_ids: set[str] = set()
    seen_texts: dict[str, str] = {}
    loaded_packs: list[tuple[Path, dict[str, Any]]] = []
    total_cards = 0

    for pack_file in pack_files:
        try:
            pack = load_json(pack_file)
        except ValueError as exc:
            errors.append(str(exc))
            continue

        schema_errors = sorted(pack_validator.iter_errors(pack), key=lambda e: list(e.path))
        for err in schema_errors:
            loc = ".".join(str(p) for p in err.path) or "<root>"
            errors.append(f"[{pack_file.name}] schema error at {loc}: {err.message}")
        if schema_errors:
            continue

        pack_id: str = pack["pack_id"]
        if pack_file.stem != pack_id:
            errors.append(
                f"[{pack_file.name}] filename stem '{pack_file.stem}' must match pack_id '{pack_id}'"
            )

        if pack_id in seen_pack_ids:
            errors.append(f"[{pack_file.name}] duplicate pack_id '{pack_id}'")
        seen_pack_ids.add(pack_id)

        for idx, card in enumerate(pack["cards"]):
            card_id = card["id"]
            ctx = f"[{pack_id}:{card_id} (#{idx + 1})]"

            if card_id in seen_card_ids:
                errors.append(f"{ctx} duplicate card id across packs")
            seen_card_ids.add(card_id)
            total_cards += 1

            text: str = card["text"]
            norm_text = normalize_text_key(text)
            if norm_text in seen_texts:
                errors.append(
                    f"{ctx} duplicate sentence text already used by {seen_texts[norm_text]}: {text!r}"
                )
            else:
                seen_texts[norm_text] = f"{pack_id}:{card_id}"

            cloze_prompt: str = card["cloze_prompt"]
            cloze_answer: str = card["cloze_answer"]

            blank_count = cloze_prompt.count("___")
            if blank_count != 1:
                errors.append(
                    f"{ctx} cloze_prompt must contain exactly one '___' placeholder (found {blank_count})"
                )
            else:
                reconstructed = cloze_prompt.replace("___", cloze_answer, 1)
                if reconstructed != text:
                    errors.append(
                        f"{ctx} cloze mismatch:\n  reconstructed: {reconstructed!r}\n  expected text: {text!r}"
                    )

            accepted_norm = {normalize_text_key(a) for a in card["accepted_answers"]}
            if normalize_text_key(cloze_answer) not in accepted_norm:
                errors.append(f"{ctx} cloze_answer '{cloze_answer}' must be listed in accepted_answers")

            # Distractors check (mandatory on A1/A2, optional elsewhere)
            distractors = card.get("distractors")
            if card["cefr"] in ("A1", "A2") and not distractors:
                errors.append(f"{ctx} A1/A2 card must provide 2-3 'distractors'")
            if distractors:
                seen_dist: set[str] = set()
                for dist in distractors:
                    dn = normalize_text_key(dist)
                    if dn in accepted_norm:
                        errors.append(f"{ctx} distractor '{dist}' collides with accepted_answers")
                    if dn in seen_dist:
                        errors.append(f"{ctx} duplicate distractor '{dist}'")
                    seen_dist.add(dn)

            text_lower = text.lower()

            # Connected speech span presence, non-overlap & en-GB flap_t rule
            spans: list[tuple[int, int, str]] = []
            for feat in card["connected_speech"]:
                written = feat["written"]
                if card["accent"] == "en-GB" and feat["phenomenon"] == "flap_t":
                    errors.append(
                        f"{ctx} en-GB voice '{card['voice_id']}' cannot use phenomenon 'flap_t' ('{written}')"
                    )
                pos = text_lower.find(written.lower())
                if pos == -1:
                    errors.append(
                        f"{ctx} connected_speech.written '{written}' not found in text '{text}'"
                    )
                else:
                    spans.append((pos, pos + len(written), written))

            spans.sort(key=lambda s: s[0])
            for i in range(len(spans) - 1):
                if spans[i][1] > spans[i + 1][0]:
                    errors.append(
                        f"{ctx} overlapping connected_speech spans: '{spans[i][2]}' overlaps '{spans[i + 1][2]}'"
                    )

            # Glossary term validation
            for g in card.get("glossary", []):
                term = g["term"]
                if term.lower() not in text_lower:
                    errors.append(f"{ctx} glossary term '{term}' not found in text '{text}'")

            va_err = validate_voice_accent(card["voice_id"], card["accent"])
            if va_err:
                errors.append(f"{ctx} {va_err}")

            expected_normal = f"/audio/{pack_id}/{card_id}_normal.mp3"
            expected_slow = f"/audio/{pack_id}/{card_id}_slow.mp3"
            if card["audio_normal"] != expected_normal:
                errors.append(f"{ctx} audio_normal must be '{expected_normal}', got '{card['audio_normal']}'")
            if card["audio_slow"] != expected_slow:
                errors.append(f"{ctx} audio_slow must be '{expected_slow}', got '{card['audio_slow']}'")

            if check_audio:
                check_audio_file(card["audio_normal"], errors, f"{ctx} normal")
                check_audio_file(card["audio_slow"], errors, f"{ctx} slow")

        loaded_packs.append((pack_file, pack))

    # Validate interview_prompts.json
    interview_file = CONTENT_DIR / "interview_prompts.json"
    interview_data: dict[str, Any] | None = None
    if not interview_file.exists():
        errors.append("Missing content/interview_prompts.json")
    else:
        try:
            interview_data = load_json(interview_file)
            p_errors = sorted(prompt_validator.iter_errors(interview_data), key=lambda e: list(e.path))
            for err in p_errors:
                loc = ".".join(str(p) for p in err.path) or "<root>"
                errors.append(f"[interview_prompts.json] schema error at {loc}: {err.message}")
            if not p_errors:
                seen_prompt_ids: set[str] = set()
                for prompt in interview_data["prompts"]:
                    pid = prompt["id"]
                    ctx = f"[interview-sim-15:{pid}]"
                    if pid in seen_prompt_ids:
                        errors.append(f"{ctx} duplicate prompt id")
                    seen_prompt_ids.add(pid)
                    va_err = validate_voice_accent(prompt["voice_id"], prompt["accent"])
                    if va_err:
                        errors.append(f"{ctx} {va_err}")
                    expected_url = f"/audio/interview-sim-15/{pid}.mp3"
                    if prompt["audio_url"] != expected_url:
                        errors.append(f"{ctx} audio_url must be '{expected_url}', got '{prompt['audio_url']}'")
                    if check_audio:
                        check_audio_file(prompt["audio_url"], errors, ctx)
        except ValueError as exc:
            errors.append(str(exc))

    prompt_count = len(interview_data["prompts"]) if interview_data else 0

    compiled = (
        build_compiled_outputs(loaded_packs, interview_data, total_cards, prompt_count)
        if not errors
        else {}
    )

    if check_sync and not errors:
        expected_names = set(compiled.keys())
        actual_names = (
            {p.name for p in PUBLIC_PACKS_DIR.glob("*.json")} if PUBLIC_PACKS_DIR.exists() else set()
        )
        extra = actual_names - expected_names
        missing = expected_names - actual_names
        if extra:
            errors.append(f"Stale files in frontend/public/packs/: {sorted(extra)}")
        if missing:
            errors.append(f"Missing synced files in frontend/public/packs/: {sorted(missing)}")
        for name, expected_content in compiled.items():
            target = PUBLIC_PACKS_DIR / name
            if target.exists():
                actual_content = target.read_text(encoding="utf-8")
                if actual_content != expected_content:
                    errors.append(
                        f"Out-of-sync file frontend/public/packs/{name} (run scripts/validate_packs.py --sync-public)"
                    )

    if errors:
        print(f"VALIDATION FAILED ({len(errors)} error(s)):", file=sys.stderr)
        for e in errors[:80]:
            print(f"  - {e}", file=sys.stderr)
        if len(errors) > 80:
            print(f"  ... and {len(errors) - 80} more errors.", file=sys.stderr)
        return 1

    print(
        f"OK: Validated {len(loaded_packs)} packs ({total_cards} cards) + "
        f"{prompt_count} speaking prompts"
        f"{' + all audio MP3s' if check_audio else ' (audio check skipped)'}"
        f"{' + public/packs in sync' if check_sync else ''}."
    )

    if sync_public:
        PUBLIC_PACKS_DIR.mkdir(parents=True, exist_ok=True)
        # Clean up stale JSONs that no longer exist in content/
        for existing in PUBLIC_PACKS_DIR.glob("*.json"):
            if existing.name not in compiled:
                existing.unlink()
        for name, content_str in compiled.items():
            (PUBLIC_PACKS_DIR / name).write_text(content_str, encoding="utf-8")
        print(
            f"SYNCED: Wrote {len(compiled)} files (packs + interview_prompts.json + manifest.json) to frontend/public/packs/"
        )

    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate Destraba Open Pack Spec v1.1 content.")
    parser.add_argument(
        "--check-audio",
        action="store_true",
        help="Verify that all referenced MP3 files exist in frontend/public/audio and are > 1 KB.",
    )
    parser.add_argument(
        "--sync-public",
        action="store_true",
        help="Copy validated packs and generate frontend/public/packs/manifest.json.",
    )
    parser.add_argument(
        "--check-sync",
        action="store_true",
        help="Fail if frontend/public/packs/ does not exactly match compiled content/.",
    )
    args = parser.parse_args()
    return validate_packs(
        check_audio=args.check_audio,
        sync_public=args.sync_public,
        check_sync=args.check_sync,
    )


if __name__ == "__main__":
    raise SystemExit(main())
