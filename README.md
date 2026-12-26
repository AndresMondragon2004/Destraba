<div align="center">

<img src="frontend/public/icon.svg" alt="Logo de Destraba" width="88" height="88" />

# Destraba — Inglés al oído

<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=24&duration=3000&pause=1000&color=10B981&center=true&vCenter=true&width=640&lines=Entrena+tu+o%C3%ADdo+con+ingl%C3%A9s+real+(A2%E2%80%93C1);100%25+gratis%2C+sin+anuncios+y+sin+registro;Funciona+sin+internet+%C2%B7+Local-First+PWA&v=1" alt="Destraba Typing SVG" />

<br/>

[![Probar en vivo](https://img.shields.io/badge/🎧_Probar_en_vivo-Destraba_App-10B981?style=for-the-badge&logoColor=white)](https://destraba.jesusandresmt98.workers.dev)
[![Reto de 1 minuto](https://img.shields.io/badge/⚡_Reto_de_1_min-Prueba_tu_oído-F59E0B?style=for-the-badge&logoColor=white)](https://destraba.jesusandresmt98.workers.dev/?reto=oido)
[![Sugerencias](https://img.shields.io/badge/💬_Sugerir_mejoras-Issues-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/AndresMondragon2004/Destraba/issues/new/choose)
[![Licencia MIT](https://img.shields.io/badge/Licencia-MIT_%2B_CC--BY--4.0-0284C7?style=for-the-badge)](LICENSE)

<br/>

**Entrena tu oído y tu voz para inglés real del día a día, viajes y trabajo remoto en 5 minutos al día.**  
*100% gratis · Sin anuncios · Sin cuentas · Modo avión · Código abierto ($0/mes)*

</div>

---

## Vista previa

**Destraba** cuenta con identidad visual dual — **Papel editorial** (modo claro cálido) y **Estudio de audio** (modo oscuro) —, onda sonora sincronizada en tiempo real y arcos de ligaduras musicales que revelan cómo los nativos pegan las palabras al hablar.

<div align="center">
<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/screenshots/onboarding-light.png" alt="Bienvenida en modo claro con prueba de 3s" width="210" />
      <br/><sub><b>Bienvenida (modo claro)</b><br/>Prueba de 3 s y 3 rutas</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/card-reveal-light.png" alt="Tarjeta con audio Natural y Claro y clave ES a EN" width="210" />
      <br/><sub><b>Audio Natural vs. Claro</b><br/>Onda viva + clave ES→EN</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/ligaduras-dark.png" alt="Mapa de ligaduras musicales en modo oscuro" width="210" />
      <br/><sub><b>Ligaduras musicales</b><br/>Feedback y pronunciación real</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/mapa-oido-dark.png" alt="Meta diaria, racha semanal y mapa de oído" width="210" />
      <br/><sub><b>Progreso y mapa de oído</b><br/>Meta de 5 min + FSRS</sub>
    </td>
  </tr>
</table>
</div>

---

## Por qué existe Destraba

Muchos hispanohablantes entre **A2 y C1** leen inglés sin problema, pero al escucharlo en una conversación o entrevista real sienten que todo suena pegado y demasiado rápido (*connected speech*: `What are you going to` → `wa-da-ya go-na`) o tropiezan con calcos del español (*“depend of”*, *“I am agree”*, *“explain me”*).

**Destraba** ataca justo ese salto sin muros de pago ni cuentas obligatorias:

| Característica | Cómo te ayuda |
|:---|:---|
| **3 rutas (A2 a C1)** | **Día a día y básico**, **Viajes y conversación** y **Trabajo remoto y tech** — cambia de ruta cuando quieras. |
| **3 niveles de apoyo** | **Paso a paso** (audio claro + opciones), **Con pistas** (hueco con 3 pistas y tolerancia ortográfica) y **Reto real** (dictado abierto). |
| **Ligaduras musicales + glosario** | Arcos SVG que muestran dónde se unen o reducen las palabras (*Se unen*, *Suena suave*, *T suave*) + definiciones al tocar modismos. |
| **Simulador de voz (Día 1 vs. día 7)** | 23 retos de voz (8 cotidianos A2–B1 + 15 de entrevistas STAR B1–C1) guardados **100% en tu dispositivo**, sin subir audio a servidores. |
| **3 retos rápidos de 1 minuto** | [Oído real](https://destraba.jesusandresmt98.workers.dev/?reto=oido), [Trampas ES→EN](https://destraba.jesusandresmt98.workers.dev/?reto=calcos) y [Entrevista tech](https://destraba.jesusandresmt98.workers.dev/?reto=tech), con tarjeta PNG compartible generada en el navegador. |
| **Offline y Local-First** | Instalable como app (PWA) en móvil o PC; descarga packs por separado viendo su peso en MB y úsala en modo avión. |

---

## En números

<div align="center">

| Métrica | Valor actual |
|:---|:---|
| **Frases curadas** | `280` tarjetas en `11` packs ([Open Pack Spec v1.1](docs/OPEN_PACK_SPEC.md)) |
| **Retos de voz (Hablar)** | `23` situaciones reales (cotidiano + entrevistas remotas) |
| **Audios pre-generados** | `583` MP3 (`Natural` + `Claro`) normalizados a `-16 LUFS` (`14.34 MB` totales) |
| **Pruebas automatizadas** | `41` pruebas con Vitest + `fake-indexeddb` + validación estricta en GitHub Actions |
| **Costo de infraestructura** | `$0 USD/mes` (100% estático en edge + almacenamiento local en IndexedDB) |

</div>

---

## Tech stack

<div align="center">

### Frontend & PWA
![React 19](https://img.shields.io/badge/React_19-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite 8](https://img.shields.io/badge/Vite_8-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS_v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![PWA Workbox](https://img.shields.io/badge/PWA_Workbox-5A0FC8?style=flat-square&logo=pwa&logoColor=white)

### Motor local & repetición espaciada
![IndexedDB](https://img.shields.io/badge/Dexie.js_IndexedDB-10B981?style=flat-square&logoColor=white)
![FSRS-5](https://img.shields.io/badge/ts--fsrs_FSRS--5-059669?style=flat-square&logoColor=white)
![Web Audio API](https://img.shields.io/badge/Web_Audio_API-F59E0B?style=flat-square&logoColor=white)
![Fontsource Offline](https://img.shields.io/badge/Fuentes_100%25_Offline-181717?style=flat-square&logoColor=white)

### Pipeline de audio, pruebas & despliegue
![Python 3.12](https://img.shields.io/badge/Python_3.12-3776AB?style=flat-square&logo=python&logoColor=white)
![Kokoro-82M](https://img.shields.io/badge/Kokoro--82M_ONNX-0284C7?style=flat-square&logoColor=white)
![FFmpeg](https://img.shields.io/badge/FFmpeg_EBU_R128-007808?style=flat-square&logo=ffmpeg&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white)

</div>

> Consulta [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) para los detalles de ingeniería (Workbox `CacheFirst` + `RangeRequestsPlugin` para `206 Partial Content` en iOS Safari, respaldo JSON endurecido, protección contra `clock skew` en FSRS-5 y pipeline de audio con verificación SHA-256).

---

## Desarrollo local

```bash
# 1. Instalar dependencias del frontend
cd frontend
npm install

# 2. Verificación de tipos y pruebas unitarias
npm run typecheck
npm test

# 3. Servidor de desarrollo
npm run dev

# 4. Build de producción
npm run build
```

### Validar o regenerar packs de audio (build-time)

```bash
scripts/.venv/Scripts/python.exe scripts/validate_packs.py --sync-public
scripts/.venv/Scripts/python.exe scripts/build_audio.py
scripts/.venv/Scripts/python.exe scripts/validate_packs.py --check-audio --check-sync
scripts/.venv/Scripts/python.exe scripts/build_audio.py --measure-loudness
```

---

## Despliegue gratis ($0/mes)

- **Cloudflare Workers Static Assets (despliegue actual):** configurado en [frontend/wrangler.jsonc](frontend/wrangler.jsonc) con `Root directory = /frontend`, `Build command = npm run build`, `Deploy command = npx wrangler deploy` y `NODE_VERSION = 24`. [frontend/public/_headers](frontend/public/_headers) define `Accept-Ranges: bytes` y cabeceras de seguridad.
- **Vercel / Cloudflare Pages:** también compatibles con `Root directory = frontend` y [frontend/vercel.json](frontend/vercel.json).

---

## ¿Sugerencias, errores o nuevas frases?

Destraba crece con la comunidad. Si encuentras un fallo, quieres proponer una función o sugerir una nueva frase/pack:

- [💡 Sugerir una mejora o nueva frase](https://github.com/AndresMondragon2004/Destraba/issues/new?template=sugerencia.yml)
- [🐛 Reportar un error](https://github.com/AndresMondragon2004/Destraba/issues/new?template=bug_report.yml)

---

## Licencias y atribuciones

- **Código fuente:** [MIT](LICENSE)
- **Contenido curado (`content/`):** [CC-BY-4.0](content/LICENSE)
- **Voces pre-generadas:** Kokoro-82M (`Apache-2.0`, ver [NOTICE](NOTICE))

---

<div align="center">

[![Portafolio](https://img.shields.io/badge/🌐_Portafolio-AndresDev-9333EA?style=for-the-badge&logoColor=white)](https://andresmondragon2004.github.io/andres)
[![GitHub](https://img.shields.io/badge/GitHub-AndresMondragon2004-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/AndresMondragon2004)
[![Instagram](https://img.shields.io/badge/Instagram-jesusandres__98-E4405F?style=for-the-badge&logo=instagram&logoColor=white)](https://www.instagram.com/jesusandres_98/)

<br/>

**Si Destraba te ayudó a entender inglés real, ¡dale una ⭐ estrella al repositorio!**

Hecho por **Jesús Andrés Mondragón Tenorio**

</div>
