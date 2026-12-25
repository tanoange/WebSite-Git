# Verbale di verifica Fase 2 — Preview e intervento correttivo

Data: 24 dicembre 2026 (Europe/Rome)
Branch: `feat/fase2-macchina-stati-sicurezza-qa` (base `871ef2c`, modifiche Fase 2 e intervento correttivo non ancora committate)
Preview Vercel (non produzione) dell'ultimo deploy autorizzato: https://785451ef94dfc648f9afb6817434004365fd9eab5c18694c-184ieth0s.vercel.app (deployment `CA2GkmUVH4eSMwW6WbcJ2L3CRPsf`)
Ambiente Preview: Redis dedicato `piennolo:orders:test`
Stato: **STOP assoluto** — nessun commit, nessun push, nessun deploy (nemmeno Preview), nessuna modifica alle variabili d'ambiente o Production. Il nuovo codice correttivo **non è ancora sulla Preview**: le voci che richiedono la Preview restano `NOT TESTED`.

> Nota di processo: le verifiche sotto sono state eseguite dallo stesso agente che ha coordinato le correzioni. Non sono una certificazione indipendente. La revisione indipendente (Reality Checker e Security Auditor su Preview, release gate) resta in attesa dell'ispezione dell'utente.

## 0. Riepilogo intervento correttivo (24 dicembre 2026)

Rilievi dell'ispezione e correzioni:

| # | Area | Gravità | Esito | Sintesi |
|---|---|---|---|---|
| 5 | C5 nell'interfaccia | Media | PASS (locale) | Flusso operatore completo in UI: PIN, token server, Cancella in IN CONSEGNA, motivo obbligatorio, conferma, logout, messaggi 400/401/403/409 |
| 6 | Idempotenza POST non atomica | Alta | PASS | Script Lua atomico: chiave idempotenza + ordine + versione in un'unica operazione; semantica di chiave assente/vuota/ripetuta/payload diverso definita |
| 7 | Concorrenza Redis e aggiornamenti persi | Alta | PASS | Controllo ottimistico di versione con CAS Lua e retry; test su Redis reale |
| 8 | Vulnerabilità npm (dev e produzione) | Media | PASS | Aggiornati Next 16.5.3, eslint-config-next 16.5.3 e dipendenze transitive; `npm audit` completo 0 vulnerabilità |
| 9 | Reset demo azzerabile dall'esterno | Media | Aperto con mitigazione | Rate limit + controllo stessa origine + supporto `DEMO_RESET_TOKEN`; il token non è configurato (nessuna modifica env autorizzata) → rischio residuo |
| 10 | Fallback impliciti del segreto sessione | Media | PASS | `operatorSecret()` usa solo `OPERATOR_SESSION_SECRET`; se manca: login 503, verifica 403 |
| 11 | `x-forwarded-for` per rate limit | Bassa | Aperto accettato | Su Vercel l'header è impostato dalla piattaforma; su self-hosting serve un proxy fidato |

## 1. Test Engineer — esiti comandi

Ambiente: Node 24.22.0, macOS; Redis Upstash locale da `.env.local` (usato solo in `tests/integration/redis-concurrency.test.ts` con chiave dedicata `vitest:orders:<random>`, mai la chiave della Preview).

| Voce | Esito | Evidenza |
|---|---|---|
| `npm run lint` | PASS | exit 0, nessun errore |
| `npx tsc --noEmit` | PASS | exit 0 |
| `npm run test` (Vitest unit + integrazione) | PASS | Chiusura Fase 2 (25 dic 2026): 10 file, **125 test passati** (unit 113 + integrazione Redis 12), durata 9.95 s. Revisione precedente: 10 file, 121 test (unit 110 + Redis 11), durata 7.33 s. Verifica precedente: 107 test (unit 99 + Redis 8) |
| `npm run build` | PASS | exit 0; build con Next 16.5.3; route `/`, `/api/demo/reset`, `/api/operator/session`, `/api/orders` |
| `npm run verify` (lint + tsc + test + build) | PASS | exit 0 |
| `npx playwright test` (E2E locale) | PASS | Chiusura Fase 2 (25 dic 2026): **44 esecuzioni passate su 44** = 22 dichiarazioni `test()` × 2 viewport (mobile 390, desktop 1440), durata 1.4 min. Per file: board-flow 8 esecuzioni (4 test × 2), brand-url 4 (2 × 2), customer-order 4 (2 × 2), idempotency-client 20 (10 × 2), scheduled-flow 8 (4 × 2). Revisione precedente: 36/36 (18 test × 2 viewport, durata 41.1 s) |
| Test unitari/API preesistenti | PASS | 68/68 invariati |
| Nuovi test E2E idempotenza client (`tests/e2e/idempotency-client.spec.ts`) | PASS | Chiusura Fase 2: 10 dichiarazioni `test()` × 2 viewport = 20 esecuzioni: risposta persa + retry, refresh + retry, nuovo ordine identico, modifica carrello, errore rete, errore 5xx, risposta persa + 429 + retry con stessa chiave, 429 ripetuti senza perdita dell'operazione, 4xx definitivo che chiude l'operazione, refresh durante l'attesa del 429. Revisione precedente: 6 test × 2 = 12 esecuzioni |
| Nuovi test C5 (`tests/unit/c5-auth.test.ts`) | PASS | 13 test (11 + 2 nuovi): login ok/errato, PIN errato 401, rate limit 429, logout/revoca, motivo mancante 400, token contraffatto/altro segreto 403, token scaduto 401, spoofing body ignorato, segreti mancanti 503/403, altre cancellazioni invariate; i 2 nuovi: token revocato non autorizza il commit, interleaving cancellazione/logout |
| Nuovi test idempotenza (`tests/unit/idempotency.test.ts`) | PASS | 11 test (8 + 3 su rate limit/replay): due POST simultanei stessa chiave → 201+200 stesso ordine; chiavi diverse → due ordini e codici distinti; payload diverso → 409; chiave mancante; chiave vuota/lunga/invalida → 400; `clientOrderId`; 6 richieste concorrenti miste senza duplicati; i 3 nuovi: replay con la stessa chiave sotto rate limit raggiunto → 200 stesso ordine e nessun duplicato; chiave nuova sotto rate limit raggiunto → 429 con header `Retry-After: 60` e nessuna scrittura; stessa chiave con payload diverso sotto rate limit → 409 |
| Nuovo test errore persistenza (`tests/unit/idempotency-failure.test.ts`) | PASS | 1 test: errore → 500 senza ordine né chiave; retry → 201; replay → 200; un solo ordine |
| Nuovi test concorrenza store (`tests/unit/store-concurrency.test.ts`) | PASS | 4 test: 20 aggiornamenti simultanei di ordini diversi senza perdite; stesso ordine uno vince; conflitto di versione rifiutato; commit idempotente in replay |
| Nuovi test sicurezza (`tests/unit/security.test.ts`) | PASS | 16 test (7 + 9 nuovi fail-closed): reset in produzione 403, `DISABLE_DEMO_RESET` 403, `DEMO_RESET_TOKEN` 401/403/200, Origin esterno 403 / stessa origine 200, rate limit reset 429, credenziali admin 401/403/segreto mancante 403, Bearer valido 200; i 9 nuovi: Preview senza token 403, token assente 401, errato 403, valido senza Origin 403, valido con Origin 200, senza Origin e senza token 403, Production 403, locale senza Origin 200, locale stessa origine 200 |
| Test integrazione Redis reale (`tests/integration/redis-concurrency.test.ts`) | PASS | Chiusura Fase 2: **12 test** = 9 test di concorrenza/idempotenza/rate limit + 3 test C5. Revisione precedente: 11 test = 8 test di concorrenza/idempotenza + 3 test C5. Concorrenza/idempotenza: ping; 15 aggiornamenti simultanei senza perdite; conflitto di versione; due POST simultanei stessa chiave → un solo ordine e 200+201, payload diverso 409; due chiavi diverse → due ordini; rate limit raggiunto su Redis → replay con la stessa chiave 200 e un solo ordine, chiave nuova 429 con `Retry-After: 60`; PATCH simultanei su ordini diversi entrambi salvati; PATCH simultanei stesso ordine → 200+409; bake+cancel concorrenti → 200+200 (bake poi cancel, C3) oppure 200+409 (cancel poi bake), stato finale sempre `cancelled` e nessuna perdita. C5: Scenario 1 revoca prima del commit → 403 e ordine resta `delivering`; Scenario 2 commit prima della revoca → 200 e successive 403; scenario concorrente (`Promise.all`, non interleaving deterministico) → 200 o 403, stato coerente, e dopo revoca completata nessuna cancellazione viene committata con lo stesso token. Verifica precedente: 8 test |
| Playwright completo eseguito contro la Preview | NOT TESTED | Il nuovo codice non è deployato (deploy non autorizzato); l'ultima verifica completa è in locale |
| CI GitHub `quality.yml` | NOT TESTED | Workflow non modificato; richiede push del branch (non autorizzato) |

## 2. API smoke sulla Preview

Gli smoke della sessione precedente sono validi solo per il deployment `CA2GkmUVH4eSMwW6WbcJ2L3CRPsf` (codice precedente all'intervento correttivo). Per il codice correttivo:

| Voce | Esito | Evidenza |
|---|---|---|
| Smoke API su nuova build in Preview | NOT TESTED | Nessun deploy Preview autorizzato |
| Verifica UI su Preview (C5, sessione operatore) | NOT TESTED | Nessun deploy Preview autorizzato |

## 3. Reality Checker — checklist (voci critiche)

| Voce | Esito | Evidenza |
|---|---|---|
| Flusso cliente oggi: apertura senza login, minimo 10 €, consegna 2 €, fasce sature, invio, codice, WhatsApp | PASS (locale) / NOT TESTED (Preview nuova) | E2E `customer-order` (2 test × 2 viewport); Preview: da riverificare dopo deploy |
| Prenotazione futura in PRENOTATI, fuori da lavagna oggi | PASS (locale) | E2E `scheduled-flow` |
| Sposta a oggi → Da Preparare senza cottura; Inforna manuale; Sposta data | PASS (locale) | E2E `scheduled-flow` |
| PRONTO, IN CONSEGNA, CONSEGNATO; `etaAt` invariato; `deliveredAt` registrato | PASS (locale) | E2E `board-flow` + test API |
| Transizioni vietate: 409 API, nessun pulsante non valido in UI | PASS (locale) | E2E `board-flow` |
| Cancellazione tracciata; C5 rifiutata senza autorizzazione | PASS (locale) | Test API `c5-auth`, `api-orders`; E2E C5 UI |
| **C5 in interfaccia: login PIN, motivo obbligatorio, conferma esplicita, logout** | PASS (locale) | E2E `board-flow` "C5 in interfaccia…" su 390 px e 1440 px: PIN errato mostra messaggio e nessun accesso; PIN corretto mostra identità operatore; il campo PIN non resta compilato; il token non finisce in `localStorage`; Cancella su OP-1039 apre dialogo; Conferma disabilitata senza motivo e senza spunta; con motivo e spunta l'ordine esce dalla lavagna; Esci riporta al campo PIN |
| Pulsanti Cancella nelle altre colonne: conferma esplicita, nessun invio silenzioso di motivo vuoto | PASS (locale) | Tutte le colonne aprono lo stesso dialogo con conferma; motivo facoltativo solo per C1–C4 (contratto); E2E `scheduled-flow` aggiornato |
| Errori UI 400/401/403/409 | PASS (locale) | `piennolo-app.tsx`: 401/403 → messaggio dedicato e sessione locale rimossa; 400/404/409/429 → messaggio del server in toast e nel dialogo; offline C5 bloccata con messaggio |
| Reset demo: 3 ordini di oggi + 1 prenotato | PASS (locale) | E2E `board-flow`; test security |
| Personalizzazione URL: nessun residuo, barra nascosta, 390px, console vuota | PASS (locale) | E2E `brand-url` |
| Fuso e mezzanotte | PASS | Test unitari `order-metrics` |
| Persistenza tra ricariche (Redis) e API non disponibile | PASS (locale con Redis reale) / NOT TESTED (Preview nuova) | Test integrazione Redis; fallback locale E2E |
| Contatori coerenti (14 proprietà, partizione, `commissionSaved` intero) | PASS | Test unitari `order-metrics` |

## 4. Security Auditor — rilievi

| # | Severità | Ambito | Rilievo | Prova / esito intervento | Stato |
|---|---|---|---|---|---|
| 1 | Media | Env Preview | Credenziali Preview segnaposto `y` per bug CLI Vercel | Rotazione eseguita il 24 dic (vedi §4.1); vecchie credenziali rifiutate; nessun valore in repository/log | Chiuso su Preview (Production non toccata) |
| 2 | Bassa | Dipendenze | `npm audit` segnalava high/critical dev e moderate produzione | Aggiornamenti mirati (vedi §4.4). `npm audit`: 10 → **0 vulnerabilità**; `npm audit --omit=dev`: 0 | Chiuso |
| 3 | Bassa | Rate limit | `x-forwarded-for` usato per l'IP | Su Vercel impostato dalla piattaforma; su self-hosting serve proxy fidato | Aperto accettato (basso) |
| 4 | Info | Contratto API | Introdotto HTTP 429 per rate limit | Formalizzato in `docs/qualita-e-rilascio.md` §3.2 e `.cursor/rules/engineering-software-architect.mdc`: `200/201, 400, 401/403, 404, 409, 429 per rate limiting superato`; nota sul 422 invariata | Chiuso / Formalizzato |
| 5 | Media | UI C5 | Cancellazione da IN CONSEGNA non completabile dall'interfaccia | UI operatore in `board-view.tsx`/`piennolo-app.tsx`, test `c5-auth` (11) + E2E (2) | Chiuso (verifica locale) |
| 6 | Alta | `POST /api/orders` | Controllo idempotenza e creazione non atomici → possibili duplicati | Script Lua atomico + test concorrenti unit e Redis reale (vedi §4.2) | Chiuso |
| 7 | Alta | `src/lib/store.ts` | Serializzazione solo in memoria → aggiornamenti persi tra istanze serverless | CAS su versione con Lua, retry e test Redis reale (vedi §4.3) | Chiuso |
| 8 | Media | Reset demo | Chiunque poteva azzerare la Preview entro il rate limit | Rate limit + controllo `Origin` + `DEMO_RESET_TOKEN` opzionale; test `security` | **Aperto** con mitigazione: `DEMO_RESET_TOKEN` non è configurato e non è stato possibile impostarlo in questo intervento (env vietate) |
| 9 | Media | Sessione operatore | `operatorSecret()` aveva fallback su `ADMIN_RESET_SECRET` e token Redis | Solo `OPERATOR_SESSION_SECRET`; se manca login 503 e verifica 403; test `c5-auth` | Chiuso |
| 10 | Bassa | Revisione dipendenze transitive | Verificare che l'aggiornamento non introduca regressioni | `verify` e Playwright 36/36 verdi dopo l'aggiornamento (vedi §4.4) | Chiuso |

Nessun rilievo di severità Alta aperto. Segreti: `.env.local` non tracciato; nessun valore in repository, log o pacchetto; il PIN non viene salvato (solo in stato React del campo, svuotato dopo l'accesso); il token di sessione sta solo in `sessionStorage` (`piennolo-operator-session-v1`) e mai in `localStorage`; nessun log del token.

### 4.1 Rotazione credenziali Preview — prove (24 dicembre 2026)

Procedura in shell silenziosa (`set +x`), valori generati con `openssl rand -hex 32`, pipe a `vercel env add <NOME> preview --force --yes --no-sensitive`; verifica via `vercel env pull preview` in file temporaneo esterno, controllo formato 64 hex senza stampa, file rimosso.

| Voce | Esito | Evidenza |
|---|---|---|
| Rotazione `OPERATOR_ID`, `ADMIN_RESET_SECRET`, `OPERATOR_SESSION_SECRET` solo Preview | PASS | 3 comandi exit 0; pull Preview: `len=64 hex64=True is_y=False`; Production non modificata |
| Redeploy Preview (non produzione) | PASS | deployment `CA2GkmUVH4eSMwW6WbcJ2L3CRPsf`, GET `/api/orders` 200 |
| `DELETE /api/orders` senza credenziale → 401; vecchia `y` → 403; nuova admin → 200 | PASS | test suite precedente |
| Login PIN errato 401 / valido 200 con `operatorId` nuovo; C5 con vecchio segreto 403, senza token 401, con token nuovo 200 con `cancelledBy` nuovo | PASS | test suite precedente |
| Revoca/logout 200 `revoked: true`; C5 con token revocato 403; reset 200 | PASS | test suite precedente |
| Ricerca segreti repository/log | PASS | 0 occorrenze; nessun `.env*` tracciato; file temporanei rimossi |

### 4.2 Idempotenza `POST /api/orders` — comportamento

Comportamento adottato:

| Caso | Risposta |
|---|---|
| Chiave assente (né `Idempotency-Key` né `clientOrderId`) | Ordine creato; nessuna deduplicazione (documentato) |
| Chiave vuota o non valida (formato `^[A-Za-z0-9:_-]{1,100}$`) | 400 |
| Chiave nuova | 201, ordine creato |
| Stessa chiave, stesso payload (hash SHA-256 dei campi validati normalizzati) | 200, `replay: true`, stesso ordine |
| Stessa chiave, payload diverso | 409 |
| Due richieste simultanee con la stessa chiave | Una 201 e una 200 con lo stesso ordine; un solo ordine in lavagna |
| Due richieste simultanee con chiavi diverse | Due 201, ordini e codici distinti |
| Errore prima della persistenza | 500; nessun ordine e nessuna chiave salvati; il retry crea un solo ordine |
| Conflitto di versione esausto dopo i retry | 409 |
| Rate limit per IP superato con chiave nuova | 429 con header `Retry-After: 60` |
| Rate limit per IP superato ma chiave già registrata e stesso payload | 200, `replay: true`, stesso ordine; nessuna scrittura e contatore di creazione non incrementato |
| Rate limit per IP superato ma chiave già registrata con payload diverso | 409 |

Garanzie reali: su Redis il controllo della chiave di idempotenza, il confronto di versione e la scrittura di ordini, versione e voce di idempotenza (scadenza logica di 600 s dentro la mappa `idempotency` del blob; non una chiave Redis separata) avvengono in **un solo script Lua**, eseguito da Redis in modo atomico e non interrompibile da altre richieste. L'intero stato è un unico blob JSON sotto `<ordersKey>` scritto con una sola `SET`. Un errore di rete dopo l'invio dello script non può produrre una scrittura parziale: o l'intero script è applicato o nessuna modifica lo è; in caso di risposta persa, il retry con la stessa chiave riceve il replay dello stesso ordine. La chiave di idempotenza è `${"idem:orders:"}${chiave}` con valore JSON `{id, hash}`.

Limite residuo: con storage in memoria o su file (uso locale/sviluppo) l'atomicità vale nel singolo processo; tra più processi non è garantita. In Preview/Produzione il backend è Redis.

Nota 429 (chiusura Fase 2): il replay di una chiave già registrata viene verificato prima del rate limit di creazione (lettura di `readIdempotencyEntry`, nessuna scrittura). Le chiavi nuove restano limitate a 10 richieste/60 s per IP; il 429 include `Retry-After: 60`. Questo non consente bypass: una chiave sconosciuta non ottiene replay e consuma il contatore; una chiave nota ottiene solo l'ordine già committato (o 409 se il payload è diverso).

Test: `tests/unit/idempotency.test.ts` (11), `tests/unit/idempotency-failure.test.ts` (1), `tests/integration/redis-concurrency.test.ts` (3 test POST/rate limit su Redis reale + 3 test C5).

### 4.3 Concorrenza Redis e persistenza — comportamento

- **Comportamento precedente:** `serialize()` era una coda di Promise nel singolo processo; `readOrders` + `writeOrders` era una lettura-modifica-scrittura non atomica. Due istanze serverless concorrenti potevano leggere lo stesso elenco e l'ultima scrittura cancellava le modifiche dell'altra (aggiornamenti persi, es. due operatori su ordini diversi).
- **Problema:** nessuna garanzia tra istanze; codice duplicato in `nextCode`; cancellazione di modifiche concorrenti.
- **Soluzione adottata:** versione contenuta nel blob unico sotto `<ordersKey>` (non una chiave Redis separata). Ogni scrittura passa da `commitOrders(expectedVersion, ordini, idem?)`: su Redis uno script Lua verifica versione e chiave di idempotenza e scrive ordini, versione e (se presente) chiave di idempotenza in un'unica operazione. `updateOrders(mutator)` legge lo snapshot, esegue la mutazione (anche asincrona), tenta il commit; in caso di conflitto rilegge uno snapshot fresco e **riesegue** la mutazione, fino a 64 tentativi. PATCH, DELETE, reset demo e POST usano tutti questo percorso.
- **Comportamento in conflitto:** due operatori su ordini diversi: il secondo conflitto viene ritentato sulla versione nuova, entrambe le modifiche sopravvivono. Stessa risorsa: una transizione vince; l'altra rilegge lo stato aggiornato e riceve 409 se la seconda transizione non è più ammessa (es. due `bake` simultanei → 200 + 409; `bake` + `cancel`: se `cancel` arriva prima, `bake` → 409; se `bake` arriva prima, `cancel` è ammesso da IN COTTURA (C3) → 200 + 200; in entrambi i casi stato finale `cancelled` e nessuna perdita). Conflitto persistente oltre i tentativi: 409 "Lavagna occupata da un'altra modifica".
- **Limiti residui:** l'atomicità multi-istanza esiste solo con Redis; memoria/file restano serializzati nel singolo processo (sviluppo/test). Sotto forte contesa aumentano latenza e numero di retry. Lo script opera su una singola chiave/versione: la lavagna è un documento unico, quindi il livello di contesa cresce con il traffico.
- **Test:** `tests/unit/store-concurrency.test.ts` (4) e `tests/integration/redis-concurrency.test.ts` (12 totali su Redis reale: 9 concorrenza/idempotenza/rate limit + 3 C5).

### 4.4 Dipendenze npm — analisi e aggiornamenti

Report iniziale: 10 vulnerabilità (1 critical, 9 moderate, 0 high; 2 moderate anche con `--omit=dev`).

| Pacchetto | Versione iniziale | Tipo | Advisory | Aggiornato a | Esito |
|---|---|---|---|---|---|
| `next` | 16.4.2 (diretta) | produzione | Information disclosure via `unstable_cache` (GHSA-mfr8-8qww-v76h), moderate | 16.5.3 | Risolta |
| `eslint-config-next` | 16.4.2 (diretta dev) | dev | Porta `@typescript-eslint/*` vulnerabili | 16.5.3 | Risolta |
| `@typescript-eslint/*` | 8.72.0 (transitiva di eslint-config-next) | dev | 5 advisory moderate via `minimatch` (range ≤8.72.2) | 8.77.0 | Risolta |
| `minimatch` | 10.2.6 (transitiva di @typescript-eslint/typescript-estree) | dev | ReDoS via globparts (GHSA-g3hv-75wg-m249), moderate | 11.0.22 | Risolta |
| `cross-spawn` | 7.0.6 (transitiva di eslint) | dev | Command injection su Windows (GHSA-ghv9-86vm-4v8m), critical | 7.1.2 | Risolta |
| `semver` | 7.8.5 (transitiva) | dev | ReDoS nel parsing dei range (GHSA-rfgr-cjwv-66j6), moderate | 7.8.6 | Risolta |

Intervento: `npm install next@16.5.3 eslint-config-next@16.5.3` e `npm audit fix` **senza `--force`** e senza major non compatibili; nessun aggiornamento indiscriminato (React, Spline, Vitest, Playwright, Tailwind, TypeScript invariati). `package-lock.json` rigenerato (1 pacchetto aggiunto, 18 modificati). Compatibilità verificata in quella fase: `npm run lint` exit 0, `tsc --noEmit` exit 0, Vitest 107/107, build Next 16.5.3 exit 0, Playwright 24/24 (12 test × 2 viewport, suite di allora). Dopo l'intervento correttivo finale: Vitest 121/121, Playwright 36/36 (18 test × 2 viewport). Chiusura Fase 2 (25 dic 2026): Vitest 125/125 (unit 113 + Redis 12), Playwright 44/44 (22 test × 2 viewport).

Audit finale:

| Comando | Esito | Evidenza |
|---|---|---|
| `npm audit` | PASS | 0 vulnerabilità (info 0, low 0, moderate 0, high 0, critical 0) su 544 dipendenze; rieseguito il 25 dic 2026: exit 0 |
| `npm audit --omit=dev` | PASS | 0 vulnerabilità; rieseguito il 25 dic 2026: exit 0 |
| Workflow CI — configurazione | PASS (solo revisione statica) | File `.github/workflows/quality.yml` non modificato: mantiene audit produzione bloccante per gravità alta e audit completo informativo. Configurazione revisionata, non eseguita |
| Workflow CI — esecuzione GitHub Actions | NOT TESTED | Nessuna esecuzione effettiva: richiede push del branch, non autorizzato. Non dichiarare la CI superata |

Nessuna vulnerabilità residua nota: il rilievo #2 è chiuso. Non si è usato `--force`; nessuna configurazione CI è stata modificata per nascondere problemi.

### 4.5 C5 — interfaccia operatore

File: `src/components/piennolo/board-view.tsx`, `src/components/piennolo/piennolo-app.tsx`, `src/app/globals.css`.

- Accesso: campo PIN (`type=password`, mai salvato) e pulsante Accedi; `POST /api/operator/session`; token tenuto solo in `sessionStorage` con `operatorId` ed `expiresAt`; scadenza locale verificata prima dell'invio.
- Uso: il PATCH include `Authorization: Bearer <token>`; il body non contiene `cancelledBy` né `cancelAuthorized` (il server li ignora comunque).
- Cancellazione: tutte le colonne aprono un dialogo di conferma con motivo e spunta esplicita; in IN CONSEGNA il motivo è obbligatorio e il pulsante Conferma resta disabilitato senza motivo e senza spunta. Offline la cancellazione da IN CONSEGNA è bloccata con messaggio (nessuna autorizzazione locale).
- Logout: `DELETE /api/operator/session`, rimozione della sessione locale e ritorno al campo PIN.
- Errori: 401 e 403 mostrano un messaggio dedicato e rimuovono la sessione locale; 400, 404, 409 e 429 mostrano il messaggio del server nel dialogo e nel toast.
- `cancelledBy`: arriva solo dal campo `sub` del token verificato lato server.

Test: vedi §1 (`c5-auth`, E2E C5) e §6.

## 5. Release Manager — checklist, nota di rilascio, rollback

Checklist:

- [x] Branch dedicato `feat/fase2-macchina-stati-sicurezza-qa`
- [x] `npm run verify` verde in locale
- [ ] CI GitHub verde sul commit → NOT TESTED (branch non committato/pushato)
- [ ] Preview nuova build verificata → NOT TESTED (deploy non autorizzato)
- [x] Verifiche locali (chiusura Fase 2, 25 dic 2026): Vitest 125/125 (unit 113 + Redis 12), Playwright 44/44 (22 test × 2 viewport, di cui idempotency-client 10 test × 2 = 20 esecuzioni), Redis reale 12/12. Revisione precedente: Vitest 121/121 (unit 110 + Redis 11), Playwright 36/36, Redis reale 11/11; verifica iniziale: Vitest 107/107, Redis 8/8, Playwright 24/24
- [x] Security Audit: nessun rilievo Alta aperto; rilievo #8 (reset demo) aperto con mitigazione, rischio residuo documentato
- [x] Verbale con evidenze per ogni voce
- [x] Nota di rilascio pronta
- [x] Piano di rollback scritto
- [ ] Approvazione esplicita dell'utente (in attesa)
- [ ] Deploy Preview e smoke nuova build
- [ ] Deploy Produzione e smoke post-rilascio
- [ ] Riga in `docs/rilasci.md`

Nota di rilascio: macchina a stati ufficiale con azioni (`reschedule`, `moveToToday`, `bake`, `ready`, `dispatch`, `deliver`, `cancel`) e 409 sulle transizioni vietate; `orderMetrics` 14 proprietà con partizione esatta e `commissionSaved` intero; cancellazione tracciata e C5 con sessione operatore firmata, scadenza e revoca; interfaccia operatore completa (login PIN, motivo obbligatorio, conferma, logout, messaggi di errore); `POST` con rate limit, idempotenza atomica su Redis e 409 su payload diverso; lavagna con controllo ottimistico di versione e retry su Redis; `DELETE` protetto; reset demo separato, con protezione e token opzionale; colonna PRONTO e Sforna, Sposta a oggi/data, Cancella, badge SCADUTO; dipendenze aggiornate (Next 16.5.3) con `npm audit` a 0; Vitest + Playwright + workflow CI.

Piano di rollback: `vercel rollback` al deployment di produzione precedente approvato, oppure redeploy del commit precedente (`871ef2c`, Fase 1). Le modifiche sono solo sul branch, la produzione non è stata toccata.

---

## 6. Revisione indipendente — stato per ruolo

Nota: le voci seguenti sono evidenze tecniche raccolte da un unico agente; non valgono come certificazione indipendente. Il gate resta in attesa dell'ispezione dell'utente.

| Ruolo | Verifica richiesta | Esito | Evidenza |
|---|---|---|---|
| Test Engineer | Verifica tecnica dei test | PASS | Chiusura Fase 2: Vitest 125/125 (unit 113 + Redis 12), Playwright 44/44 (22 test × 2 viewport); test Redis su istanza reale, non in memoria. Revisione precedente: Vitest 121/121, Playwright 36/36, Redis 11/11; verifica iniziale: Vitest 107/107, Redis 8/8, Playwright 24/24 |
| Reality Checker | Flussi reali e casi limite in locale | PASS | Chiusura Fase 2: E2E C5 UI 2/2, suite completa 44/44 (22 test × 2 viewport), idempotenza client 20 esecuzioni (10 test × 2 viewport, inclusi 429, 4xx definitivo e refresh in attesa); casi limite (motivo mancante, conferma, logout, token scaduto) coperti. Revisione precedente: 36/36, idempotenza client 12 esecuzioni |
| Reality Checker | Flussi reali su Preview nuova build | NOT TESTED | Deploy non autorizzato |
| Security Auditor | Nuova revisione di sicurezza (segreti, endpoint, rate limit, autorizzazioni, dipendenze) | PASS con 2 rilievi aperti | Rilievi #3 (basso, accettato) e #8 (medio, mitigato, token non configurato) |
| Release Manager | Controllo perimetro e condizioni di rilascio | PASS sul perimetro; rilascio NOT TESTED | Perimetro: nessun commit, push, deploy, modifica env; CI (esecuzione) e Preview nuova NOT TESTED |

---

STOP: nessun commit, nessun push, nessun deploy (Preview o Production), nessuna modifica alle variabili d'ambiente o Production. Fase 2 **NON APPROVATA** in attesa dell'ispezione indipendente dell'utente.

## 7. Intervento correttivo finale (24 dicembre 2026)

Verifiche eseguite (24 dic 2026): `npm run verify` exit 0; Vitest 10 file 121/121; Playwright 36/36 (mobile 390 e desktop 1440); Redis reale 11/11; `npm audit` 0; `npm audit --omit=dev` 0. Deploy/commit/push non eseguiti (STOP).

Chiusura dei tre rilievi residui (25 dic 2026): `npm run verify` exit 0; Vitest 10 file **125/125** (unit 113 + Redis 12); Playwright **44/44** (22 test × 2 viewport); Redis reale 12/12; `npm audit` 0; `npm audit --omit=dev` 0. Dettagli in Rilievo A/E e §8.

### Rilievo A — Idempotenza stabile nel client

- **Problema iniziale:** `createOrder` in `src/components/piennolo/piennolo-app.tsx` generava un nuovo UUID a ogni invocazione; se il server creava l'ordine ma la risposta si perdeva, il tentativo successivo poteva creare un duplicato.
- **Modifica eseguita:** la chiave e il payload dell'operazione pendente sono ora persistiti in `sessionStorage` (`piennolo-pending-order-v1`) per sopravvivere al refresh. Su errore di rete, timeout, risposta ambigua (5xx) o rate limit (429) l'operazione resta pendente (stato esplicito «ordine in verifica») con la stessa chiave e lo stesso payload; non viene eseguito `saveLocal()` come fallback. Il retry riutilizza lo stesso payload e la stessa chiave. Dopo un successo definitivo o un errore definitivo gestito (4xx di validazione o conflitto), l'operazione pendente è eliminata. Un nuovo ordine, anche identico, riceve una nuova chiave. Se l'utente modifica il carrello con un'operazione pendente, la vecchia chiave non è riutilizzata: la precedente è conservata in `piennolo-pending-recovery-v1` e la nuova riceve una nuova chiave. Test E2E Playwright dedicati (`tests/e2e/idempotency-client.spec.ts`: 10 dichiarazioni `test()` × 2 viewport = 20 esecuzioni) coprono perdita di risposta, retry, refresh, nuovo ordine identico, modifica carrello, errore di rete, 5xx, 429 con `Retry-After`, 429 ripetuti, 4xx definitivo e refresh durante l'attesa.
- **File coinvolti:** `src/components/piennolo/piennolo-app.tsx`.
- **Test specifici:** `tests/unit/idempotency.test.ts` (11) e `tests/integration/redis-concurrency.test.ts` (3 test POST/rate limit su Redis reale) coprono replay/retry/un solo ordine lato server; `tests/e2e/idempotency-client.spec.ts` (10 dichiarazioni `test()` × 2 viewport = 20 esecuzioni) copre perdita di risposta, retry, refresh, nuovo ordine identico, modifica carrello, errore di rete, 5xx, 429 con e senza `Retry-After`, 4xx definitivo e refresh durante l'attesa del 429.
- **Evidenze:** Vitest 125/125; Playwright 44/44 (idempotency-client: 20 esecuzioni PASS); build exit 0.
- **Esito:** PASS (logica client e test E2E dedicati, inclusa la perdita di risposta); la parte server è coperta da test.
- **Rischio residuo:** se l'utente modifica il carrello tra un tentativo fallito e il successivo, la chiave cambia (nuova operazione) e il retry non deduplica; comportamento atteso.

### Rilievo B — Sicurezza delle scritture Redis in caso di errore Lua

- **Problema iniziale:** gli script Lua sono atomici rispetto all'interleaving ma non garantiscono rollback delle scritture già effettuate se un comando successivo genera un errore; un test che simula il fallimento di `eval` prima dell'esecuzione non copre il failure mode reale.
- **Modifica eseguita:** consolidamento dello stato correlato (ordini, versione, mappa idempotenza) in un **unico blob JSON** sotto `ordersKey()`, scritto con una sola `SET` atomica dentro lo script Lua. Il commit non scrive più chiavi separate per ordini/versione/idempotenza. `commitOrders` accetta anche `revokeKey` per il controllo atomico della revoca C5. `CommitResult` esteso con `revoked`.
- **File coinvolti:** `src/lib/store.ts`, `src/app/api/orders/route.ts`.
- **Test specifici:** `tests/unit/store-concurrency.test.ts` (4), `tests/unit/idempotency.test.ts` (11), `tests/unit/idempotency-failure.test.ts` (1), `tests/integration/redis-concurrency.test.ts` (12).
- **Evidenze:** Vitest 125/125; Redis reale 12/12; `npm run verify` exit 0.
- **Esito:** PASS (progettazione single-operation) + NOT TESTED per un fault-injection sintetico durante il commit su Redis reale (il mock di `commitOrders` non intercetta le chiamate interne allo stesso modulo; la protezione deriva dalla single `SET`).
- **Rischio residuo:** un errore di rete dopo l'invio dello script non produce scritture parziali (o tutto il blob è scritto o nulla); memoria/file restano single-process.

### Rilievo C — Revoca token C5 e cancellazione concorrente

- **Problema iniziale:** la verifica della revoca del token e il commit della cancellazione erano operazioni separate; una richiesta poteva superare il controllo del token, subire una revoca tramite logout e completare comunque la cancellazione.
- **Modifica eseguita:** il `revokeKey` (`op:revoked:<jti>`) viene passato a `commitOrders`/`updateOrders` e verificato dentro lo stesso script Lua atomico, immediatamente prima della scrittura; se il token risulta revocato il commit è rifiutato (`revoked: true`) e il server risponde 403 senza scrivere. Il controllo rapido pre-commit resta per risposta immediata.
- **File coinvolti:** `src/lib/store.ts`, `src/app/api/orders/route.ts`.
- **Test specifici:** `tests/unit/c5-auth.test.ts` (13: 11 + 2 nuovi: token revocato non autorizza il commit; race concorrente cancellazione/logout) e `tests/integration/redis-concurrency.test.ts` (3 test C5 su Redis reale: Scenario 1, Scenario 2, scenario concorrente con `Promise.all`). Nella chiusura Fase 2 il test «Scenario deterministico concorrente: revoca durante commit (interleaving)» è stato rinominato «Scenario concorrente (`Promise.all`): revoca e cancellazione in parallelo → nessuna cancellazione dopo revoca completata»: usava `Promise.all` senza sincronizzazione esplicita, quindi è un test di race concorrente, non un interleaving deterministico. I due scenari sequenziali sono invariati. Il test verifica anche che, dopo revoca completata, una successiva cancellazione con lo stesso token riceva 403 e l'ordine resti `delivering`.
- **Evidenze:** Vitest 125/125; Redis reale 12/12.
- **Esito:** PASS (memoria e Redis reale: Scenario 1, Scenario 2 e scenario concorrente `Promise.all`; stesso script Lua). La proprietà «nessuna cancellazione committata dopo una revoca già completata» è verificata in modo deterministico dallo Scenario 1 (revoca prima del commit → 403) e dal controllo finale del test concorrente; l'ordine relativo tra commit e revoca nella race non è controllato da un clock o da un hook.
- **Semantica temporale della revoca:** la revoca non è retroattiva. Una richiesta già autorizzata e committata prima della revoca non viene annullata; la revoca impedisce solo i commit successivi. Il token resta valido fino alla scadenza naturale per le letture, ma non per nuove scritture C5.
- **Rischio residuo:** finestra tra il controllo pre-commit e il commit coperta dal controllo atomico in Lua; nessun commit dopo revoca.

### Rilievo D — Protezione fail-closed dell'endpoint demo reset

- **Problema iniziale:** `DEMO_RESET_TOKEN` non configurato in Preview; una richiesta senza `Origin` poteva superare il controllo previsto.
- **Modifica eseguita:** `src/app/api/demo/reset/route.ts` riscritto: in Preview senza token il reset è disabilitato (403); in Production disabilitato; senza token in Preview/Production extraProtection restituisce 403; con token configurato il token è verificato server-side e, in Preview/Production, è richiesto anche un `Origin` della stessa origine; un token valido senza `Origin` è rifiutato (403); `Origin` assente, malformato o esterno è rifiutato; in locale/dev la richiesta è consentita senza `Origin` (pulsante demo same-origin) e, se `Origin` è presente, viene validato. `Origin` resta protezione aggiuntiva, mai sostituto dell'autenticazione.
- **File coinvolti:** `src/app/api/demo/reset/route.ts`, `tests/unit/security.test.ts`.
- **Test specifici:** `tests/unit/security.test.ts` (16: 7 + 9 nuovi fail-closed: Preview senza/con token, token assente/errato/valido, senza Origin, Production, locale/dev).
- **Evidenze:** Vitest 125/125; Playwright 44/44.
- **Esito:** PASS (locale) + NOT TESTED su Preview reale (deploy non autorizzato; env non modificata).
- **Rischio residuo:** il token non è stato configurato in Preview (operazione che richiede autorizzazione separata); il reset resta disabilitato in Preview finché non viene configurato.

### Rilievo E — HTTP 429 e idempotenza client (chiusura 25 dicembre 2026)

- **Problema:** un 429 sul POST veniva trattato come 4xx definitivo e cancellava l'operazione pendente; il replay di una chiave già registrata poteva essere bloccato dal rate limit.
- **Modifica client (`src/components/piennolo/piennolo-app.tsx`):** il 429 è classificato come errore temporaneo: l'operazione pendente resta in `sessionStorage` e in memoria con la stessa chiave e lo stesso payload. Il client legge `Retry-After` (secondi o data HTTP) e mostra «Troppe richieste. Riprova tra N secondi: l'ordine resta in verifica.»; senza header mostra «Troppe richieste. Riprova tra poco: l'ordine resta in verifica.». Il pulsante «Riprova invio» e l'invio del form restano disponibili. Restano temporanei anche errore di rete e 5xx. I 4xx di validazione o conflitto (400/401/403/404/409) chiudono l'operazione e eliminano la chiave pendente. Su esito ambiguo la chiave non viene mai cancellata o rigenerata.
- **Modifica server (`src/app/api/orders/route.ts`, `src/lib/store.ts`):** prima del rate limit, se la `Idempotency-Key` corrisponde a una voce ancora valida, il server restituisce il replay (200, stesso ordine) o il conflitto di payload (409), senza scritture e senza incrementare il contatore di creazione. Le chiavi nuove restano soggette a 10 richieste/60 s per IP; il 429 include l'header `Retry-After: 60`. La verifica non permette bypass: una chiave sconosciuta non ottiene replay e consuma il contatore; una chiave nota restituisce solo l'ordine già committato. La deduplicazione atomica nel commit resta invariata.
- **File coinvolti:** `src/components/piennolo/piennolo-app.tsx`, `src/app/api/orders/route.ts`, `src/lib/store.ts`; test `tests/unit/idempotency.test.ts`, `tests/integration/redis-concurrency.test.ts`, `tests/e2e/idempotency-client.spec.ts`.
- **Test aggiunti:** 3 test API in memoria (replay sotto rate limit, 429 con `Retry-After` per chiave nuova, 409 con payload diverso sotto rate limit), 1 test su Redis reale, 4 test E2E (risposta persa + 429 + retry con stessa chiave; 429 ripetuti senza perdita; 4xx definitivo; refresh durante l'attesa del 429) × 2 viewport.
- **Evidenze:** `npm run verify` exit 0; Vitest 125/125; Playwright 44/44; Redis reale 12/12.
- **Esito:** PASS (locale, memoria e Redis reale). La verifica su Preview nuova resta NOT TESTED (deploy non autorizzato).
- **Rischio residuo:** il rate limit è per IP da `x-forwarded-for` (rilievo #3 già accettato); il retry è manuale, non automatico; il client non mostra un conto alla rovescia, solo il messaggio con i secondi di `Retry-After`.

## 8. Stato finale

- Fase 2: NON APPROVATA (in attesa di revisione e autorizzazione esplicita).
- Git: branch `feat/fase2-macchina-stati-sicurezza-qa`, nessun commit/push/merge/deploy eseguito.
- Chiusura rilievi residui (25 dic 2026): Rilievo 429/idempotenza PASS (locale, memoria e Redis reale); Rilievo C5 test/verbale PASS (test rinominato, scenari sequenziali invariati); Rilievo verbale CI PASS (configurazione revisionata, esecuzione GitHub Actions NOT TESTED).
- Verifiche: `npm run verify` exit 0; Vitest 125/125 (10 file: unit 113 + Redis 12); Playwright 44/44 (22 dichiarazioni `test()` × 2 viewport: mobile 390 e desktop 1440; idempotency-client 10 test × 2 = 20 esecuzioni); Redis reale 12/12; `npm audit` 0; `npm audit --omit=dev` 0.
- Preview nuova build: NOT TESTED. Esecuzione GitHub Actions: NOT TESTED (in attesa di push autorizzato). Fault injection della singola `SET` su Redis reale: NOT TESTED.
- Pacchetto: `/tmp/verifica-fase2-chiusura.txt` (generato). Revisione precedente: `/tmp/verifica-fase2-approvazione-finale.txt`.
