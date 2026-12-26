# Qualità e Rilascio — Studio Débloque

Fonte unica degli standard Engineering & QA per i progetti Studio Débloque, a partire da `WebSite-Git`.

Data: 24 dicembre 2026
Ruolo: Administrator / Tech Lead
Stato: Fase 1 eseguita, in attesa di verifica e approvazione esplicita dell'utente. Le voci di implementazione sono in Fase 2.

Questo documento è la fonte di verità. Le rule in `.cursor/rules/` e `AGENTS.md` rimandano qui.

---

## 1. Sistema a 7 livelli

| Livello | Ruolo | Fa | Non fa |
|---|---|---|---|
| 1 | **Administrator / Orchestrator** | Unico punto di ingresso. Classifica la richiesta, assegna il lavoro, decide gli handoff, apre e chiude il gate con il verbale. | Non scrive codice di prodotto. Non certifica. Non esegue deploy. |
| 2 | **Software Architect** | Specifica funzionale breve, macchina a stati, contratti API, schema dati, confini dei moduli. Approva le modifiche ai contratti. | Non scrive l'implementazione. |
| 3 | **Senior Developer** | Implementa secondo la specifica. Esegue `npm run verify`. Corregge i difetti trovati dai verificatori. | Non approva il proprio lavoro. Non esegue deploy di produzione. Non scrive test per giustificare se stesso. |
| 4 | **Test Engineer** | Scrive e mantiene test Vitest (unit/integration) e Playwright (E2E). Definisce dati isolati e orologio deterministico. Pubblica l'esito dei comandi. | Non modifica il codice di prodotto per far passare un test. Non certifica la propria suite come verità finale. |
| 5 | **Reality Checker** | Verifica indipendente su Preview/Staging. Parte da NEEDS WORK. Prova i percorsi utente con evidenze. Emette PASS / FAIL / NOT TESTED per ogni voce della checklist. | Non scrive né corregge codice. Non approva se manca evidenza. Non usa la produzione per i test. |
| 6 | **Security Auditor** | Controlla segreti, endpoint, validazione input, rate limit, autorizzazioni, dipendenze, dati personali. | Non corregge il codice: apre rilievi con severità. |
| 7 | **Release Manager** | Prepara commit, checklist, evidenze, nota di rilascio, piano di rollback. Esegue il deploy di produzione solo dopo approvazione esplicita dell'utente. Esegue lo smoke test post-rilascio. | Non promuove con FAIL aperti o voci critiche NOT TESTED. |

File delle rule:

- Orchestrator: `.cursor/rules/agents-orchestrator.mdc`
- Architect: `.cursor/rules/engineering-software-architect.mdc`
- Senior Developer: `.cursor/rules/engineering-senior-developer.mdc`
- Test Engineer: `.cursor/rules/testing-test-automation-engineer.mdc`
- Reality Checker: `.cursor/rules/testing-reality-checker.mdc`
- Security Auditor: `.cursor/rules/security-auditor.mdc`
- Release Manager: `.cursor/rules/release-manager.mdc`

Rule di supporto (consulenza, nessun ruolo nel gate): `business-strategist.mdc`, `operations-manager.mdc`, `specialized-pricing-analyst.mdc`, `sales-discovery-coach.mdc`, `academic-statistician.mdc`, `gis-3d-scene-developer.mdc`, `design-ui-designer.mdc`, `design-ux-architect.mdc`, `design-whimsy-injector.mdc`, `engineering-rapid-prototyper.mdc`.

## 2. Regole di indipendenza e governo

- **Chi scrive il codice non firma la verifica che lo approva.**
- **Divieto assoluto di autocertificazione.** Nessun agente può certificare autonomamente la correttezza del proprio lavoro. Un test scritto dall'autore non è verifica indipendente del comportamento.
- Reality Checker e Security Auditor **non modificano il codice**. Aprono rilievi con passi di riproduzione. Il Senior Developer corregge. Il verificatore riverifica.
- Il Test Engineer è l'unico che scrive test. Un test che fallisce è un difetto. Non si indebolisce un test per farlo passare.
- **Evidenze obbligatorie** per ogni verifica: `PASS`, `FAIL` o `NOT TESTED` per ogni voce, con prova allegata (comando e output, screenshot, log, report). Una voce senza prova è `NOT TESTED`.
- **Verdetto di default: NEEDS WORK / NO-GO.** `GO` solo con zero `FAIL` e zero `NOT TESTED` sulle voci critiche.
- **Approvazione umana obbligatoria** prima del deploy in produzione.
- **CI GitHub obbligatoria** dalla prima fase di implementazione tecnica (Fase 2).
- Date operative sempre sul fuso `Europe/Rome` (costante `BUSINESS_TIME_ZONE`).

## 3. Macchina a stati degli ordini

Nomi ufficiali ↔ chiavi tecniche (`OrderStatus`):

| Stato ufficiale | Chiave | Significato |
|---|---|---|
| PRENOTATO | `scheduled` | Ordine non ancora inserito nella lavorazione odierna. Data futura oppure data passata non ancora gestita. Fuori dalla lavagna di oggi. |
| DA PREPARARE | `confirmed` | Ordine di oggi accettato dal banco, non ancora in forno. |
| IN COTTURA | `preparing` | Pizza nel forno a legna. |
| PRONTO | `ready` | Pizza sfornata, pronta per il rider. |
| IN CONSEGNA | `delivering` | Rider partito, `etaAt` = partenza + 12 min. |
| CONSEGNATO | `delivered` | Consegnata, stato finale. |
| CANCELLATO | `cancelled` | Cancellazione tracciata, stato finale. |

### 3.1 Transizioni ammesse

Ogni transizione non elencata è vietata. L'API risponde **HTTP 409** (`Conflict`).

| # | Da | Azione | A | Note |
|---|---|---|---|---|
| T1 | PRENOTATO (`scheduled`) | Sposta data futura (`reschedule`) | PRENOTATO (`scheduled`) | Solo data strettamente futura (`> oggi`). Data uguale a oggi o passata → 400. |
| T2 | PRENOTATO (`scheduled`) | Sposta a oggi (`moveToToday`) | DA PREPARARE (`confirmed`) | Unica operazione che assegna un ordine alla giornata corrente. Imposta `scheduledDate = localDateKey(now)`. **Non avvia la cottura.** |
| T3 | DA PREPARARE (`confirmed`) | Inforna (`bake`) | IN COTTURA (`preparing`) | Avvio manuale. Unica porta d'ingresso a IN COTTURA. |
| T4 | IN COTTURA (`preparing`) | Sforna (`ready`) | PRONTO (`ready`) | Fine cottura. |
| T5 | PRONTO (`ready`) | Rider partito (`dispatch`) | IN CONSEGNA (`delivering`) | Imposta `etaAt = now + 12 min`. |
| T6 | IN CONSEGNA (`delivering`) | Consegnato (`deliver`) | CONSEGNATO (`delivered`) | **Non sovrascrivere `etaAt`**: conserva la stima originale. Registra `deliveredAt = now`. |
| C1 | PRENOTATO (`scheduled`) | Cancella (`cancel`) | CANCELLATO (`cancelled`) | Cancellazione tracciata. |
| C2 | DA PREPARARE (`confirmed`) | Cancella (`cancel`) | CANCELLATO (`cancelled`) | Cancellazione tracciata. |
| C3 | IN COTTURA (`preparing`) | Cancella (`cancel`) | CANCELLATO (`cancelled`) | Cancellazione tracciata. |
| C4 | PRONTO (`ready`) | Cancella (`cancel`) | CANCELLATO (`cancelled`) | Cancellazione tracciata. |
| C5 | IN CONSEGNA (`delivering`) | Cancella (`cancel`) | CANCELLATO (`cancelled`) | Solo eccezione autorizzata. Requisiti C5 sotto. |

Regole ferme:

- Spostare un ordine a oggi **non** avvia la cottura. Solo `Inforna` (T3) porta in IN COTTURA.
- Un PRENOTATO non va direttamente in IN COTTURA: passa da T2, poi T3.
- Un `scheduled` con data passata resta `scheduled` ed è contrassegnato `SCADUTO` in UI. Nessuna transizione automatica. Non entra in `today`; conta in `scheduled`.

### 3.2 Transizioni vietate (esempi, tutte → 409)

- Saltare stati: DA PREPARARE → PRONTO, DA PREPARARE → IN CONSEGNA, IN COTTURA → IN CONSEGNA, PRENOTATO → IN COTTURA, PRENOTATO → IN CONSEGNA, PRENOTATO → CONSEGNATO.
- Tornare indietro: IN COTTURA → DA PREPARARE, PRONTO → IN COTTURA, IN CONSEGNA → PRONTO, CONSEGNATO → qualsiasi stato.
- Uscire da uno stato finale: CANCELLATO → qualsiasi stato, CONSEGNATO → qualsiasi stato (compresa la cancellazione).
- Cancellare da CONSEGNATO: vietato (409).
- `PATCH` con stato arbitrario non prodotto da una transizione ammessa: 409.
- `reschedule` a oggi o nel passato: 400.
- Cancellare da IN CONSEGNA senza motivo: 400. Senza autorizzazione server verificata: 401/403. Contratto API: 200/201, 400 per input non valido, 401/403 per autenticazione/autorizzazione, 404 per risorsa non trovata, 409 per transizione non ammessa, 429 per rate limiting superato. L'eventuale introduzione futura del codice HTTP 422 richiederà una decisione architetturale documentata e approvata. Fino a tale decisione, non è previsto nel contratto API.

### 3.3 Implementazione

Funzione pura in `src/lib/orders.ts`, tabella unica usata da API e client:

```ts
type OrderAction =
  | "reschedule" | "moveToToday" | "bake" | "ready"
  | "dispatch" | "deliver" | "cancel";

type TransitionResult =
  | { ok: true; status: OrderStatus }
  | { ok: false; code: 400 | 409; reason: string };

nextStatusFor(current: OrderStatus, action: OrderAction, ctx): TransitionResult
```

Un solo `PATCH` esegue una sola azione. Nessuna transizione implicita.

### 3.4 Cancellazione tracciata

Ogni cancellazione registra:

| Campo | Tipo | Regola |
|---|---|---|
| `cancelledAt` | `number` (epoch ms) | Sempre presente. |
| `cancelledFrom` | `OrderStatus` | Stato prima della cancellazione (`scheduled`, `confirmed`, `preparing`, `ready`, `delivering`). Sempre presente. |
| `cancelReason` | `string` | Obbligatorio e non vuoto per C5. Facoltativo per C1–C4: se assente si registra `""`. Massimo **240 caratteri**, contati dopo `trim()`. Oltre il limite o valore presente e non stringa → **400**. |
| `cancelledBy` | `string` | Identificativo dell'operatore autorizzato, ricavato dall'identità autenticata e verificata dal server. Obbligatorio per C5. Per C1–C4 si registra l'operatore autenticato quando il canale è autenticato. |

Regole:

- Cancellazione consentita da PRENOTATO, DA PREPARARE, IN COTTURA, PRONTO.
- **C5 (da IN CONSEGNA)**, requisiti obbligatori:
  - Autorizzazione effettivamente verificata lato server. Il server controlla identità e permesso. Nessuna fiducia in flag, ruoli o dichiarazioni del client. Un client non può attribuirsi autorizzazione né dichiarare un'identità operatore arbitraria.
  - `cancelReason` obbligatorio e non vuoto.
  - `cancelledAt` registrato.
  - `cancelledFrom = "delivering"` registrato.
  - `cancelledBy` ricavato dall'identità autenticata e verificata dal server.
- **Requisito architetturale Fase 2 — autenticazione operatore C5.** L'autenticazione dell'operatore autorizzato dovrà basarsi sull'identità verificata lato server, con autorizzazioni, tracciamento, gestione della scadenza e revoca. I token statici vanno evitati. La tecnologia non è scelta ora.
- **Limite server-side del motivo (R5).** Il server valida `cancelReason` su tutte le cancellazioni C1–C5 nella route, dopo la verifica di token e revoca e prima della transizione di stato:
  - Massimo 240 caratteri, calcolati sulla stringa già tagliata con `trim()`. Il testo è contato in grafemi Unicode, quindi una emoji vale 1 carattere.
  - Oltre il limite → **400**, senza troncamento: il testo rifiutato non viene salvato.
  - Valore presente e non stringa (numero, oggetto, `null`) → **400**. Era accettato in silenzio come `""` prima di R5.
  - Senza `Intl.Segmenter` il conteggio usa i code point (`Array.from`): può risultare più restrittivo per alcuni grafemi composti (per esempio famiglie emoji con ZWJ).
  - Per C1–C4 motivo assente o vuoto resta consentito (200 con `""`); per C5 resta obbligatorio (400).
  - Ogni rifiuto lascia invariati ordine e audit e non revoca il token.
  - La validazione della motivazione può restituire 400 prima del controllo dello stato dell'ordine: su un ordine già CONSEGNATO o cancellato una motivazione oltre il limite dà 400 anziché il precedente 409. Il rifiuto resta senza scritture.
- Da CONSEGNATO vietata (409).
- **Mai eliminazione fisica**: l'ordine cancellato resta in archivio. Esce dalla lavagna di oggi e dalla coda prenotati. Conta solo in `cancelled`. Non può essere riattivato (409).
- Il reset demo (`DELETE /api/orders`) è un'operazione amministrativa separata. Sostituisce il set demo. Non è cancellazione di un singolo ordine.

## 4. Contatori e metriche economiche (`orderMetrics`)

Firma ufficiale (14 proprietà):

```ts
orderMetrics(orders, now) => {
  total, today, scheduled, preparing, ready, delivering, delivered,
  cancelled, revenueToday, commissionSaved,
  confirmedToday, readyToday, deliveringToday, deliveredToday
}
```

Giorno operativo: `orderDayKey(order)` = `scheduledDate` se valida, altrimenti `localDateKey(createdAt)`. Giorno corrente: `localDateKey(now)` in `Europe/Rome`.

Termini:

- **Ordine di oggi:** `orderDayKey(order) === oggi`.
- **Ordine non cancellato:** `status !== "cancelled"`.
- **Ordine diretto:** non proveniente da piattaforma esterna (es. Just Eat). Oggi tutti gli ordini sono diretti (nessun campo canale).
- **Subtotale prodotti:** somma dei prezzi di pizze e prodotti in `items`. Esclude la spesa di consegna (`deliveryFee`).

| Contatore | Definizione |
|---|---|
| `total` | Tutti gli ordini non cancellati. |
| `today` | `orderDayKey === oggi` e `status` diverso da `scheduled` e `cancelled`. |
| `scheduled` | `status === "scheduled"`, qualsiasi data (anche passata = `SCADUTO`). |
| `preparing` | `orderDayKey === oggi` e `status === "preparing"`. |
| `ready` | `status === "ready"`. |
| `delivering` | `status === "delivering"`. |
| `delivered` | `status === "delivered"`, qualsiasi giorno. |
| `cancelled` | `status === "cancelled"`, qualsiasi giorno. |
| `revenueToday` | Somma del campo `total` (prodotti + consegna) degli ordini di oggi non cancellati. |
| `commissionSaved` | 25% del subtotale prodotti degli ordini diretti di oggi non cancellati. In centesimi interi. |
| `confirmedToday` | Ordini di oggi in `confirmed`. |
| `readyToday` | Ordini di oggi in `ready`. |
| `deliveringToday` | Ordini di oggi in `delivering`. |
| `deliveredToday` | Ordini di oggi in `delivered`. |

### 4.1 Partizione esatta e mutualmente esclusiva

Ogni ordine non cancellato appartiene a una e una sola delle tre categorie:

1. `scheduled`: `status === "scheduled"`.
2. `today`: `status !== "scheduled"` e `orderDayKey === oggi`.
3. `nonScheduledNonToday`: `status !== "scheduled"` e `orderDayKey !== oggi` (ordini di giorni passati, inclusi i `delivered` passati, e ordini non prenotati di altre date).

Invariante:

```
total === today + scheduled + nonScheduledNonToday
```

Gli ordini cancellati contano solo in `cancelled`: non entrano in `total`, `today`, `revenueToday`, `commissionSaved`.

### 4.2 `commissionSaved` in centesimi interi

- Subtotale prodotti di **ciascun ordine** in centesimi interi (`subtotalCents`).
- Considera quantità, prezzi effettivi delle singole righe ed eventuali sconti.
- Spese di consegna sempre escluse.
- Somma dei subtotali di tutti gli ordini diretti di oggi non cancellati: `totalProductSubtotalCents`.
- Commissione: 25% del totale, arrotondata **una sola volta** al centesimo più vicino.
- Formula unica: `commissionSavedCents = Math.floor((totalProductSubtotalCents * 25 + 50) / 100)`.
  Per importi non negativi e interi realizza l'arrotondamento al centesimo più vicino senza operazioni decimali.
- Risultato `commissionSaved` in centesimi interi. Nessun calcolo intermedio in floating-point.

### 4.3 Invarianti da testare

- `today === confirmedToday + preparing + readyToday + deliveringToday + deliveredToday`
- `preparing + readyToday + deliveringToday + deliveredToday <= today`
- `ready >= readyToday`, `delivering >= deliveringToday`, `delivered >= deliveredToday`
- `total === today + scheduled + nonScheduledNonToday`
- `cancelled` non entra in `total` né in `today`.
- A mezzanotte (Europe/Rome) `orderDayKey` resta stabile.
- Un prenotato con data passata resta `scheduled`, è `SCADUTO` in UI, non entra in `today`, conta in `scheduled`.
- Le colonne della lavagna oggi usano gli stessi conti di `orderMetrics`.

### 4.4 Punti ancora aperti (da chiudere in Fase 2)

- Contatori `ready`, `delivering`, `delivered` senza filtro di giorno (usare le varianti di oggi per la lavagna).
- Campo canale `source` per gli ordini diretti.
- Motivo di cancellazione per C1–C4: facoltativo.
- Credenziale e flusso del reset demo.
- Limiti numerici di rate limiting e anti-duplicati.
- Ordini di ieri non chiusi: restano nel giorno di creazione, segnalati come arretrati.

## 5. Sicurezza (priorità alte)

- **S1** `PATCH /api/orders`: validare le transizioni con `nextStatusFor`. 409 se non ammesse. 400 per input non valido.
- **S1b** Cancellazione C5: autorizzazione e identità operatore verificate lato server (vedi 3.4).
- **S2** `DELETE /api/orders`: reset protetto da autenticazione/autorizzazione. Senza credenziale valida → 401/403.
- **S3** `POST /api/orders`: rate limiting per IP/sessione e protezione duplicati con chiave di idempotenza (`Idempotency-Key` o `clientOrderId`).
  - **IP del rate limit — RISCHIO ACCETTATO (non eliminato).** L'IP viene letto dall'header `x-forwarded-for` (primo valore) con ripiego su `x-real-ip`. Su Vercel l'header è impostato dal proxy della piattaforma e non è controllabile dal client. In **self-hosting** l'header è invece fornito dal client e può essere falsificato: prima di esporre l'applicazione serve un reverse proxy attendibile (es. nginx, Caddy, Cloudflare) che sovrascriva `x-forwarded-for` con l'IP della connessione e una politica esplicita di estrazione dell'IP (non fidarsi di header arbitrari del client). Senza questa configurazione il rate limit per IP non è affidabile in self-hosting.
- Segreti: `.env*` mai in commit; nessuna chiave `KV_*` nel client; rotazione documentata.
- Input: validazione lato API, limiti di lunghezza, escape in UI.
- Dipendenze: `npm audit` in CI (bloccante solo per gravità alta).
- Dati personali: minimizzazione, nessun dato in log.

### 5.1 Garanzie di concorrenza e idempotenza (Fase 2, intervento correttivo)

- **Idempotenza client (ciclo di vita).** Ogni creazione ordine ha un'identificativo univoco e una chiave di idempotenza (UUID), indipendente dal payload, generata al primo invio. La chiave e il payload dell'operazione pendente sono persistiti in `sessionStorage` (`piennolo-pending-order-v1`) per sopravvivere al refresh. Su timeout, errore di rete o risposta ambigua (5xx) l'operazione resta pendente (stato esplicito «ordine in verifica») con la stessa chiave e lo stesso payload; non viene eseguito `saveLocal()` come fallback che dichiari riuscito un ordine non confermato dal server. Il retry riutilizza lo stesso payload e la stessa chiave. Dopo un successo definitivo o un errore definitivo gestito (4xx), l'operazione pendente è eliminata. Un nuovo ordine, anche identico al precedente, riceve una nuova chiave. Se l'utente modifica il carrello mentre esiste un'operazione pendente, la vecchia chiave non viene riutilizzata con un payload diverso: la precedente operazione è conservata in un elenco di recupero (`piennolo-pending-recovery-v1`) e la nuova riceve una nuova chiave. Finché un'operazione è ambigua, un nuovo invio non viene confuso con il tentativo precedente.
- **`POST /api/orders` — idempotenza atomica.** Su Redis uno script Lua esegue in un'unica operazione: verifica della chiave di idempotenza, controllo ottimistico della versione, scrittura degli ordini e della versione, scrittura della chiave di idempotenza con TTL 600 s. Chiave assente: nessuna deduplicazione (consentito). Chiave vuota o non valida (`^[A-Za-z0-9:_-]{1,100}$`): 400. Stessa chiave con lo stesso payload (hash SHA-256 dei campi normalizzati): 200 `replay: true` con lo stesso ordine. Stessa chiave con payload diverso: 409. Un errore prima del commit non lascia né ordine né chiave.
- **Ordini — controllo ottimistico della concorrenza.** La lavagna ha una versione contenuta nel blob unico sotto `<ordersKey>` (non una chiave Redis separata). Ogni lettura-modifica-scrittura usa un confronto e scambio atomico (Lua su Redis); in caso di conflitto la mutazione viene rieseguita su uno snapshot fresco. Dopo 64 tentativi: 409. Ordini diversi: nessun aggiornamento perso. Stesso ordine: una transizione vince, le altre ricevono 409 coerente con lo stato aggiornato.
- **Limiti dichiarati.** La serializzazione in memoria e su file vale solo nel singolo processo; su più istanze l'atomicità è garantita solo dal backend Redis. Sotto forte contesa i tentativi di retry aumentano la latenza.
- **Sessione operatore C5.** Chiave dedicata `OPERATOR_SESSION_SECRET`, nessun fallback su altri segreti. Se manca: login 503, verifica token 403. Token scaduto: 401. Token revocato o contraffatto: 403. `cancelledBy` e autorizzazione derivano solo dal token verificato lato server; i campi del body sono ignorati.
- **Reset demo.** Attivo solo fuori produzione, rate limit 10/min. In Preview/Production (e su Vercel) una richiesta senza `Origin` attendibile o con `Origin` esterno/malformato è rifiutata (403); con `DEMO_RESET_TOKEN` configurato il token è verificato server-side e, in Preview/Production, è richiesto anche un `Origin` della stessa origine. In Production l'endpoint resta disabilitato. In locale/dev la richiesta è consentita senza `Origin` (pulsante demo same-origin) e, se `Origin` è presente, viene validato. Se `DEMO_RESET_TOKEN` è configurato richiede la credenziale server-side (`x-demo-reset-token` o Bearer).

## 6. Test automatici

Strumenti (devDependencies, Fase 2): Vitest + `@vitest/coverage-v8` per unit/integration; `@playwright/test` per E2E (Chromium, viewport 390×844 e 1440×900).

Script previsti: `test`, `test:watch`, `test:e2e`, `test:e2e:ui`, `verify` (lint + tsc + test + build).

Regole:

- Orologio deterministico (`vi.useFakeTimers` con istanti fissi; in E2E `page.clock` o orari relativi).
- Dati isolati: E2E solo contro `127.0.0.1` o Preview con chiave Redis dedicata (`piennolo:orders:test`). Ogni test parte da reset o crea i propri ordini. Mai contro produzione.
- Selettori per ruolo ed etichetta visibile. `data-testid` solo come ripiego.
- Niente `sleep`: solo attese su risposta o stato elemento.
- Artefatti su fallimento in `test-results/` (gitignored).
- Report con PASS/FAIL/NOT TESTED per voce.
- Ogni flusso critico ha almeno un test E2E e i test unitari della logica.

Struttura prevista:

```
tests/unit/orders.test.ts
tests/unit/order-state.test.ts
tests/unit/order-metrics.test.ts
tests/unit/api-orders.test.ts
tests/e2e/customer-order.spec.ts
tests/e2e/scheduled-flow.spec.ts
tests/e2e/board-flow.spec.ts
tests/e2e/brand-url.spec.ts
tests/fixtures/
```

## 7. Flusso di rilascio e gate

```
1. Branch locale dedicato
2. Check locali: npm run verify (lint, tsc, vitest, build)
3. Deploy Preview Vercel (non produzione) sul branch/commit
4. Test Engineer: Playwright su Preview + API smoke (solo dati di prova)
5. Reality Checker: verifica indipendente su Preview
   → per ogni voce: PASS / FAIL / NOT TESTED + evidenza
   → GO solo se zero FAIL e zero NOT TESTED su voci critiche
   → default: NEEDS WORK
6. Security Auditor: checklist segreti, endpoint, input, dipendenze, dati personali
7. Release Manager: checklist di rilascio + verbale + nota di rilascio + piano di rollback
8. STOP: approvazione esplicita dell'utente
9. Deploy Produzione (vercel --prod) con il commit approvato
10. Smoke test post-rilascio (solo lettura e dati di prova)
11. Registro rilascio (commit, URL, esito, data) in docs/rilasci.md
```

Rollback: `vercel rollback` al deployment precedente approvato, oppure redeploy del commit precedente. Va scritto nel verbale prima del deploy.

Blocco: FAIL su un flusso critico, NOT TESTED su un flusso critico, segreti in commit, rilievo Security aperto di severità alta, CI rossa.

### 7.1 Formato del verbale di verifica

| Voce | Esito | Evidenza |
|---|---|---|
| ... | PASS / FAIL / NOT TESTED | Comando e output, screenshot, log o report |

Una voce senza evidenza è `NOT TESTED`.

### 7.2 Checklist minima del Reality Checker (voci critiche)

- Flusso cliente oggi: apertura senza login, minimo 10 €, consegna 2 €, fasce sature bloccate, invio ordine, codice e messaggio WhatsApp.
- Prenotazione futura: data solo oggi o futura, stato PRENOTATO in "Prenotati Prossimi Giorni", non in lavagna oggi.
- Sposta a oggi (`PRENOTATO` → `DA PREPARARE`, senza avvio cottura), Inforna manuale (`DA PREPARARE` → `IN COTTURA`), Sposta data.
- PRONTO (`IN COTTURA` → `PRONTO`), poi IN CONSEGNA e CONSEGNATO. `etaAt` invariato; `deliveredAt` registrato.
- Transizioni vietate: risposta 409 dall'API, nessun pulsante non valido in UI.
- Cancellazione tracciata (campi `cancelledAt`, `cancelledFrom`, `cancelReason`, `cancelledBy`). C5 rifiutata senza autorizzazione server valida.
- Reset demo: 3 ordini di oggi + 1 prenotato, contatori coerenti, vista coerente.
- Personalizzazione URL `?nome&indirizzo&colore`: nessun residuo di altri locali, barra demo nascosta, mobile 390 px senza overflow, console vuota.
- Fuso e mezzanotte: ordini non spostati di giorno.
- Persistenza tra ricariche (Redis) e comportamento con API non disponibile.
- Contatori coerenti con le definizioni di sezione 4.

## 8. Fasi di lavoro

- **Fase 1 — Documentale & Governance:** questo documento, `docs/rilasci.md`, regole e `AGENTS.md`. Nessuna modifica a codice o dipendenze.
- **Fase 2 — Codice, Sicurezza, Test & CI:** inizia solo dopo approvazione esplicita della Fase 1. Comprende macchina a stati, metriche, endpoint S1–S3, Vitest, Playwright, CI GitHub, Preview, verifica indipendente, approvazione utente, produzione, smoke, registro.
