# Destraba: Inglés al oído

> **Entrena tu oído y tu voz para inglés real del día a día, viajes y trabajo remoto en 5 minutos al día — 100% gratis, open-source, local-first y offline ($0/mes).**

**Destraba** está pensado para hispanohablantes desde **A2 hasta C1** que leen o estudian inglés pero sienten que al hablarlo o escucharlo en la vida real todo suena demasiado rápido (*connected speech*) o caen en calcos del español (*“depend of”*, *“I am agree”*, *“explain me”*).

---

## Qué incluye v1.5

1. **Bienvenida cálida de 2 toques (10s, sin registro):** elige tu ruta (`☀️ Día a Día y Básico`, `✈️ Viajes y Conversación` o `💼 Trabajo Remoto y Tech`) y tu nivel de apoyo (`🌱 Paso a paso`, `🎧 Con pistas` o `🚀 Reto real`).
2. **Escalera de 3 Niveles de Apoyo + Glosario táctil inline:**
   - **🌱 Paso a paso:** audio `Claro` primero + 3–4 opciones trampa ES→EN con empujón amable antes de pasar a escritura.
   - **🎧 Con pistas:** Smart Cloze con botón progresivo de 3 pistas (`h___ b___` → sentido en español → 4 opciones) y calificación **Ámbar “¡Casi!”** por errores de ortografía o homófonos.
   - **🚀 Reto real:** hueco abierto o dictado completo con diff palabra por palabra tolerante a contracciones y escritura rápida en móvil.
   - **Glosario táctil sin penalización:** toca modismos o jerga subrayados en azul (*infra*, *carry-on*, *rain check*, *staging*…) para ver su significado al instante.
   - **Desbloqueo `🔊 Lento → Rápido`**, mapa humano de *Connected Speech* (*Se unen*, *Se acorta*, *T suave*, *Letra muda*) y comparación opcional **A/B (`Nativo → Tu voz`)**.
3. **280 tarjetas curadas en 11 packs + 23 retos de voz** bajo el **[Open Pack Spec v1.1](docs/OPEN_PACK_SPEC.md)**, con descarga y borrado offline **pack por pack** mostrando su peso real en MB.
4. **3 Retos Virales de 60 segundos compartibles en PNG:**
   - `/?reto=oido` — *¿Entiendes inglés real o solo inglés de escuela?*
   - `/?reto=calcos` — *5 frases en inglés que casi todos los hispanohablantes decimos mal*
   - `/?reto=tech` — *¿Sobrevives a una entrevista técnica remota en inglés?*
   - Genera tarjeta descargable en PNG estilo Wordle (`🟢🟢🟡🔴🟢`) + **Arquetipo de Oído** 100% en navegador.
5. **Simulador de Voz “Día 1 vs. Día 7” (Tab `Hablar`):** 8 situaciones cotidianas A2–B1 + 15 preguntas reales de entrevista STAR B1–C1 con grabaciones locales comprimidas, indicador exacto de MB usados y comparación Día 1 vs. Día 7.

---

## Stack Técnico

- **Frontend:** React 19 · TypeScript (`strict`) · Vite 8 · Tailwind CSS v4 · `vite-plugin-pwa` (Workbox `CacheFirst` + `RangeRequestsPlugin` con `maxEntries: 2500` y cero MP3s en precache para compatibilidad total con `206 Partial Content` en iOS Safari)
- **Persistencia local:** Dexie.js (`destraba_db_v1`) + `navigator.storage.persist()` + Export/Import `.json` endurecido con validación estricta y confirmación
- **Repetición espaciada:** `ts-fsrs` (**FSRS-5**) con protección ante desfase de reloj (`clock skew`) y ajuste limpio por `AssistLevel`
- **Pipeline de audio build-time:** Python 3.12 · `kokoro-onnx` (Kokoro-82M, Apache 2.0, verificación SHA-256) · `ffmpeg` 2-pass **EBU R128 `loudnorm`** (`-16 LUFS`, MP3 48 kbps mono 24 kHz) con velocidades por nivel (`A2` vs `B1–C1`)
- **Tests y CI:** Vitest (8 suites) + `fake-indexeddb` + `scripts/validate_packs.py --check-audio --check-sync` en GitHub Actions

Consulta [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) para los detalles de ingeniería.

---

## Desarrollo local

```bash
cd frontend
npm install
npm run typecheck
npm test
npm run dev
```

### Validar o regenerar packs de audio

```bash
scripts/.venv/Scripts/python.exe scripts/validate_packs.py --sync-public
scripts/.venv/Scripts/python.exe scripts/build_audio.py
scripts/.venv/Scripts/python.exe scripts/validate_packs.py --check-audio --check-sync
scripts/.venv/Scripts/python.exe scripts/build_audio.py --measure-loudness
```

---

## Despliegue gratis ($0/mes)

- **Cloudflare Pages (recomendado):** Root directory = `frontend`, Build command = `npm run build`, Output directory = `dist`. [frontend/public/_headers](frontend/public/_headers) configura `Accept-Ranges: bytes` y headers de seguridad.
- **Vercel:** Root directory = `frontend`. [frontend/vercel.json](frontend/vercel.json) excluye `/audio/*` y `/packs/*` del rewrite SPA y aplica los mismos headers.

---

## Licencias y Atribuciones

- Código fuente: [MIT](LICENSE)
- Contenido curado (`content/`): [CC-BY-4.0](content/LICENSE)
- Voces pre-generadas: Kokoro-82M (`Apache-2.0`, ver [NOTICE](NOTICE))
