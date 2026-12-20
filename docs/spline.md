# Spline nel progetto WebSite

Spline è integrato nel progetto Next.js tramite i pacchetti ufficiali `@splinetool/react-spline` e `@splinetool/runtime`. Il componente riutilizzabile si trova in `src/components/spline-scene.tsx`.

## Aggiungere una scena

1. Crea la scena nell'editor su [Spline](https://app.spline.design/).
2. Premi **Export**, scegli **Code** e poi **Next.js**.
3. Copia l'URL della scena esportata (`https://prod.spline.design/.../scene.splinecode`).
4. Importa `SplineScene` nella pagina e passa l'URL:

```tsx
import SplineScene from "@/components/spline-scene";

export default function Page() {
  return (
    <section style={{ height: 560 }}>
      <SplineScene scene="https://prod.spline.design/ID_SCENA/scene.splinecode" />
    </section>
  );
}
```

La scena viene renderizzata nel browser e può contenere modelli, animazioni e interazioni create nell'editor Spline. Per mantenere le pagine veloci, usa scene ottimizzate e caricale solo nelle sezioni che ne hanno bisogno. Se l'URL è pubblico, chiunque può visualizzare la scena.
