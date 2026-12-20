<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Procedura per siti con contenuti 3D

Quando l'utente chiede un sito web con elementi 3D:

- Progetta ogni scena in base all'attività, al suo pubblico, allo stile del brand e allo scopo della pagina. Non riutilizzare una scena generica senza adattarla.
- Usa Spline come strumento preferito per ideare e realizzare scene 3D interattive, sfruttando l'integrazione presente nel progetto. Se l'editor o la scena Spline non sono accessibili, crea una soluzione 3D locale adatta al progetto e spiega chiaramente il limite incontrato; non inserire URL o scene segnaposto come se fossero definitive.
- Prima di considerare una scena pronta, avviala nel sito e visiona il risultato. Controlla composizione, leggibilità dei contenuti, caricamento, interazioni e resa su schermi larghi e stretti; correggi i problemi visibili prima di integrarla nella versione finale.
- Verifica che la scena sia coerente con la pagina e non ostacoli navigazione, accessibilità, velocità o le azioni principali del sito. Se una parte non può essere verificata nell'ambiente disponibile, dichiaralo all'utente.
- Dopo l'integrazione, mostra all'utente il risultato visivo o indica chiaramente come aprire l'anteprima. Distingui le scene completate e visionate da quelle che richiedono ancora un URL, un account o un intervento dell'utente.


## Procedura Analisi Mercato e Strategia
Quando cerchi attivita in una zona:
1. Esegui scraper.py sulla query richiesta e leggi il JSON in leads/.
2. Crea un report leads/strategia.md con confronto concorrenti, 3 opportunita concrete per aumentare il fatturato dell impresa (ordini diretti WhatsApp, pacchetti infrasettimanali, risoluzione criticita recensioni) e messaggio WhatsApp pronto.
3. Fermati a discutere le opportunita con l utente prima di modificare src/ o creare il sito.
