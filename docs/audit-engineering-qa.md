# Audit Engineering & QA — Studio Débloque

Data: 24 dicembre 2026
Ruolo: Administrator / Tech Lead (coordinamento @agents-orchestrator.mdc)
Stato: fotografia storica dell'audit e specifica iniziale. Da questo documento è stata eseguita la Fase 1 documentale e di governance, attualmente in attesa di verifica e approvazione finale dell'utente prima della Fase 2. Gli standard aggiornati sono in `docs/qualita-e-rilascio.md`.

---

## PARTE 1 — Audit degli agenti esistenti

### 1.1 Inventario

| Livello | File | Natura | Attivo |
|---|---|---|---|
| Istruzioni progetto | `AGENTS.md` | 3D Spline, analisi operativa/Micro-Tool AI, ponte rules, brand Studio Debloque | sempre |
| Orchestratore | `.cursor/rules/agents-orchestrator.mdc` | guida di progetto + workflow | sempre (`alwaysApply: true`) |
| Engineering | `engineering-senior-developer.mdc` | implementazione Next.js | su `src/**` |
| Engineering | `engineering-rapid-prototyper.mdc` | MVP veloce (stack Next 14, Prisma, Supabase, Clerk) | opzionale |
| Test | `testing-test-automation-engineer.mdc` | Playwright/Cypress, CI, flake | opzionale |
| Test | `testing-reality-checker.mdc` | certificazione finale con screenshot | opzionale |
| Business | `business-strategist.mdc` (senza frontmatter) | coordinamento analisi zona/azienda | opzionale |
| Business | `operations-manager.mdc`, `sales-discovery-coach.mdc`, `specialized-pricing-analyst.mdc`, `academic-statistician.mdc` | consulenza operativa, vendita, prezzi, metodo statistico | opzionale |
| Design | `design-ui-designer.mdc`, `design-ux-architect.mdc`, `design-whimsy-injector.mdc` | UI, UX/CSS, personalità | opzionale |
| 3D | `gis-3d-scene-developer.mdc` | scene 3D GIS (Cesium, ArcGIS) | opzionale |
| Skill `.agents/skills/` | `banner-design`, `brand`, `design`, `design-system`, `slides`, `ui-styling`, `ui-ux-pro-max`, `studio-debloque-content`, `img2threejs` (vuota) | librerie operative con `references/`, `scripts/`, `templates/` | su richiesta |

I file in `.cursor/rules/` sono prompt, non agenti in esecuzione. Lo dichiara già `agents-orchestrator.mdc`.

### 1.2 Sovrapposizioni

1. **Procedura analisi zona/azienda ripetuta 3 volte con regole diverse.**
   - `AGENTS.md`: micro-tool AI di default, report in `leads/strategia.md`.
   - `agents-orchestrator.mdc`: analisi con `business-strategist.mdc`, report in `analisi-opportunita.md`, nessun sito prima dell'OK.
   - `business-strategist.mdc`: 3 idee di micro-tool, discussione con l'utente.
   - Tre nomi di file e tre strutture diverse per lo stesso lavoro.
2. **Implementazione duplicata:** `engineering-rapid-prototyper.mdc` e `engineering-senior-developer.mdc` danno entrambi regole di scrittura codice, senza confine di ruolo.
3. **Qualità duplicata:** `testing-test-automation-engineer.mdc` scrive test, `testing-reality-checker.mdc` certifica. Nessuna regola dice chi scrive e chi verifica, né vieta che siano la stessa persona.
4. **Design ripetuto su 3 rule + 5 skill:** `design-ui-designer`, `design-ux-architect`, `ui-styling`, `ui-ux-pro-max`, `design`, `design-system`, `brand` si sovrappongono su token, accessibilità, responsive.
5. **3D su 2 fonti:** `AGENTS.md` impone Spline; `gis-3d-scene-developer.mdc` descrive Cesium/ArcGIS; `docs/spline.md` descrive Spline. La rule GIS non è richiamata da nessun flusso.
6. **Skill vuote o scollegate:** `img2threejs/` è vuota; `studio-debloque-content` non è richiamata da nessuna rule; `ui-styling` propone shadcn/ui, non installato; `design-system` presuppone token non presenti nel progetto.

### 1.3 Conflitti

1. **Stack in conflitto con il progetto.** `engineering-rapid-prototyper.mdc` propone Next.js 14, Prisma, Supabase, Clerk, `shadcn-ui`. Il progetto è Next.js 16.4.2, React 19, Upstash Redis, Tailwind 4, e `engineering-senior-developer.mdc` vieta pacchetti non correlati. La rule attiva non è coerente con il repository.
2. **Reality Checker non eseguibile.** `testing-reality-checker.mdc` impone `./qa-playwright-capture.sh`, `public/qa-screenshots/test-results.json`, `public/qa-screenshots/responsive-desktop.png`, e cita "Laravel or Simple stack" e `*.blade.php`, `luxury|premium|glass`. Lo script e la cartella non esistono nel repository. La regola non è applicabile così com'è.
3. **Test Engineer non collegato al progetto.** Descrive Playwright/Cypress, CI sharded, fixture auth; nel repository non esistono Playwright, Vitest, CI, né script `test` in `package.json`.
4. **Deploy.** `agents-orchestrator.mdc` dice "Ask before production deployment" e "Production deployment requires the user's explicit approval". La richiesta dell'utente è coerente (deploy solo su richiesta), ma manca una procedura scritta di preview, gate e rollback.
5. **Percorso file analisi.** `AGENTS.md` e `business-strategist.mdc` producono file diversi nella stessa cartella `leads/`.

### 1.4 Responsabilità mancanti

- **Software Architect:** nessuna regola definisce macchina a stati, contratti API, schema dati, confini dei moduli, decisioni architetturali. La macchina a stati esiste solo come `STATUS_META` nel codice.
- **Security Auditor:** nessuna regola controlla segreti, autenticazione, abuso degli endpoint, validazione input, rate limit, dipendenze vulnerabili, dati personali.
- **Release Manager:** nessuna regola gestisce preview, promozione, checklist, rollback, registro rilasci.
- **Test Engineer unit/integration:** esiste solo l'E2E Playwright. Vitest non è previsto. La logica di `src/lib/orders.ts` (date, fuso `Europe/Rome`, totali, transizioni, contatori) non ha test automatici.
- **Unico punto di ingresso:** l'orchestratore non assegna ruoli, non decide handoff, non blocca il rilascio.

### 1.5 Controlli indipendenti e gate di rilascio: stato attuale

- **Test automatici:** nessuno. `package.json` ha solo `dev`, `build`, `start`, `lint`.
- **CI:** nessuna. Nessun `.github/workflows`.
- **Evidenze:** nessuna cartella di evidenze. L'audit precedente è stato fatto dallo stesso agente che ha scritto il codice: verifica non indipendente.
- **Gate di rilascio:** non esiste. L'unico controllo è una frase di cortesia ("Ask before production deployment") nell'orchestratore. Nessuno stato PASS/FAIL/NOT TESTED, nessuna soglia, nessun verbale.
- **Rischi concreti osservati nel codice attuale:**
  - `PATCH /api/orders` accetta qualsiasi stato di `STATUS_META` da qualsiasi stato: salti di stato e ritorni indietro non sono bloccati.
  - `DELETE /api/orders` resetta la lavagna senza autenticazione: chiunque conosca l'URL può cancellare gli ordini.
  - `POST /api/orders` non ha rate limit.
  - `docs/architettura-produzione.md` descrive il modello multi-tenant, ma le regole non parlano di sicurezza né di gate di accesso al prodotto.

---

## PARTE 2 — Nuovo sistema di qualità a 7 livelli

### 2.1 Ruoli e responsabilità

| Livello | Ruolo | Fa | Non fa |
|---|---|---|---|
| 1 | **Administrator / Orchestrator** | Unico punto di ingresso. Classifica la richiesta, assegna il lavoro, decide gli handoff, apre e chiude il gate con il verbale. Non scrive codice di prodotto. | Non certifica, non esegue deploy. |
| 2 | **Software Architect** | Scrive e mantiene specifica funzionale breve, macchina a stati, contratti API, schema dati, confini dei moduli. Approva le modifiche ai contratti. | Non scrive l'implementazione. |
| 3 | **Senior Developer** | Implementa secondo la specifica. Esegue `lint`, `tsc`, `test`, `build`. Corregge i difetti trovati dai verificatori. | Non approva il proprio lavoro, non esegue deploy di produzione, non scrive test che giustificano se stesso. |
| 4 | **Test Engineer** | Scrive e mantiene test Vitest (unit/integration) e Playwright (E2E). Definisce dati di test isolati e orologio deterministico. Pubblica l'esito dei comandi. | Non modifica il codice di prodotto per far passare un test. Non certifica la propria suite come verità finale. |
| 5 | **Reality Checker** | Verifica indipendente su Preview/Staging. Parte da NEEDS WORK. Prova i percorsi utente con evidenze (screenshot, log, JSON). Emette PASS / FAIL / NOT TESTED per ogni voce della checklist. | Non scrive né corregge codice. Non approva se manca evidenza. Non usa la produzione per i test. |
| 6 | **Security Auditor** | Controlla segreti, `.env*`, autenticazione e abuso degli endpoint, validazione input, rate limit, dipendenze, dati personali, header. | Non corregge il codice: apre rilievi con severità. |
| 7 | **Release Manager** | Prepara il pacchetto di rilascio: commit, checklist compilata, evidenze, nota di rilascio, piano di rollback. Esegue deploy di produzione solo dopo approvazione esplicita dell'utente. Esegue lo smoke test post-rilascio. | Non promuove con FAIL aperti o voci critiche NOT TESTED. |

### 2.2 Regole di indipendenza

- Chi scrive il codice non firma la verifica che lo approva.
- Reality Checker e Security Auditor non modificano il codice. Aprono rilievi.
- Il Test Engineer è l'unico che scrive test. Non può indebolire un test per farlo passare; un test che fallisce è un difetto.
- Ogni verdetto deve citare evidenza: comando, esito, file, schermata.
- Il verdetto di default è **NEEDS WORK** (o NO-GO). Serve prova completa per PASS.

### 2.3 Macchina a stati ufficiale degli ordini

Nomi ufficiali (italiano) ↔ chiavi tecniche (`OrderStatus`):

| Stato ufficiale | Chiave | Significato | Esiste oggi |
|---|---|---|---|
| PRENOTATO | `scheduled` | Ordine non ancora inserito nella lavorazione odierna. Può avere una data futura oppure una data passata non ancora gestita. Fuori dalla lavagna di oggi. | sì |
| DA PREPARARE | `confirmed` | Ordine di oggi accettato dal banco, non ancora in forno. | sì |
| IN COTTURA | `preparing` | Pizza nel forno a legna. | sì (label "Nel forno a legna") |
| PRONTO | `ready` | Pizza sfornata, pronta per il rider. | **no, da aggiungere** |
| IN CONSEGNA | `delivering` | Rider partito, `etaAt` = partenza + 12 min. | sì |
| CONSEGNATO | `delivered` | Consegnata, stato finale. | sì |
| CANCELLATO | `cancelled` | Cancellazione tracciata. Stato finale. | **no, da aggiungere** |

#### 2.3.1 Transizioni ammesse

Tutte le transizioni non elencate in questa tabella sono vietate e devono essere rifiutate dall'API con **HTTP 409** (`Conflict`) e un messaggio che indica stato attuale e azione richiesta.

| # | Da | Azione utente | A | Note |
|---|---|---|---|---|
| T1 | PRENOTATO (`scheduled`) | Sposta data futura | PRENOTATO (`scheduled`) | Accetta esclusivamente una data **strettamente futura** (`> oggi`). Cambia solo `scheduledDate`; aggiorna `updatedAt`. Data uguale a oggi o passata → 400 (per oggi si usa T2). |
| T2 | PRENOTATO (`scheduled`) | Sposta a oggi | DA PREPARARE (`confirmed`) | **Unica operazione che assegna un ordine alla giornata corrente.** Imposta `scheduledDate = localDateKey(now)`. L'ordine entra in lavagna di oggi. **Non avvia la cottura.** |
| T3 | DA PREPARARE (`confirmed`) | Inforna | IN COTTURA (`preparing`) | Avvio manuale della cottura. Unica porta d'ingresso a IN COTTURA. |
| T4 | IN COTTURA (`preparing`) | Sforna | PRONTO (`ready`) | Fine cottura. |
| T5 | PRONTO (`ready`) | Rider partito | IN CONSEGNA (`delivering`) | Imposta `etaAt = now + 12 min`. |
| T6 | IN CONSEGNA (`delivering`) | Consegnato | CONSEGNATO (`delivered`) | **Non sovrascrivere `etaAt`**: conserva la stima originale di consegna. Registra `deliveredAt = now`. Stato finale. |
| C1 | PRENOTATO (`scheduled`) | Cancella | CANCELLATO (`cancelled`) | Cancellazione tracciata (vedi 2.3.4). |
| C2 | DA PREPARARE (`confirmed`) | Cancella | CANCELLATO (`cancelled`) | Cancellazione tracciata. |
| C3 | IN COTTURA (`preparing`) | Cancella | CANCELLATO (`cancelled`) | Cancellazione tracciata. |
| C4 | PRONTO (`ready`) | Cancella | CANCELLATO (`cancelled`) | Cancellazione tracciata. |
| C5 | IN CONSEGNA (`delivering`) | Cancella (eccezione autorizzata) | CANCELLATO (`cancelled`) | **Solo come eccezione autorizzata.** Motivo obbligatorio e tracciato. |

Due regole di business da tenere ferme:

1. **Spostare un ordine a oggi NON avvia la cottura.** T1 e T2 portano solo l'ordine in lavagna. Solo l'azione manuale `Inforna` (T3) porta l'ordine in IN COTTURA.
2. **Un ordine PRENOTATO non può andare direttamente in IN COTTURA.** Deve passare prima da "Sposta a oggi" (T2) e poi da "Inforna" (T3). La vecchia proposta "Passa a Oggi / Inforna → IN COTTURA" è superata.
3. **Ordine `scheduled` con data passata.** In UI è contrassegnato come `SCADUTO`. Resta `PRENOTATO`: nessuna transizione automatica. Esce da `today` e conta in `scheduled`.

#### 2.3.2 Transizioni vietate (esempi, tutte → 409)

- Saltare stati: DA PREPARARE → PRONTO, DA PREPARARE → IN CONSEGNA, IN COTTURA → IN CONSEGNA, PRENOTATO → IN COTTURA, PRENOTATO → IN CONSEGNA, PRENOTATO → CONSEGNATO.
- Tornare indietro: IN COTTURA → DA PREPARARE, PRONTO → IN COTTURA, IN CONSEGNA → PRONTO, CONSEGNATO → qualsiasi stato.
- Uscire da uno stato finale: CANCELLATO → qualsiasi stato, CONSEGNATO → qualsiasi stato (compresa la cancellazione).
- Cancellare da CONSEGNATO: vietato (409).
- Cancellare da IN CONSEGNA senza motivo: vietato (400 se manca il motivo; 401/403 se manca l'autorizzazione; 409 se transizione non ammessa). Contratto API: 200/201, 400 per input non valido, 401/403 per autenticazione/autorizzazione, 404 per risorsa non trovata, 409 per transizione non ammessa. L'eventuale introduzione futura del codice HTTP 422 richiederà una decisione architetturale documentata e approvata. Fino a tale decisione, non è previsto nel contratto API.
- `PATCH` con stato arbitrario non prodotto da una transizione ammessa: 409.
- Spostare la data nel passato o a oggi con `reschedule`: 400 (errore di input, non di stato; per oggi si usa `moveToToday`).

#### 2.3.3 Implementazione richiesta

Oggi `PATCH /api/orders` accetta ogni stato di `STATUS_META` da ogni stato. Va sostituito con una funzione pura in `src/lib/orders.ts`:

```ts
// Tabella unica, usata sia dall'API sia dal client.
type OrderAction =
  | "reschedule"        // T1: cambia scheduledDate a una data futura
  | "moveToToday"       // T2: scheduled -> confirmed (oggi)
  | "bake"              // T3: confirmed -> preparing
  | "ready"             // T4: preparing -> ready
  | "dispatch"          // T5: ready -> delivering
  | "deliver"           // T6: delivering -> delivered
  | "cancel";           // C1..C5: -> cancelled (tracciata)

type TransitionResult =
  | { ok: true; status: OrderStatus }
  | { ok: false; code: 400 | 409; reason: string };

nextStatusFor(current: OrderStatus, action: OrderAction, ctx): TransitionResult
```

- L'API valida la coppia (stato attuale, azione) con `nextStatusFor`. Se `ok: false` e `code: 409` → HTTP 409; se `code: 400` → HTTP 400.
- Il client usa la stessa tabella per mostrare solo i pulsanti validi nello stato corrente.
- Nessuna transizione implicita: un solo `PATCH` esegue una sola azione.

#### 2.3.4 Cancellazione tracciata

Ogni cancellazione registra sempre i campi seguenti sull'ordine:

| Campo | Tipo | Regola |
|---|---|---|
| `cancelledAt` | `number` (epoch ms) | Istante della cancellazione, da `now`. Sempre presente sugli ordini cancellati. |
| `cancelledFrom` | `OrderStatus` | Stato dell'ordine prima della cancellazione (uno di `scheduled`, `confirmed`, `preparing`, `ready`, `delivering`). Sempre presente. |
| `cancelReason` | `string` | Motivo della cancellazione. **Obbligatorio e non vuoto** per la cancellazione da IN CONSEGNA (C5). Facoltativo per C1–C4: se assente si registra `""` (campo comunque presente). Massimo **240 caratteri** contati dopo `trim()`; oltre il limite o valore presente e non stringa → **400** (R5). |
| `cancelledBy` | `string` | Identificativo dell'operatore autorizzato, ricavato dall'identità autenticata e verificata dal server. **Obbligatorio per C5.** Per C1–C4 si registra l'operatore autenticato quando l'operazione passa da un canale autenticato. |

Regole:

- Cancellazione consentita da PRENOTATO, DA PREPARARE, IN COTTURA, PRONTO.
- Da IN CONSEGNA (C5) consentita **esclusivamente come eccezione autorizzata**. Per C5 sono obbligatori tutti questi requisiti:
  - **Autorizzazione effettivamente verificata lato server.** Il server controlla l'identità e il permesso dell'operatore. Non si fida di flag, ruoli o dichiarazioni provenienti dal client. Un client non può attribuirsi autonomamente l'autorizzazione.
  - **Motivazione obbligatoria e non vuota** (`cancelReason`).
  - **`cancelledAt`** registrato con l'istante della cancellazione.
  - **`cancelledFrom = "delivering"`** registrato.
  - **`cancelledBy`** registrato con l'identificativo dell'operatore autorizzato, ricavato dall'identità autenticata e verificata dal server. Il client non può dichiarare un'identità operatore arbitraria.
- **Limite server-side della motivazione (R5).** Il controllo è nella route `PATCH /api/orders`, su tutte le cancellazioni C1–C5, dopo token e revoca e prima di `nextStatusFor`: massimo 240 caratteri contati dopo `trim()` in grafemi Unicode (una emoji vale 1 carattere); oltre il limite → **400** senza troncamento; valore presente e non stringa (numero, oggetto, `null`) → **400**. Senza `Intl.Segmenter` il conteggio usa i code point, quindi può essere più restrittivo per alcuni grafemi composti. C1–C4 senza motivo restano 200 con `""`; C5 senza motivo resta 400. Un rifiuto non scrive ordine né audit e non revoca il token. Effetto collaterale accettato: su un ordine già CONSEGNATO o cancellato la motivazione non valida dà 400 prima del 409 di stato.
- **Requisito architetturale FASE 2 — autenticazione operatore per C5.** L'autenticazione dell'operatore autorizzato per C5 dovrà basarsi sull'identità dell'operatore verificata lato server, con autorizzazioni, tracciamento, gestione della scadenza e revoca. I token statici vanno evitati. In questa fase si documenta solo il requisito: nessun sistema di autenticazione viene scelto o implementato ora.
- L'ordine cancellato non produce commissioni e non conta in `revenueToday`.
- Da CONSEGNATO **vietata** (409).
- **Mai eliminazione fisica**: l'ordine cancellato resta in archivio (storico) con tutti i suoi dati. Non esce dal database. Esce dalla lavagna di oggi e dalla coda prenotati, e conta solo nel contatore `cancelled`.
- Un ordine cancellato non può essere riattivato (409).
- Il reset demo (`DELETE /api/orders`) è un'operazione amministrativa separata: sostituisce l'intero set di dati demo, non è una cancellazione di un singolo ordine e non deve essere usato per "cancellare" ordini reali.

### 2.4 Definizioni esatte dei contatori (`orderMetrics`)

Funzione pura in `src/lib/orders.ts`:
`orderMetrics(orders, now) => { total, today, scheduled, preparing, ready, delivering, delivered, cancelled, revenueToday, commissionSaved, confirmedToday, readyToday, deliveringToday, deliveredToday }`.

Tutte le 14 proprietà della firma: `total`, `today`, `scheduled`, `preparing`, `ready`, `delivering`, `delivered`, `cancelled`, `revenueToday`, `commissionSaved`, `confirmedToday`, `readyToday`, `deliveringToday`, `deliveredToday`.

Giorno operativo di un ordine: `orderDayKey(order)` = `scheduledDate` se valida, altrimenti `localDateKey(createdAt)`. Giorno corrente: `localDateKey(now)` in `Europe/Rome` (`localDateKey` usa `BUSINESS_TIME_ZONE`).

Termini usati nelle definizioni:

- **Ordine di oggi:** `orderDayKey(order) === oggi`.
- **Ordine non cancellato:** `status !== "cancelled"`.
- **Ordine diretto:** ordine non proveniente da una piattaforma di consegna esterna (es. Just Eat). Nel modello attuale non esiste alcun campo canale: tutti gli ordini sono diretti. Se in futuro si aggiunge un canale, va aggiunto `source` (vedi ambiguità in 4).
- **Subtotale prodotti:** somma dei prezzi di pizze e prodotti in `items` dell'ordine. **Esclude** la spesa di consegna (`deliveryFee`).

#### 2.4.1 Definizioni dei contatori

| Contatore | Definizione | Inclusione | Esclusione |
|---|---|---|---|
| `total` | Conteggio di tutti gli ordini non cancellati. | Tutti gli stati tranne `cancelled`, qualsiasi giorno. | Ordini `cancelled`. |
| `today` | Conteggio degli ordini assegnati a oggi. | `orderDayKey === oggi` e `status` diverso da `scheduled` e da `cancelled` (cioè `confirmed`, `preparing`, `ready`, `delivering`, `delivered`). | `scheduled` di oggi (non esiste: un prenotato di oggi va spostato), `cancelled`, ordini di altri giorni. |
| `scheduled` | Conteggio degli ordini in stato `scheduled` (PRENOTATO). | `status === "scheduled"`, qualsiasi data. | Ordini già spostati a oggi o lavorati. |
| `preparing` | Conteggio degli ordini di oggi in stato `preparing` (IN COTTURA). | `orderDayKey === oggi` e `status === "preparing"`. | Ordini `preparing` di altri giorni (non devono esistere; se esistono restano fuori). |
| `ready` | Conteggio degli ordini in stato `ready` (PRONTO). | `status === "ready"`. | Altri stati. |
| `delivering` | Conteggio degli ordini in stato `delivering` (IN CONSEGNA). | `status === "delivering"`. | Altri stati. |
| `delivered` | Conteggio degli ordini in stato `delivered` (CONSEGNATO). | `status === "delivered"`, qualsiasi giorno. | Altri stati. |
| `cancelled` | Conteggio degli ordini in stato `cancelled` (CANCELLATO). | `status === "cancelled"`, qualsiasi giorno. | Altri stati. |
| `revenueToday` | Somma del campo `total` degli ordini di oggi non cancellati. | `orderDayKey === oggi` e `status !== "cancelled"`; campo `total` (prodotti + consegna, come calcolato dall'ordine). | Ordini `cancelled`; ordini di altri giorni; ordini `scheduled` (per definizione hanno un altro giorno). |
| `commissionSaved` | Commissioni stimate risparmiate sugli ordini diretti di oggi: **25% del subtotale prodotti, in centesimi interi**. | `orderDayKey === oggi`, `status !== "cancelled"`, ordine diretto. | Spesa di consegna (`deliveryFee`); ordini `cancelled`; ordini di altri giorni; ordini non diretti. |
| `confirmedToday` | Ordini di oggi in stato `confirmed` (DA PREPARARE). | `orderDayKey === oggi` e `status === "confirmed"`. | Altri stati e altri giorni. |
| `readyToday` | Ordini di oggi in stato `ready` (PRONTO). | `orderDayKey === oggi` e `status === "ready"`. | Altri stati e altri giorni. |
| `deliveringToday` | Ordini di oggi in stato `delivering` (IN CONSEGNA). | `orderDayKey === oggi` e `status === "delivering"`. | Altri stati e altri giorni. |
| `deliveredToday` | Ordini di oggi in stato `delivered` (CONSEGNATO). | `orderDayKey === oggi` e `status === "delivered"`. | Altri stati e altri giorni. |

#### Calcolo di `commissionSaved` in centesimi interi

- Il subtotale prodotti di **ciascun ordine** è calcolato in **centesimi interi** (`subtotalCents`).
- Il calcolo considera: **quantità**, **prezzi effettivi delle singole righe** ed **eventuali sconti**.
- Le **spese di consegna sono sempre escluse**.
- Si sommano i subtotali di **tutti gli ordini diretti di oggi non cancellati**: `totalProductSubtotalCents`.
- La commissione è il **25% del totale ottenuto**, arrotondato **una sola volta** al centesimo più vicino.
- Formula unica: `commissionSavedCents = Math.floor((totalProductSubtotalCents * 25 + 50) / 100)`. Per importi non negativi e valori interi, realizza l'arrotondamento al centesimo più vicino senza alcuna operazione decimale o floating-point.
- Il risultato `commissionSaved` è espresso **direttamente in centesimi interi**.
- **Nessun calcolo intermedio in floating-point**: niente euro con virgola nei passaggi intermedi. Solo interi in centesimi. La formula `Math.floor((totalProductSubtotalCents * 25 + 50) / 100)` usa solo interi: nessuna moltiplicazione per decimali come `0.25`.

#### 2.4.2 Regole anti-doppio conteggio

- **Partizione di `total`.** Ogni ordine non cancellato appartiene a **una e una sola** delle tre categorie seguenti:
  1. `scheduled`: `status === "scheduled"` (qualsiasi data, anche passata = `SCADUTO`).
  2. `today`: `status !== "scheduled"` e `orderDayKey === oggi`.
  3. `nonScheduledNonToday`: `status !== "scheduled"` e `orderDayKey !== oggi`. Sono gli ordini non cancellati non prenotati che non appartengono alla giornata corrente: ordini di giorni passati (inclusi i `delivered` di giorni passati) e, se esistono, ordini non prenotati di altre date.
  Le tre condizioni sono mutualmente esclusive: un ordine non cancellato ricade in esattamente una di esse. Perciò `total === today + scheduled + nonScheduledNonToday`.
- Ogni ordine cancellato conta **solo** in `cancelled`: non entra in `today`, `total`, `revenueToday`, `commissionSaved`.
- `preparing`, `ready`, `delivering`, `delivered` sono conteggi **per stato**, non si sommano tra loro per ottenere `today` senza il vincolo di giorno. Per le colonne della lavagna di oggi servono le varianti di oggi: `readyToday`, `deliveringToday`, `deliveredToday`, `confirmedToday`.
- `revenueToday` e `commissionSaved` usano insiemi diversi: `revenueToday` include la consegna, `commissionSaved` la esclude. Non vanno derivati uno dall'altro.

#### 2.4.3 Invarianti da testare

- `today === confirmedToday + preparing + readyToday + deliveringToday + deliveredToday`
- `preparing + readyToday + deliveringToday + deliveredToday <= today`
- `ready >= readyToday`, `delivering >= deliveringToday`, `delivered >= deliveredToday`
- `total === today + scheduled + nonScheduledNonToday` (partizione esatta e mutualmente esclusiva; vedi 2.4.2)
- `cancelled` non entra in `total` né in `today`.
- A mezzanotte (Europe/Rome) un ordine non avanza né retrocede di giorno: `orderDayKey` resta stabile.
- Un prenotato con data passata resta `scheduled` e va segnalato `SCADUTO` in UI; non entra in `today` e conta in `scheduled`.
- Le colonne della lavagna di oggi usano gli stessi conti di `orderMetrics` (una sola fonte).

### 2.5 Sicurezza e governance (priorità alte)

Rilievi già osservati nell'audit (1.5) e priorità di intervento in FASE 2:

| # | Priorità | Endpoint / ambito | Rilievo | Intervento richiesto |
|---|---|---|---|---|
| S1 | Alta | `PATCH /api/orders` | Accetta qualsiasi stato di `STATUS_META` da qualsiasi stato; salti e ritorni indietro non bloccati. | Validare ogni transizione con `nextStatusFor`. **HTTP 409** per transizioni non ammesse. 400 per input non valido (data passata, motivo mancante dove obbligatorio). |
| S1b | Alta | Cancellazione C5 (`PATCH /api/orders` su stato `delivering`) | Cancellazione da parte di un operatore non autorizzato o attribuzione arbitraria dell'identità (`cancelledBy`). | Requisito architetturale FASE 2 (nessuna tecnologia scelta o implementata ora): autenticazione dell'operatore verificata lato server, controllo delle autorizzazioni, registrazione di `cancelledBy` dall'identità autenticata, gestione di scadenza e revoca delle credenziali; nessuna fiducia in flag, ruoli o identità trasmessi dal client. |
| S2 | Alta | `DELETE /api/orders` | Reset della lavagna senza autenticazione: chiunque conosca l'URL può azzerare gli ordini. | Proteggere il reset con **autenticazione/autorizzazione** (token o secret amministrativo lato server, header dedicato; confronto a tempo costante; nessun secret nel client). Senza credenziale valida → 401/403. Il pulsante demo può usare un endpoint demo separato con limite di frequenza e solo su ambiente di prova, oppure richiedere la credenziale. |
| S3 | Alta | `POST /api/orders` | Nessun rate limit; nessuna protezione contro ordini duplicati (doppio clic, retry di rete). | **Rate limiting** per IP/sessione (Upstash Redis, finestra e limite documentati). **Protezione duplicati**: chiave di idempotenza (`Idempotency-Key` o `clientOrderId`) con scadenza breve (es. 10 min); stesso payload entro la finestra → restituisce l'ordine esistente, non ne crea un altro. |
| S4 | Media | Segreti e configurazione | `.env.local` non tracciato (verificato), ma manca una regola scritta. | Regola: `.env*` mai in commit; nessuna chiave `KV_*` nel client; rotazione documentata. |
| S5 | Media | Input e dati | Validazione input da irrobustire (importi, testi, limiti lunghezza). | Validazione schema lato API; limiti di lunghezza; escape dei testi resi in UI. |
| S6 | Media | Dipendenze | Nessun controllo automatico. | `npm audit` in CI (informativo, bloccante solo per gravità alta). |
| S7 | Bassa | Dati personali | Il prodotto raccoglie nome, telefono, indirizzo. | Nota privacy e minimizzazione; nessun dato in log. |

Garanzie di governance valide per tutto il sistema:

- **CI GitHub fin dalla prima fase di implementazione tecnica** (FASE 2): workflow obbligatorio su push e pull request con `lint`, `tsc`, test unitari/API, build. Nessun merge su `main` con CI rossa. Nessun deploy automatico in produzione.
- **Separazione effettiva tra chi sviluppa e chi verifica.** Il Senior Developer non può verificare il proprio lavoro. Il Reality Checker verifica in modo indipendente. Il Security Auditor verifica la sicurezza.
- **Divieto assoluto di autocertificazione.** Nessun agente può certificare autonomamente la correttezza del proprio lavoro. Un test scritto dall'autore non vale come verifica indipendente del comportamento; la verifica indipendente è del Reality Checker.
- **Evidenze obbligatorie** per ogni verifica: esito `PASS`, `FAIL` o `NOT TESTED` per ogni voce della checklist, con prova allegata (comando eseguito e output, screenshot, log, report JSON). Una voce senza prova è `NOT TESTED`.
- **Il Reality Checker verifica senza modificare il codice.** Non scrive patch, non corregge file. Apre rilievi con passi di riproduzione; il Senior Developer corregge; il Reality Checker riverifica.
- **Verdetto di default: NEEDS WORK / NO-GO.** `GO` solo con zero `FAIL` e zero `NOT TESTED` sulle voci critiche.
- **Approvazione umana obbligatoria** prima del deploy in produzione (vedi 2.7).

### 2.6 Standard di test automatico permanente

Strumenti (devDependencies, nessuna dipendenza di prodotto):
- **Vitest** + `@vitest/coverage-v8` per unit e integration test.
- **Playwright** (`@playwright/test`) per E2E, solo Chromium per default, viewport 390×844 e 1440×900.
- Script in `package.json`: `test` (vitest run), `test:watch`, `test:e2e`, `test:e2e:ui`, `verify` (lint + tsc + test + build).

Struttura:
```
vitest.config.ts
playwright.config.ts
tests/unit/orders.test.ts          # totali, date, fuso, nextCode, sanitizeBrandText, waLink
tests/unit/order-state.test.ts     # transizioni ammesse/rifiutate, cancella, sposta data
tests/unit/order-metrics.test.ts   # definizioni 2.4 + invarianti + mezzanotte Europe/Rome
tests/unit/api-orders.test.ts      # route handler con Redis finto o file temporaneo
tests/e2e/customer-order.spec.ts   # minimo 10 €, fascia satura, oggi vs futuro, link WhatsApp
tests/e2e/scheduled-flow.spec.ts   # prenotazione futura, sposta data, passa a oggi, cancella
tests/e2e/board-flow.spec.ts       # PRENOTATO→…→CONSEGNATO, contatori, reset demo
tests/e2e/brand-url.spec.ts        # ?nome&indirizzo&colore: nessun residuo, mobile 390 px
tests/fixtures/                    # dati e helper API
```

Regole:
- Orologio deterministico: `vi.useFakeTimers` con istanti fissi (23:58, 00:01, sabato, cambio ora). In E2E usare `page.clock` o dati creati con orari relativi.
- Dati isolati: E2E solo contro server locale (`127.0.0.1`) o Preview con chiave Redis dedicata (`piennolo:orders:test`). Ogni test parte da `DELETE /api/orders` (reset demo) o crea i propri ordini. Mai contro produzione.
- Selettori: ruolo ed etichetta visibile; `data-testid` solo come ripiego.
- Niente `sleep`: solo attese su risposta o stato element.
- Artefatti su fallimento: trace, screenshot, video in `test-results/` (gitignored).
- Report: ogni esecuzione produce `test-results/report.md` con PASS/FAIL/NOT TESTED per voce.
- Soglia: ogni flusso critico (ordine cliente, prenotazione, avanzamento banco, reset, personalizzazione URL) deve avere almeno un test E2E e i test unitari della logica corrispondente.

Ambito minimo della prima installazione (copertura dei flussi critici):
1. `orders.ts`: totali, minimo, data passata, `nextSaturdayKey`, `formatScheduledDate`, `sanitizeBrandText`, `brandOrderAddress`, `waLink`, transizioni, `orderMetrics`.
2. API: validazione POST, transizioni PATCH, 404, reset, 400/409.
3. E2E: 5 percorsi critici sopra.
4. Escluso dal primo giro: carico, multi-browser, accessibilità automatizzata estesa.

### 2.7 Nuovo flusso di rilascio

```
1. Branch locale dedicato (mai push diretto non verificato su main)
2. Check locali: npm run verify (lint, tsc, vitest, build)
3. Deploy Preview Vercel (non produzione) sul branch/commit
4. Test Engineer: Playwright su Preview + API smoke (solo dati di prova)
5. Reality Checker: verifica indipendente su Preview
   → per ogni voce: PASS / FAIL / NOT TESTED + evidenza (comando, screenshot, log, report)
   → verdetto: GO solo se zero FAIL e zero NOT TESTED su voci critiche
   → default: NEEDS WORK
6. Security Auditor: checklist segreti, endpoint, input, dipendenze, dati personali
7. Release Manager: checklist di rilascio + verbale + nota di rilascio + piano di rollback
8. STOP: approvazione esplicita dell'utente
9. Deploy Produzione (vercel --prod) con il commit approvato
10. Smoke test post-rilascio (solo lettura e dati di prova)
11. Registro rilascio (commit, URL, esito, data) in docs/rilasci.md
```

Rollback: `vercel rollback` al deployment precedente approvato, oppure redeploy del commit precedente. Va scritto nel verbale prima del deploy.
Blocco: FAIL su qualsiasi flusso critico, NOT TESTED su flusso critico, segreti in commit, rilievo Security aperto di severità alta.

Checklist minima del Reality Checker (voci critiche):
- Flusso cliente oggi: apertura senza login, minimo 10 €, consegna 2 €, fasce sature bloccate, invio ordine, codice e messaggio WhatsApp.
- Prenotazione futura: data solo oggi o futura, stato PRENOTATO in "Prenotati Prossimi Giorni", non in lavagna oggi.
- Sposta a oggi (`PRENOTATO` → `DA PREPARARE`, senza avvio cottura), Inforna manuale (`DA PREPARARE` → `IN COTTURA`), Sposta data.
- PRONTO (`IN COTTURA` → `PRONTO`), poi IN CONSEGNA e CONSEGNATO.
- Transizioni vietate: risposta 409 dall'API, nessun pulsante non valido in UI.
- Avanzamento banco completo fino a CONSEGNATO con contatori coerenti.
- Cancellazione tracciata.
- Reset demo: 3 ordini di oggi + 1 prenotato, contatori coerenti, vista coerente.
- Personalizzazione URL `?nome&indirizzo&colore`: nessun residuo di altri locali, barra demo nascosta, mobile 390 px senza overflow, console vuota.
- Fuso e mezzanotte: ordini non spostati di giorno.
- Persistenza tra ricariche (Redis) e comportamento con API non disponibile.

---

## PARTE 3 — Piano di implementazione in due fasi

Nota: questo documento è una fotografia storica dell'audit e la specifica iniziale. La Fase 1 documentale è stata eseguita ed è in attesa di verifica e approvazione finale dell'utente. La Fase 2 non è ancora iniziata. Lo stato operativo degli standard aggiornati è in `docs/qualita-e-rilascio.md`.

La Sezione 3 (da 3.1 a 3.7) descrive il **piano e il perimetro originario** definito in sede di audit iniziale. Gli elenchi, i vincoli e la sequenza vanno letti come pianificazione storica: per la FASE 1 i passi 1–5 sono stati eseguiti e si attende l'approvazione finale dell'utente; la FASE 2 non è iniziata.

Il piano è diviso in due fasi distinte.

- **FASE 1 — Documentale & Governance:** solo documenti, regole e `AGENTS.md`. Nessuna modifica a codice, dipendenze o configurazione.
- **FASE 2 — Codice, Sicurezza, Test & CI:** codice, endpoint, test, CI, Preview e rilascio.

**Vincolo di passaggio:** la FASE 2 non può iniziare prima del completamento e dell'approvazione esplicita della FASE 1 da parte dell'utente.

Tutti i file elencati qui sotto erano il perimetro pianificato in sede di audit iniziale, da modificare o creare **dopo l'approvazione**. Per la FASE 1 il perimetro documentale e di governance è già stato eseguito, in attesa di approvazione finale dell'utente.

### 3.1 FASE 1 — Documenti da creare

| File | Contenuto |
|---|---|
| `docs/audit-engineering-qa.md` | Questo report (creato). |
| `docs/qualita-e-rilascio.md` | Fonte unica: 7 ruoli, indipendenza, macchina a stati, transizioni, `orderMetrics`, standard Vitest/Playwright, flusso Preview→Staging→Produzione, checklist, formato PASS/FAIL/NOT TESTED, rollback. |
| `docs/rilasci.md` | Registro rilasci (vuoto, intestazioni). |

### 3.2 FASE 1 — Regole `.cursor/rules/` da modificare

| File | Modifica |
|---|---|
| `agents-orchestrator.mdc` | Riscritto come Administrator/Orchestrator: unico punto di ingresso, tabella ruoli, ordine delle fasi, handoff, gate di rilascio, divieto di auto-certificazione, rinvio a `docs/qualita-e-rilascio.md`. Restano le parti su scraper e analisi opportunità. |
| `engineering-senior-developer.mdc` | Aggiunge: segue specifica Architect; esegue `npm run verify`; non scrive test che si auto-giustificano; non certifica; nessun deploy produzione; commenti e testi senza brand di altri locali. |
| `engineering-rapid-prototyper.mdc` | Allineato allo stack reale (Next 16, React 19, Tailwind 4, Upstash Redis, Vercel). Rimossi Clerk, Supabase, Prisma, Next 14, shadcn. Ruolo limitato a prototipo/MVP prima dell'handoff al Senior Developer. |
| `testing-test-automation-engineer.mdc` | Adattato al progetto: Vitest + Playwright, comandi reali, `tests/` del progetto, ambiente locale/Preview con chiave di test, niente produzione. Rimossi esempi auth/checkout generici. |
| `testing-reality-checker.mdc` | Rimossi `qa-playwright-capture.sh`, `public/qa-screenshots`, Laravel/Blade, voto "A+". Nuovo formato: voci critiche con PASS/FAIL/NOT TESTED, evidenze, verdetto GO/NEEDS WORK/NO-GO, indipendenza (non modifica codice). |
| `business-strategist.mdc` | Aggiunge frontmatter standard, unifica il percorso report in `leads/strategia.md` (allineato ad AGENTS.md) e chiarisce che Operations, Pricing, Discovery e Statistician sono consulenza. |
| `operations-manager.mdc`, `specialized-pricing-analyst.mdc`, `sales-discovery-coach.mdc`, `academic-statistician.mdc` | Nota di confine: supporto all'analisi e alle metriche, nessun ruolo nel gate di rilascio. `academic-statistician` richiamato esplicitamente per legge dei contatori/KPI. |
| `gis-3d-scene-developer.mdc` | Nota: per questo progetto il 3D di sito usa Spline (`AGENTS.md`, `docs/spline.md`); GIS solo se richiesto esplicitamente. |
| `design-ui-designer.mdc`, `design-ux-architect.mdc`, `design-whimsy-injector.mdc` | Nessuna modifica salvo nota di confine (consulenza, nessun gate). Elenco esatto dei 3 file design presenti in `.cursor/rules/`. |

### 3.3 FASE 1 — Regole `.cursor/rules/` da creare

| File | Contenuto |
|---|---|
| `engineering-software-architect.mdc` | Ruolo Architect: specifica breve, macchina a stati, transizioni, `orderMetrics`, contratti API, schema dati, approvazione delle modifiche strutturali. |
| `security-auditor.mdc` | Ruolo Security Auditor: checklist segreti/`.env.local`, abuso endpoint (`DELETE` reset, `POST` senza rate limit, `PATCH` senza transizioni), validazione input, dipendenze, dati personali, auth futura. Formato rilievi con severità. |
| `release-manager.mdc` | Ruolo Release Manager: flusso di rilascio, checklist, verbale, rollback, registro, divieto di deploy senza approvazione utente esplicita. |
| `testing-qa-gate.mdc` (opzionale) | Solo la tabella PASS/FAIL/NOT TESTED e le voci critiche, richiamabile con `alwaysApply: false`. In alternativa tutto in `docs/qualita-e-rilascio.md` e orchestratore. |

### 3.4 FASE 1 — `AGENTS.md` da modificare

- Rimuovere la duplicazione della procedura analisi: una sola versione, allineata a `business-strategist.mdc` (report `leads/strategia.md`, stop e confronto).
- Aggiungere sezione breve "Sistema qualità a 7 livelli e gate di rilascio" con rinvio a `docs/qualita-e-rilascio.md` e ai nuovi file `.cursor/rules/`.
- Aggiungere nota brand: nessun residuo di altri locali nei testi e nei dati demo.
- Lasciare intatti i blocchi generati da `next dev` (`nextjs-agent-rules`) e la sezione 3D.
- Aggiungere il richiamo alla skill `studio-debloque-content` per contenuti IG/TikTok, oggi scollegata.

### 3.5 FASE 2 — Codice, sicurezza, test e CI

Questa fase inizia **solo dopo il completamento e l'approvazione della FASE 1**.

| File | Intervento |
|---|---|
| `src/lib/orders.ts` | Aggiungere `ready` e `cancelled`, campi cancellazione (`cancelledAt`, `cancelledFrom`, `cancelReason`, `cancelledBy`), `deliveredAt` (T6, senza sovrascrivere `etaAt`), `ALLOWED_TRANSITIONS` / `nextStatusFor`, `orderMetrics` con le 14 proprietà (definizioni 2.4). |
| `src/app/api/orders/route.ts` | Validare transizioni con `nextStatusFor` e rispondere **409** se non ammesse; azioni `reschedule`, `moveToToday`, `bake`, `ready`, `dispatch`, `deliver`, `cancel`; proteggere `DELETE` con autenticazione/autorizzazione (S2); rate limit e anti-duplicati su `POST` (S3). |
| `src/components/piennolo/*` | Colonna PRONTO, azione Sforna, "Sposta a oggi" che porta in DA PREPARARE (non in cottura), "Inforna" manuale, cancella con motivo obbligatorio da IN CONSEGNA, vista prenotati con "Sposta data"; contatori da `orderMetrics`. |
| `package.json` | DevDependencies Vitest, Playwright, coverage; script `test`, `test:watch`, `test:e2e`, `verify`. |
| `vitest.config.ts`, `playwright.config.ts` | Configurazione con artefatti su fallimento, baseURL locale/Preview. |
| `tests/**` | Test unitari, API ed E2E come in 2.6. |
| `.gitignore` | Aggiungere `test-results/`, `playwright-report/`, `.auth/`. |
| `.github/workflows/quality.yml` | **Obbligatorio fin dalla prima fase di implementazione tecnica.** CI su push e pull request: `lint`, `tsc`, Test unitari/API, build. Nessun deploy automatico in produzione. |
| `README.md` | Comandi di test, verifica e CI. |

### 3.6 Cosa NON si tocca in questo mandato

Questo era il vincolo iniziale durante la sola fase di audit, prima dell'autorizzazione ad eseguire i file documentali e di governance della FASE 1. Con l'autorizzazione della FASE 1, la creazione e modifica di documenti, `.cursor/rules/` e `AGENTS.md` è stata ammessa; restano vietati codice `src/`, configurazione, skill, installazioni, deploy, commit e push.

- Nessun file di codice `src/` o configurazione.
- Nessuna modifica a `.cursor/rules/` o `AGENTS.md` durante la sola fase di audit (sono oggetto della FASE 1, eseguita dopo l'autorizzazione esplicita dell'utente).
- Nessuna modifica alle skill `.agents/skills/` (segnalate solo: `img2threejs` vuota, `studio-debloque-content` scollegata, `ui-styling`/`design-system` non allineate allo stack).
- Nessuna installazione di pacchetti, nessun deploy, nessun commit o push.

### 3.7 Sequenza pianificata in sede di audit (esecuzione dopo l'OK)

La sequenza seguente rappresenta la pianificazione definita in sede di audit. Per la FASE 1 i punti 1–5 sono stati eseguiti; il punto 6 (approvazione esplicita dell'utente) è attualmente in corso prima della FASE 2.

**FASE 1 — Documentale & Governance (pianificata in sede di audit; nessuna modifica al codice; punti 1–5 eseguiti)**

1. Creare `docs/qualita-e-rilascio.md` e `docs/rilasci.md`. — **Eseguito.**
2. Riorganizzare `AGENTS.md`: rimuovere la duplicazione dell'analisi, aggiungere il rinvio al sistema qualità a 7 livelli e al gate di rilascio. — **Eseguito.**
3. Aggiornare le rule esistenti in `.cursor/rules/` (3.2) e creare le nuove rule (3.3): Architect, Security Auditor, Release Manager. — **Eseguito.**
4. Eliminare sovrapposizioni e conflitti (sezione 1.2 e 1.3): stack rapido allineato al progetto, Reality Checker eseguibile, test engineer collegato a Vitest/Playwright, una sola procedura di analisi. — **Eseguito.**
5. Verifica: nessun conflitto residuo tra rule; ogni ruolo ha una sola fonte di responsabilità; il flusso di rilascio è scritto. — **Eseguito.**
6. **STOP: approvazione esplicita dell'utente della FASE 1.** Senza questa approvazione la FASE 2 non inizia. — **In corso (in attesa di approvazione finale).**

**FASE 2 — Codice, Sicurezza, Test & CI**

1. Implementare macchina a stati, transizioni (409), cancellazione tracciata e `orderMetrics` in `src/lib/orders.ts`.
2. Correggere gli endpoint e le vulnerabilità: S1 `PATCH` 409, S2 `DELETE` protetto, S3 `POST` rate limit e anti-duplicati.
3. Aggiornare la UI (colonna PRONTO, azioni, contatori da `orderMetrics`).
4. Installare e configurare Vitest e Playwright; scrivere test unitari, integration ed E2E (2.6).
5. Configurare la CI GitHub (`quality.yml`) e farla passare sul branch.
6. `npm run verify` verde in locale.
7. Deploy Preview/Staging; test E2E e API smoke su Preview.
8. Verifica indipendente: Reality Checker (senza modificare il codice) e Security Auditor; evidenze PASS/FAIL/NOT TESTED; verbale e checklist; piano di rollback.
9. **STOP: approvazione esplicita dell'utente.**
10. Deploy Produzione con il commit approvato; smoke test post-rilascio; registrazione in `docs/rilasci.md`.

---

## 4 — Ambiguità tecniche ancora da risolvere

Da chiarire prima o durante la FASE 2. Nessuna di queste blocca la FASE 1.

1. **Contatori `ready`, `delivering`, `delivered` senza filtro di giorno.** La definizione approvata li conta su tutti gli ordini in quello stato. Un ordine `ready` o `delivering` di ieri (se il banco non lo chiude) resta quindi contato anche oggi, mentre `preparing` è limitato a oggi. Le colonne della lavagna oggi usano varianti di oggi (`readyToday`, `deliveringToday`, `deliveredToday`). Da confermare: il contatore `delivered` deve includere anche i giorni passati (come ora scritto) o solo oggi? Proposta: tenere la definizione approvata per i KPI e usare le varianti di oggi per la lavagna; a fine giornata gli ordini non chiusi vanno segnalati in UI.
2. **Ordini diretti e canale.** La definizione di `commissionSaved` parla di "ordini diretti", ma il modello dati non ha un campo canale. Nel breve periodo tutti gli ordini sono diretti. Da decidere: aggiungere un campo `source` (es. `direct` | `justeat`) ora o solo quando esisterà l'integrazione?
3. **Arrotondamento di `commissionSaved` — risolto.** Il calcolo è fissato in 2.4.1: subtotali di ogni ordine in centesimi interi, somma dei subtotali degli ordini diretti di oggi non cancellati, 25% del totale arrotondato una sola volta al centesimo più vicino con l'unica formula intera: `commissionSavedCents = Math.floor((totalProductSubtotalCents * 25 + 50) / 100)` (per importi non negativi e interi, arrotondamento al centesimo più vicino senza operazioni decimali). Risultato in centesimi interi.
4. **Eccezione di cancellazione da IN CONSEGNA (C5) — decisa.** Non bastano un flag client né la sola motivazione. Servono: autorizzazione verificata lato server (nessuna fiducia in flag, ruoli o dichiarazioni del client), `cancelReason` obbligatorio e non vuoto, `cancelledAt`, `cancelledFrom = "delivering"`, `cancelledBy` ricavato dall'identità autenticata e verificata dal server. Resta da definire in FASE 2 il meccanismo tecnico di autenticazione dell'operatore (es. sessione o token amministrativo server-side); la regola di autorizzazione è già fissata.
5. **Motivo di cancellazione per C1–C4.** Obbligatorio o facoltativo? Proposta attuale: facoltativo, ma il campo `cancelReason` è sempre presente (stringa anche vuota).
6. **Prenotato scaduto — risolto.** Come definito in 2.3: un ordine `scheduled` con data passata resta `PRENOTATO`, è contrassegnato come `SCADUTO` in UI e non ha alcuna transizione automatica di stato. Non entra in `today` e conta in `scheduled`.
7. **Credenziale del reset demo.** `DELETE /api/orders` serve sia al reset sia alla demo. Da decidere dove sta il secret lato client (es. pulsante demo protetto da header con secret pubblico demo, oppure endpoint demo separato con rate limit e solo su Preview). Proposta: endpoint demo separato, limitato e disattivato in produzione.
8. **Limiti di rate limiting e anti-duplicati.** Valori numerici (es. 10 ordini/minuto per IP, finestra idempotenza 10 minuti) da fissare con lo Sponsor/utente.
9. **Stati passati non chiusi.** Un ordine `confirmed` o `preparing` di ieri: restare visibile nel giorno di creazione o migrare? Proposta: `orderDayKey` stabile, l'ordine resta di ieri e in `today` di oggi non entra; va segnalato in UI come arretrato.
10. **Nomi nelle rule.** Le rule esistenti usano nomi di persona/ruolo (es. `agents-orchestrator`). In FASE 1 va deciso se creare nuovi file `engineering-software-architect.mdc`, `security-auditor.mdc`, `release-manager.mdc` o rinominare/estendere i file esistenti. Proposta: creare i 3 nuovi file e non rinominare i file esistenti, per non rompere i riferimenti in `AGENTS.md`.
