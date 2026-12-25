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

## Procedura Analisi Operativa, Micro-Tool AI e Siti Web

Procedura unica, allineata a `.cursor/rules/business-strategist.mdc`: un solo percorso di report, `leads/strategia.md`.

Quando l utente chiede di cercare attivita in una zona o analizzare un azienda (es. autofficine, idraulici, centri estetici, pizzerie a Legnano):

1. **Raccolta Dati:** Se non esiste gia un file nella cartella leads/, esegui scraper.py sulla query richiesta.
2. **Diagnosi Operativa (Default - Metodo Micro-Tool AI):** Analizza il settore dell attivita e i punti critici (gestione tecnici/squadre, appuntamenti, no-show, telefonate ripetitive, preventivi su carta/Excel). Crea il report leads/strategia.md proponendo:
   - **Il Problema Operativo Nascosto:** Dove il titolare sta perdendo ore di lavoro o clienti ogni settimana.
   - **3 Micro-Tool AI su Misura da Costruire:** Software interni semplici (es. dashboard tracciamento lavori in tempo reale, gestione appuntamenti e promemoria automatici, calcolatore preventivi rapido) vendibili a canone mensile (200-400 euro/mese).
   - **Approccio di Vendita Diretto:** Come presentarlo di persona al titolare facendogli vedere subito il risparmio di tempo e denaro.
3. **Stop per Confronto:** Presenta le proposte all utente in chat e fermati a ragionare insieme su quale tool costruire. **Non modificare src/ finche l utente non sceglie cosa realizzare.**
4. **Costruzione (Dopo il tuo OK):**
   - Se l utente sceglie un **Micro-Tool**, costruisci la web-app/dashboard funzionante in Next.js dentro src/ pronta da mostrare dal vivo su Mac o iPad.
   - Se l utente chiede esplicitamente un **Sito Web**, costruisci il sito commerciale su misura (includendo scene 3D Spline se adatte).


## Ponte Agency Agents (.cursor/rules/)
Prima di ogni attivita (analisi, proposta commerciale, prototipo Micro-Tool AI o sito web), leggi sempre tutti i file presenti nella cartella .cursor/rules/ e lavora coordinando la squadra tramite @agents-orchestrator.mdc, unico punto di ingresso.

## Sistema qualità a 7 livelli e gate di rilascio

Fonte unica: `docs/qualita-e-rilascio.md`. Ruoli: Administrator/Orchestrator (`agents-orchestrator.mdc`), Software Architect (`engineering-software-architect.mdc`), Senior Developer (`engineering-senior-developer.mdc`), Test Engineer (`testing-test-automation-engineer.mdc`), Reality Checker (`testing-reality-checker.mdc`), Security Auditor (`security-auditor.mdc`), Release Manager (`release-manager.mdc`).

- Chi scrive il codice non firma la verifica che lo approva. Nessun agente certifica il proprio lavoro.
- Reality Checker e Security Auditor non modificano il codice: aprono rilievi.
- Ogni verifica usa `PASS`, `FAIL`, `NOT TESTED` con evidenza. Default: NEEDS WORK / NO-GO.
- Deploy di produzione solo con approvazione esplicita dell'utente e dopo Preview verificata.
- Registro rilasci in `docs/rilasci.md`.
- Fase 1 (documenti e regole) prima della Fase 2 (codice, test, CI).

## Brand & Contenuti (Studio Debloque)
Per script Reel e strategia IG/TikTok attiva la skill `studio-debloque-content` (`.agents/skills/studio-debloque-content/SKILL.md`). Non parlare di AI generica o ChatGPT. Nessun brand di altri locali in testi, commenti e dati demo.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
