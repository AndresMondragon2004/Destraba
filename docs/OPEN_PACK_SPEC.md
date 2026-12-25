# Open Pack Spec v1.1 — Guía para contribuir nuevos packs a Destraba

Cualquier persona, creador o profesor de inglés puede aportar un pack nuevo a **Destraba: Inglés al Oído** mediante Pull Request sin tocar código de React o TypeScript. El formato `1.1` es 100% retrocompatible con packs `1.0`.

---

## 1. Flujo rápido

1. Crea `content/packs/<pack_id>.json` (el nombre del archivo debe coincidir con `pack_id`).
2. Valida y sincroniza:
   ```bash
   python scripts/validate_packs.py --sync-public
   ```
3. Genera los MP3s normalizados (2-pass EBU R128 `-16 LUFS`, MP3 48 kbps mono 24 kHz):
   ```bash
   python scripts/build_audio.py --pack <pack_id>
   python scripts/validate_packs.py --check-audio --check-sync
   ```

---

## 2. Campos v1.1 (`content/schema/pack.schema.json`)

- `spec_version`: `"1.0"` o `"1.1"`.
- `track`: `"foundations" | "everyday" | "tech_remote" | "diagnostic"`.
- `cefr_range` y `card.cefr`: `"A1" | "A2" | "B1" | "B2" | "C1"`.
- `distractors` *(opcional en B1–C1; **obligatorio** en `A1`/`A2`)*: 2 a 3 opciones trampa realistas ES→EN que no colisionen con `accepted_answers`.
- `glossary` *(opcional)*: lista de `{ "term": "...", "meaning_es": "..." }` donde `term` aparece literalmente en `text`. Se muestran con subrayado punteado táctil antes de contestar (sin penalizar FSRS) y como fila de vocabulario clave al revelar.
- `challenge_slug` y `challenge_hook_es` *(opcionales para packs `diagnostic`)*: habilitan deep-links `/?reto=<slug>`.

---

## 3. Reglas verificadas en CI (`validate_packs.py --check-audio --check-sync`)

| Regla | Validación automática |
| :--- | :--- |
| **IDs y frases únicas** | Ningún `card.id` ni `card.text` normalizado puede repetirse entre packs. |
| **Cloze exacto** | `cloze_prompt` tiene exactamente un `___` que al sustituirse por `cloze_answer` reconstruye `text`. |
| **Distractores limpios** | Obligatorios en `A1`/`A2`, sin duplicados ni colisión con `accepted_answers`. |
| **Connected Speech válido** | Cada `written` existe en `text`, sin spans superpuestos y sin `flap_t` en voces `en-GB`. |
| **Voces Kokoro y acentos** | `en-US`: `af_heart`, `af_bella`, `am_michael`, `am_adam` · `en-GB`: `bf_emma`, `bm_george`. |
| **Sincronía y MP3s** | Todos los MP3s existen (> 1 KB) y `frontend/public/packs/` + `manifest.json` (con `audio_bytes` reales) coinciden exactamente con `content/`. |
