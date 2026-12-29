---
name: immersive-3d-gsap
description: Build immersive 3D and scroll-driven web experiences in this Next.js project with React Three Fiber, drei, GSAP ScrollTrigger and Motion. Use when a page needs a 3D scene, a scroll-controlled camera, pinned scroll storytelling or rich UI transitions, and to decide when 3D is not worth it.
license: MIT
metadata:
  author: studio-debloque
  version: "1.0.0"
---

# Immersive 3D + GSAP Skill

Stack installato in questo progetto: `three`, `@react-three/fiber` v9 (React 19),
`@react-three/drei` v10, `gsap` + `@gsap/react` (ScrollTrigger è incluso nel
pacchetto `gsap`), `motion` (import da `motion/react`), shadcn/ui in
`src/components/ui`, `lucide-react`, `recharts`.

## Prima decisione: serve davvero il 3D?

| Caso | Scelta |
|---|---|
| Sito cliente locale (pizzeria, beauty, artigiano): deve convertire da mobile, veloce | Niente 3D pesante. Motion per le transizioni UI, al massimo un effetto leggero |
| Demo vetrina Studio Débloque, landing premium, portfolio | React Three Fiber + drei, camera con scroll GSAP |
| Scena già pronta in editor Spline, interazioni semplici | Spline (`src/components/spline-scene.tsx`), niente URL segnaposto spacciati per definitivi |
| Oggetto 3D custom, controllo totale su camera/materiali | R3F + modello GLB ottimizzato (Draco), caricato lazy |

Regola: il 3D è un amo visivo, non il prodotto. Se rallenta la pagina o
distrae dall'azione principale (ordina, prenota, chiama), si taglia.

## React Three Fiber in Next.js

- `Canvas` vive solo in componenti client (`"use client"`).
- Carica la scena con dynamic import e `ssr: false` quando la scena è pesante
  o usa API del browser, così non blocca il primo rendering:

```tsx
const Scene = dynamic(() => import("@/components/scene"), { ssr: false });
```

- Limita il pixel ratio: `dpr={[1, 1.75]}` (mai dpr pieno su mobile).
- `frameloop="demand"` per scene statiche o quasi; `"always"` solo con
  animazione continua reale.
- Nel render loop (`useFrame`) muta i ref, mai `setState` a ogni frame.
- drei per gli aiutanti pronti: `Environment`, `Float`, `ContactShadows`,
  `Html`, `useGLTF`, `AdaptiveDpr`, `PerformanceMonitor`. Importa solo ciò
  che usi: drei è grande e va tree-shaken.
- Nota: drei porta `stats-gl` con una sua copia annidata di `three` solo per
  il pannello statistiche. Non importare `Stats`/`StatsGl` in produzione.
- Dispose: geometrie, materiali e texture creati a mano vanno liberati allo
  smontaggio (`geometry.dispose()`, `material.dispose()`, `texture.dispose()`).
  Per i GLB caricati con `useGLTF`, valuta `useGLTF.clear(url)` a fine uso.

## Camera con scroll: GSAP ScrollTrigger

- Registra i plugin una volta sola, in un componente client:

```tsx
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP, ScrollTrigger);
```

- Usa sempre `useGSAP` con `scope` sul contenitore: pulisce timeline,
  pin e ScrollTrigger allo smontaggio e sopravvive a StrictMode.
- Pattern camera: una timeline `scrub` che interpola posizione/target della
  camera tra keyframe dichiarati; sezione pinnata (`pin: true`) solo se la
  storia lo richiede, con `anticipatePin: 1`.
- Dopo cambi di layout o route, `ScrollTrigger.refresh()`.
- Mai animare lo stesso elemento con GSAP e Motion insieme: GSAP possiede
  scroll-storytelling e timeline, Motion possiede UI (entrate, layout,
  hover/tap, modali). Un proprietario per elemento.

## Motion per la UI

- Import da `motion/react`, componenti client.
- `initial`/`animate`/`exit` con `AnimatePresence` per modali e liste;
  `whileInView` per reveal leggeri; `useScroll` + `useTransform` solo per
  effetti semplici, il pin/scrub lungo resta GSAP.
- Transizioni brevi (150–350ms) per la UI operativa; le coreografie lunghe
  stanno nelle landing vetrina, non nelle dashboard.

## Performance e accessibilità (gate obbligatori)

- Fallback statico: immagine o gradiente mentre il 3D carica, e se WebGL
  non è disponibile la pagina resta completa e usabile.
- `prefers-reduced-motion`: niente camera automatica, niente scrub
  aggressivo; mostra la versione statica.
- Mobile prima: scena leggera, texture compresse, niente post-processing
  pesante di default; verifica su viewport stretto (390px) e largo.
- Il contenuto testuale e le CTA restano fuori dal canvas, leggibili e
  raggiungibili da tastiera/screen reader.
- Budget: se la scena aggiunge più di ~500KB compressi alla route o blocca
  il thread principale, riduci o rimanda il caricamento a interazione.

## Verifica prima di dire "pronto"

1. `npm run lint && npm run typecheck && npm run test && npm run build`
   (o `npm run verify`) verdi.
2. Scena visionata davvero nel browser, desktop e mobile: composizione,
   leggibilità, caricamento, interazioni.
3. Nessun warning di peer dependency o copie duplicate di `react`/`three`
   nel bundle della route (`npm ls react three @react-three/fiber`).
4. Dichiarare esplicitamente cosa non è stato verificato (device reale,
   Safari/iOS, rete lenta) invece di dare tutto per scontato.
