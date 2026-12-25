# Arquitectura Técnica de Destraba: Inglés al Oído (v1.5)

Destraba mantiene una arquitectura **100% Local-First, Offline-Ready y $0/mes** sin backend, sin login obligatorio y sin APIs de IA de pago en runtime.

---

## 1. Decisiones Técnicas Innegociables

- **MP3 48 kbps mono (24 kHz) normalizado a -16 LUFS (EBU R128 2-pass):** compatibilidad universal en iOS Safari, Android y Desktop, con dispersión entre las 6 voces Kokoro `< 1.5 dB` y velocidades calibradas por nivel (`A1–A2`: `0.96x / 0.78x`, `B1–C1`: `1.05x / 0.82x`).
- **Cero MP3s en Workbox precache:** todos los `/audio/*.mp3` pasan exclusivamente por `CacheFirst` + **`RangeRequestsPlugin`** (`maxEntries: 2500`, 180 días) para responder `206 Partial Content` en iOS Safari offline.
- **Carga offline resiliente (`Promise.allSettled`) + descarga/borrado por pack:** `manifest.json` precacheado + `audio_bytes` exactos por pack + verificación estricta de `Content-Type` (`audio/*` y `application/json`) para impedir que un fallback SPA `index.html` contamine el caché.
- **Cero Web Speech API (STT) y cero Whisper WASM:** grabación local con `MediaRecorder` sin timeslice (protege contenedores MP4 en iOS Safari), liberación inmediata de `MediaStreamTrack`s, token anti-fuga durante `getUserMedia()`, `AudioContext` compatible con estado `'interrupted'` de iOS, recorte PCM en memoria para A/B y `skipDecode: true` + carga perezosa de `ArrayBuffer` en el Simulador de 60s.
- **FSRS-5 limpio + Radar honesto:** protección contra `clock skew`, tope por `AssistLevel` (`audio Claro` y `Glosario` no penalizan; `choices`/`hint` limitan grado FSRS y aplican piso `0.35` en el Radar), y el Radar nunca marca categorías `Sin datos` como prioridad.
- **Respaldo JSON endurecido:** límite 5 MB, validación de rangos FSRS, bloqueo de claves peligrosas (`__proto__`), eliminación de propiedades desconocidas, confirmación explícita antes de sobrescribir y revocación diferida de ObjectURL para descargas en iOS Safari / Firefox.
