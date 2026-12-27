# Verbale di verifica Fase 2 — Preview e intervento correttivo

Data: 25 dicembre 2026 (Europe/Rome) — verbale di chiusura Fase 2; aggiornato il 26 dicembre 2026 per il commit R5–R10 `68162f1`, la CI run `51950201744`, la verifica funzionale della Preview `dpl_9gQvhuQqDzQSNvAq4WYch61wH9EV` (§12) e la seconda verifica Preview R4–R7 (§12.5); aggiornato il 27 dicembre 2026 per l'esito R6 (token scaduto e `iat` futuro) e il riallineamento documentale (§12.5).
Branch: `feat/fase2-macchina-stati-sicurezza-qa` — pushato su GitHub; HEAD remoto `origin/feat/fase2-macchina-stati-sicurezza-qa` = `68162f1f8962ed8ecf4109dbbc15b633ae8fc03e` (`fix: complete Fase 2 audit findings R5-R10`); HEAD locale `15806b7a141ad2c7adb26338c97b762b699f31b1` (`docs: update Fase 2 final Preview verification`, non pushato). Commit documentali locali non pushati: `75bee4ac49c00fc12797d3f579ae8fb32909e10c` (`docs: finalize Fase 2 Preview verification record`) e `15806b7a141ad2c7adb26338c97b762b699f31b1`. Il presente aggiornamento R6 del 27 dicembre 2026 è nel working tree e non è committato. Commit precedenti inclusi: `961ffa3b09985b2b33405873ebb2bc9e4e845be9` (`docs: correct Fase 2 CI verification record`), `1d459dd33c4f1693b6cad947f097bfb09f4da81d` (correzioni R1–R4), `6d66fbd` (artefatto della prima Preview), `aaec2767ad8521b69215214fb25a7684602abb69`, `c881628`
CI GitHub Actions: workflow `Qualità`, run `51950201744` **completed/success** su `68162f1` (`quality`, `redis-integration`, `e2e` tutti SUCCESS; step bloccante Redis «15 passed, 0 skipped, 0 failed»). Cronologia verificata su GitHub: run #7 SUCCESS su `961ffa3`; run #6 SUCCESS su `1d459dd` (14 test Redis); run #5 SUCCESS su `aaec276`; run #4 SUCCESS su `c881628`. Il HEAD locale `15806b7` e il presente aggiornamento sono solo documentali, non pushati e non coperti da una nuova run CI.
Preview Vercel (non produzione) verificata per `68162f1`: https://785451ef94dfc648f9afb6817434004365fd9eab5c18694c-5ia4alomb.vercel.app (deployment `dpl_9gQvhuQqDzQSNvAq4WYch61wH9EV`, target Preview, stato `READY`, creato il 26 dicembre 2026; metadati Git del deployment vuoti perché l'integrazione Git del progetto non è collegata; sorgente: clone pulita al commit `68162f1`). La Preview precedente `dpl_DF7xvkRuyDHBtk2EwbxNyeeV9hvP` (`amv2b5zqx`) corrisponde all'artefatto `6d66fbd` ed è storica.
Verifica funzionale sulla Preview del 26 dicembre 2026 (§12): R1–R10 **PASS**; R3 **PASS (CI)** (esito della CI run `51950201744`, non test funzionale Preview); R2 (documentazione) riallineato il 27 dicembre 2026. **R6 PASS** su Preview: token scaduto (HTTP 401 «Credenziale scaduta.») e `iat` futuro (C1 200 `revoked=true`; C2 401; T 403 «Credenziale non valida.» con `iat = now + 600` ed `exp` già scaduto). Le verifiche R4, R5 e R7 sono state completate nella seconda sessione Preview del 26 dicembre 2026 con PIN operatore fornito dall'utente tramite input nascosto, non stampato né salvato (§12.5). I test CI, unitari e Redis restano distinti dai test funzionali eseguiti su Preview.
Ambiente Preview: Redis dedicato `piennolo:orders:test`; `DEMO_RESET_TOKEN` configurato solo in Preview. Production: **invariata** (deployment attivo `dpl_AtbHe1XaeMw81QPY9jKEMqWKVtq1`, 24 dicembre 2026); nessun deploy Production, nessun merge, nessuna modifica alle variabili d'ambiente o ai dati Production.
Stato: Fase 2 **NON APPROVATA**; giudizio complessivo **NO-GO** in attesa della revisione indipendente finale (Reality Checker/Security Auditor) e dell'approvazione esplicita dell'utente. R1–R10 sono **PASS**; R6 è **PASS** su Preview e non resta alcun blocker tecnico aperto noto. Nessuna PR, merge, deploy Production o promozione.

> Aggiornamento del 27 dicembre 2026 (sessione di audit della demo Piennolo e correzioni): vedi §13. Le righe precedenti di questa intestazione descrivono lo stato documentale al commit `29339ab` e restano come storia. Stato corrente: branch `feat/fase2-macchina-stati-sicurezza-qa`; correzioni nel commit `59ec699bd3c9919d5b20e3f0b205777e8ddbe7a3`; CI run `52113294461` verde su `59ec699` e run `52114423255` verde su `daa24a3801e34f72b2b15603a79f1a1fa1a01e97` (solo documentazione); nuova Preview `dpl_9dZxeiVT12qNT7WqVqDfsST12dZj`; nessun merge e nessun deploy Production eseguiti.

> Nota di processo: le verifiche sotto sono state eseguite dallo stesso agente che ha coordinato le correzioni. Non sono una certificazione indipendente. La revisione indipendente (Reality Checker e Security Auditor su Preview, release gate) resta in attesa dell'ispezione dell'utente.

## 0. Riepilogo intervento correttivo (24 dicembre 2026)

Rilievi dell'ispezione e correzioni:

| # | Area | Gravità | Esito | Sintesi |
|---|---|---|---|---|
| 5 | C5 nell'interfaccia | Media | PASS (locale e Preview) | Flusso operatore completo in UI: PIN, token server, Cancella in IN CONSEGNA, motivo obbligatorio, conferma, logout, messaggi 400/401/403/409. Smoke UI Preview 6/6 |
| 6 | Idempotenza POST non atomica | Alta | PASS | Script Lua atomico: chiave idempotenza + ordine + versione in un'unica operazione; semantica di chiave assente/vuota/ripetuta/payload diverso definita |
| 7 | Concorrenza Redis e aggiornamenti persi | Alta | PASS | Controllo ottimistico di versione con CAS Lua e retry; test su Redis reale |
| 8 | Vulnerabilità npm (dev e produzione) | Media | PASS | Aggiornati Next 16.5.3, eslint-config-next 16.5.3 e dipendenze transitive; `npm audit` completo 0 vulnerabilità |
| 9 | Reset demo azzerabile dall'esterno | Media | PASS (Preview) | `DEMO_RESET_TOKEN` generato con `openssl rand -hex 32` e configurato solo in Preview (64 hex verificati); `Origin` obbligatoria in Preview. Su Preview: token assente 401, errato 403, valido senza Origin 403, Origin esterno/`null` 403, valido con stessa origine 200 |
| 10 | Fallback impliciti del segreto sessione | Media | PASS | `operatorSecret()` usa solo `OPERATOR_SESSION_SECRET`; se manca: login 503, verifica 403 |
| 11 | `x-forwarded-for` per rate limit | Bassa | **RISCHIO ACCETTATO** | Su Vercel Preview l'header è impostato dalla piattaforma: 11 richieste con `x-forwarded-for` falsificati diversi → 10×201 e 11ª 429 con `Retry-After: 60`. In self-hosting serve un proxy attendibile + politica di estrazione IP (vedi `docs/qualita-e-rilascio.md` §5). Rischio accettato, non eliminato |

## 1. Test Engineer — esiti comandi

Ambiente: Node 24.22.0, macOS; Redis Upstash da `.env.local` (usato in `tests/integration/redis-concurrency.test.ts` con chiave dedicata `vitest:orders:<random>` e in `tests/integration/redis-fault-injection.test.ts` con namespace `vitest:fault:<random>`, mai la chiave della Preview `piennolo:orders:test` né le chiavi applicative).

| Voce | Esito | Evidenza |
|---|---|---|
| `npm run lint` | PASS | exit 0, nessun errore |
| `npx tsc --noEmit` | PASS | exit 0 |
| `npm run test` (Vitest unit + integrazione) | PASS | Allineamento finale dopo R1 e R4 (25 dic 2026): **132 test unitari passati** (store in memoria); i test di integrazione Redis sono contati a parte (14, vedi righe Redis). Storico: chiusura definitiva 127 (unit 113 + Redis 14), poi 125 (unit 113 + Redis 12), poi 121 (unit 110 + Redis 11), poi 107 (unit 99 + Redis 8). Conteggi R1/R4 dichiarati dall'autore e non rieseguiti in questa attività documentale |
| `npm run build` | PASS | exit 0; build con Next 16.5.3; route `/`, `/api/demo/reset`, `/api/operator/session`, `/api/orders` |
| `npm run verify` (lint + tsc + test + build) | PASS | exit 0 |
| Riesecuzione di verifica (25 dic 2026, chiusura locale R1+R2+R4) | PASS | Comandi eseguiti uno dopo l'altro sul working tree: `npm run lint` exit 0; `npx tsc --noEmit` exit 0; `npm run test` 11 file passati e 2 saltati, **132 test passati e 14 saltati** (i 14 test Redis sono saltati perché in questa macchina non è configurato `.env.local`: restano quelli dichiarati dall'autore sulla run con `redis-memory-server`); `npm run build` exit 0; `npx playwright test` **64 passati** in 2.0 min; `git diff --check` exit 0 |
| `npx playwright test` (E2E locale) | PASS | Allineamento finale dopo R1 e R4 (25 dic 2026): **64 esecuzioni Playwright passate** (32 dichiarazioni `test()` × 2 viewport: mobile 390, desktop 1440), inclusi i nuovi scenari R1 (logout/cache) e il polling tardivo R4. Storico: 44/44 (22 × 2), 36/36 (18 × 2). Conteggio dichiarato dall'autore e non rieseguito in questa attività documentale |
| Test unitari/API preesistenti | PASS | 68/68 invariati |
| Nuovi test E2E idempotenza client (`tests/e2e/idempotency-client.spec.ts`) | PASS | Chiusura Fase 2: 10 dichiarazioni `test()` × 2 viewport = 20 esecuzioni: risposta persa + retry, refresh + retry, nuovo ordine identico, modifica carrello, errore rete, errore 5xx, risposta persa + 429 + retry con stessa chiave, 429 ripetuti senza perdita dell'operazione, 4xx definitivo che chiude l'operazione, refresh durante l'attesa del 429. Revisione precedente: 6 test × 2 = 12 esecuzioni |
| Nuovi test C5 (`tests/unit/c5-auth.test.ts`) | PASS | 13 test (11 + 2 nuovi): login ok/errato, PIN errato 401, rate limit 429, logout/revoca, motivo mancante 400, token contraffatto/altro segreto 403, token scaduto 401, spoofing body ignorato, segreti mancanti 503/403, altre cancellazioni invariate; i 2 nuovi: token revocato non autorizza il commit, interleaving cancellazione/logout |
| Nuovi test idempotenza (`tests/unit/idempotency.test.ts`) | PASS | 11 test (8 + 3 su rate limit/replay): due POST simultanei stessa chiave → 201+200 stesso ordine; chiavi diverse → due ordini e codici distinti; payload diverso → 409; chiave mancante; chiave vuota/lunga/invalida → 400; `clientOrderId`; 6 richieste concorrenti miste senza duplicati; i 3 nuovi: replay con la stessa chiave sotto rate limit raggiunto → 200 stesso ordine e nessun duplicato; chiave nuova sotto rate limit raggiunto → 429 con header `Retry-After: 60` e nessuna scrittura; stessa chiave con payload diverso sotto rate limit → 409 |
| Nuovo test errore persistenza (`tests/unit/idempotency-failure.test.ts`) | PASS | 1 test: errore → 500 senza ordine né chiave; retry → 201; replay → 200; un solo ordine |
| Nuovi test concorrenza store (`tests/unit/store-concurrency.test.ts`) | PASS | 4 test: 20 aggiornamenti simultanei di ordini diversi senza perdite; stesso ordine uno vince; conflitto di versione rifiutato; commit idempotente in replay |
| Nuovi test sicurezza (`tests/unit/security.test.ts`) | PASS | 16 test (7 + 9 nuovi fail-closed): reset in produzione 403, `DISABLE_DEMO_RESET` 403, `DEMO_RESET_TOKEN` 401/403/200, Origin esterno 403 / stessa origine 200, rate limit reset 429, credenziali admin 401/403/segreto mancante 403, Bearer valido 200; i 9 nuovi: Preview senza token 403, token assente 401, errato 403, valido senza Origin 403, valido con Origin 200, senza Origin e senza token 403, Production 403, locale senza Origin 200, locale stessa origine 200 |
| Fault injection Redis reale (`tests/integration/redis-fault-injection.test.ts`) | PASS | 2 test su Redis reale con proxy HTTP locale verso Upstash: (1) SET fallita nel commit → 500, blob invariato (ordini, versione 1, mappa idempotenza), retry stessa chiave 201, replay 200, un solo ordine, operazione successiva 201; (2) 3 cicli ripetuti di SET fallita con stato sempre invariato e operazione valida successiva. Dettagli e punto di iniezione in §4.6 |
| Test integrazione Redis reale (`tests/integration/redis-concurrency.test.ts`) | PASS | **15 test Redis in totale** al commit `68162f1` (`redis-concurrency` 13 + `redis-fault-injection` 2; erano 14 fino a `961ffa3`: `redis-concurrency` 12 + `redis-fault-injection` 2), eseguiti su Redis reale avviato con `redis-memory-server` e raggiunto tramite un bridge HTTP temporaneo locale che traduce le chiamate REST in comandi Redis. Questo ambiente non è `hiett/serverless-redis-http`. L'equivalenza con l'infrastruttura SRH ufficiale della CI è ora **verificata** dalla run #6: il job `redis-integration` è SUCCESS con lo step bloccante «14 passed, 0 skipped, 0 failed». Storico della riga: **12 test** = 9 test di concorrenza/idempotenza/rate limit + 3 test C5. Revisione precedente: 11 test = 8 test di concorrenza/idempotenza + 3 test C5. Concorrenza/idempotenza: ping; 15 aggiornamenti simultanei senza perdite; conflitto di versione; due POST simultanei stessa chiave → un solo ordine e 200+201, payload diverso 409; due chiavi diverse → due ordini; rate limit raggiunto su Redis → replay con la stessa chiave 200 e un solo ordine, chiave nuova 429 con `Retry-After: 60`; PATCH simultanei su ordini diversi entrambi salvati; PATCH simultanei stesso ordine → 200+409; bake+cancel concorrenti → 200+200 (bake poi cancel, C3) oppure 200+409 (cancel poi bake), stato finale sempre `cancelled` e nessuna perdita. C5: Scenario 1 revoca prima del commit → 403 e ordine resta `delivering`; Scenario 2 commit prima della revoca → 200 e successive 403; scenario concorrente (`Promise.all`, non interleaving deterministico) → 200 o 403, stato coerente, e dopo revoca completata nessuna cancellazione viene committata con lo stesso token. **CI run `51950201744` (26 dic 2026):** job `redis-integration` SUCCESS con lo step bloccante «15 passed, 0 skipped, 0 failed» su Redis reale + SRH; il test Redis aggiunto da R9 è il test della nuova istanza della route. Verifica precedente: 8 test |
| Smoke UI Playwright sulla Preview nuova | PASS | 6/6 esecuzioni = 3 test × 2 viewport (mobile 390, desktop 1440) contro `https://785451ef94dfc648f9afb6817434004365fd9eab5c18694c-amv2b5zqx.vercel.app`: apertura lavagna e creazione ordine con console pulita e nessuna richiesta API inattesa; retry dopo risposta persa, dopo 429 con `Retry-After` e dopo errore di rete senza duplicati; C5 in interfaccia (PIN errato/corretto, motivo obbligatorio, conferma, logout). Durata 40.9 s. I test completi locali restano 44/44 |
| CI GitHub `quality.yml` | PASS su HEAD `68162f1` (run `51950201744`) | Run `51950201744` completed/success su `68162f1` (`quality`, `redis-integration`, `e2e` SUCCESS; Redis «15 passed, 0 skipped, 0 failed»). Storico: run #7 SUCCESS su `961ffa3`, run #6 SUCCESS su `1d459dd` (con R1, R2 e R4), run #5 SUCCESS su `aaec276`, run #4 SUCCESS su `c881628` |

## 2. API smoke sulla Preview

Preview verificata: `https://785451ef94dfc648f9afb6817434004365fd9eab5c18694c-amv2b5zqx.vercel.app` (deployment `dpl_DF7xvkRuyDHBtk2EwbxNyeeV9hvP`, target Preview, Redis `piennolo:orders:test`, `DEMO_RESET_TOKEN` presente solo in Preview).

| Voce | Esito | Evidenza |
|---|---|---|
| Smoke API su nuova build in Preview | PASS | 8/8 check: GET lavagna 200; reset demo 200 (4 ordini); creazione 201 + replay 200 stessa chiave + un solo ordine + persistenza Redis; transizioni vietate/stato arbitrario 409; bake→ready→dispatch 200 con `etaAt`; prenotato futuro→`moveToToday` 200 `confirmed` con data oggi Europe/Rome e nessuna cottura; C5 PIN errato 401, login 200, senza motivo 400, senza token 401, con token 200 e `cancelledBy`/`cancelledFrom`/`cancelledAt`/`cancelReason`; logout/revoca 200, token revocato 403 con ordine fermo in `delivering`; reset finale 200 e persistenza coerente |
| Verifica UI su Preview (C5, sessione operatore) | PASS | Smoke Playwright 6/6 (3 test × 2 viewport): apertura lavagna e creazione ordine con console pulita, nessun `pageerror` e nessuna richiesta API inattesa; retry risposta persa + 429 (`Riprova tra 5 secondi`) + replay stessa chiave; retry errore di rete; C5 UI con PIN, motivo obbligatorio, conferma, logout; verifica server dei campi C5 |
| Reset demo su Preview: token assente / errato / valido, Origin | PASS | Token assente + Origin → 401; token errato → 403; token valido senza Origin → 403; token valido + Origin esterno → 403; token valido + `Origin: null` → 403; token valido + stessa origine → 200 con 4 ordini |
| Rate limit IP su Preview | PASS (RISCHIO ACCETTATO) | 11 richieste valide con `x-forwarded-for` falsificati diversi → 10×201 e 11ª 429 con `Retry-After: 60`; chiave nuova sotto limite → 429 `Retry-After: 60`; replay stessa chiave → 200 `replay: true` stesso ordine; stessa chiave payload diverso → 409. Vercel ignora l'header falsificato del client |
| Errori Console e richieste API inattese | PASS | Test UI Preview: `consoleErrors=[]`, `pageErrors=[]`, richieste API osservate solo `GET /api/orders` e `POST /api/orders` nel flusso di creazione; nessun overflow orizzontale a 390 px |

## 3. Reality Checker — checklist (voci critiche)

| Voce | Esito | Evidenza |
|---|---|---|
| Flusso cliente oggi: apertura senza login, minimo 10 €, consegna 2 €, fasce sature, invio, codice, WhatsApp | PASS (locale e Preview) | E2E `customer-order` (2 test × 2 viewport); Preview: smoke UI 6/6 (apertura, creazione ordine, mobile 390 e desktop 1440) + smoke API 8/8 |
| Prenotazione futura in PRENOTATI, fuori da lavagna oggi | PASS (locale) | E2E `scheduled-flow` |
| Sposta a oggi → Da Preparare senza cottura; Inforna manuale; Sposta data | PASS (locale) | E2E `scheduled-flow` |
| PRONTO, IN CONSEGNA, CONSEGNATO; `etaAt` invariato; `deliveredAt` registrato | PASS (locale) | E2E `board-flow` + test API |
| Transizioni vietate: 409 API, nessun pulsante non valido in UI | PASS (locale) | E2E `board-flow` |
| Cancellazione tracciata; C5 rifiutata senza autorizzazione | PASS (locale) | Test API `c5-auth`, `api-orders`; E2E C5 UI |
| **C5 in interfaccia: login PIN, motivo obbligatorio, conferma esplicita, logout** | PASS (locale e Preview) | E2E `board-flow` "C5 in interfaccia…" su 390 px e 1440 px; smoke UI Preview (mobile 390 e desktop 1440) con PIN errato/corretto, identità operatore, token non in `localStorage`, Conferma disabilitata senza motivo/spunta, motivo + conferma, verifica server `cancelledBy`/`cancelledFrom`/`cancelReason`, logout; smoke API Preview: PIN errato 401, login 200, motivo mancante 400, senza token 401, token valido 200, logout 200, token revocato 403 |
| Pulsanti Cancella nelle altre colonne: conferma esplicita, nessun invio silenzioso di motivo vuoto | PASS (locale) | Tutte le colonne aprono lo stesso dialogo con conferma; motivo facoltativo solo per C1–C4 (contratto); E2E `scheduled-flow` aggiornato |
| Errori UI 400/401/403/409 | PASS (locale) | `piennolo-app.tsx`: 401/403 → messaggio dedicato e sessione locale rimossa; 400/404/409/429 → messaggio del server in toast e nel dialogo; offline C5 bloccata con messaggio |
| Reset demo: 3 ordini di oggi + 1 prenotato | PASS (locale e Preview) | E2E `board-flow`; test security; Preview: reset con token e stessa origine 200 con 4 ordini; token assente 401, errato 403, senza Origin 403, Origin esterno/`null` 403 |
| Personalizzazione URL: nessun residuo, barra nascosta, 390px, console vuota | PASS (locale) | E2E `brand-url` |
| Fuso e mezzanotte | PASS | Test unitari `order-metrics` |
| Persistenza tra ricariche (Redis) e API non disponibile | PASS (locale e Preview) | Test integrazione Redis; fallback locale E2E; Preview: ordine creato 201, replay 200, GET successiva lo restituisce (Redis `piennolo:orders:test`) |
| Contatori coerenti (14 proprietà, partizione, `commissionSaved` intero) | PASS | Test unitari `order-metrics` |

## 4. Security Auditor — rilievi

| # | Severità | Ambito | Rilievo | Prova / esito intervento | Stato |
|---|---|---|---|---|---|
| 1 | Media | Env Preview | Credenziali Preview segnaposto `y` per bug CLI Vercel | Rotazione eseguita il 24 dic (vedi §4.1); vecchie credenziali rifiutate; nessun valore in repository/log | Chiuso su Preview (Production non toccata) |
| 2 | Bassa | Dipendenze | `npm audit` segnalava high/critical dev e moderate produzione | Aggiornamenti mirati (vedi §4.4). `npm audit`: 10 → **0 vulnerabilità**; `npm audit --omit=dev`: 0 | Chiuso |
| 3 | Bassa | Rate limit | `x-forwarded-for` usato per l'IP | Su Vercel l'header è impostato dalla piattaforma (verificato su Preview: header falsificati ignorati, 11ª richiesta 429 `Retry-After: 60`); in self-hosting l'header è controllabile dal client: serve un reverse proxy attendibile che sovrascriva l'header e una politica esplicita di estrazione IP (vedi `docs/qualita-e-rilascio.md` §5 e §4.6) | **RISCHIO ACCETTATO** (non eliminato; basso) |
| 4 | Info | Contratto API | Introdotto HTTP 429 per rate limit | Formalizzato in `docs/qualita-e-rilascio.md` §3.2 e `.cursor/rules/engineering-software-architect.mdc`: `200/201, 400, 401/403, 404, 409, 429 per rate limiting superato`; nota sul 422 invariata | Chiuso / Formalizzato |
| 5 | Media | UI C5 | Cancellazione da IN CONSEGNA non completabile dall'interfaccia | UI operatore in `board-view.tsx`/`piennolo-app.tsx`, test `c5-auth` (11) + E2E (2) | Chiuso (verifica locale) |
| 6 | Alta | `POST /api/orders` | Controllo idempotenza e creazione non atomici → possibili duplicati | Script Lua atomico + test concorrenti unit e Redis reale (vedi §4.2) | Chiuso |
| 7 | Alta | `src/lib/store.ts` | Serializzazione solo in memoria → aggiornamenti persi tra istanze serverless | CAS su versione con Lua, retry e test Redis reale (vedi §4.3) | Chiuso |
| 8 | Media | Reset demo | Chiunque poteva azzerare la Preview entro il rate limit | Rate limit + controllo `Origin` + `DEMO_RESET_TOKEN` configurato solo in Preview (64 hex verificati); su Preview 401/403/403/403/200 secondo contratto; test `security` | **Chiuso** (verifica Preview reale) |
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
- **Test (dato storico al 25 dicembre 2026):** `tests/unit/store-concurrency.test.ts` (4) e `tests/integration/redis-concurrency.test.ts` (12 totali su Redis reale: 9 concorrenza/idempotenza/rate limit + 3 C5); al commit `68162f1` i test `redis-concurrency` sono 13 (10 concorrenza/idempotenza/rate limit + 3 C5), come riportato in §12.1.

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

Intervento: `npm install next@16.5.3 eslint-config-next@16.5.3` e `npm audit fix` **senza `--force`** e senza major non compatibili; nessun aggiornamento indiscriminato (React, Spline, Vitest, Playwright, Tailwind, TypeScript invariati). `package-lock.json` rigenerato (1 pacchetto aggiunto, 18 modificati). Compatibilità verificata in quella fase: `npm run lint` exit 0, `tsc --noEmit` exit 0, Vitest 107/107, build Next 16.5.3 exit 0, Playwright 24/24 (12 test × 2 viewport, suite di allora). Dopo l'intervento correttivo finale: Vitest 121/121, Playwright 36/36 (18 test × 2 viewport). Chiusura Fase 2 (25 dic 2026): Vitest 125/125 (unit 113 + Redis 12), Playwright 44/44 (22 test × 2 viewport). Chiusura definitiva (25 dic 2026): Vitest 127/127 (unit 113 + Redis 14: `redis-concurrency` 12 + `redis-fault-injection` 2), Playwright locale 44/44, smoke UI Preview 6/6.

Audit finale:

| Comando | Esito | Evidenza |
|---|---|---|
| `npm audit` | PASS | 0 vulnerabilità (info 0, low 0, moderate 0, high 0, critical 0) su 544 dipendenze; rieseguito il 25 dic 2026: exit 0 |
| `npm audit --omit=dev` | PASS | 0 vulnerabilità; rieseguito il 25 dic 2026: exit 0 |
| Workflow CI — configurazione | PASS (eseguita in GitHub Actions) | File `.github/workflows/quality.yml` eseguito dalle run #4, #5 e #6 del workflow `Qualità` |
| Workflow CI — esecuzione GitHub Actions | PASS su HEAD `961ffa3` | Workflow `Qualità` #7: SUCCESS su `961ffa3b09985b2b33405873ebb2bc9e4e845be9`; run #6 SUCCESS su `1d459dd33c4f1693b6cad947f097bfb09f4da81d`, con le correzioni R1, R2 e R4. Storico: #5 SUCCESS su `aaec276`, #4 SUCCESS su `c881628` |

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

### 4.6 Fault injection Redis — metodo, punto di iniezione, esito (25 dicembre 2026)

Test: `tests/integration/redis-fault-injection.test.ts` (2 test, aggiunti alla suite; girano solo con Redis configurato e in CI vengono saltati perché non ci sono credenziali Redis).

- **Ambiente e isolamento:** Redis Upstash reale configurato da `.env.local` (stesso endpoint usato da Preview/Development), con namespace sacrificabile `vitest:fault:<timestamp>-<random>`; mai la chiave della Preview `piennolo:orders:test`, mai la chiave applicativa predefinita `piennolo:orders`, nessuna chiave di Produzione. Cleanup della chiave in `afterAll`.
- **Punto di iniezione:** proxy HTTP locale (`127.0.0.1`, porta effimera) tra l'app e Upstash REST. Il proxy inoltra i comandi reali a Redis; in modalità `fail-set` riscrive **solo** la riga `redis.call('SET', ordersKey, cjson.encode(persisted))` dello script Lua di commit in `redis.call('SET', ordersKey, cjson.encode(persisted), 'PIENNOLO_INJECTED_FAULT')`. Lo script viene eseguito realmente da Redis (letture e controlli inclusi) e il comando `SET` viene rifiutato dallo stesso Redis con errore di sintassi (`ERR syntax error`) nel punto di scrittura. Non è un mock del percorso di scrittura: la richiesta di commit raggiunge Redis e fallisce sul comando `SET`.
- **Preparazione stato noto:** POST valido → 201, versione 1, 5 ordini, 1 voce di idempotenza nel blob.
- **Verifiche dopo la SET fallita:** risposta API 500; blob Redis identico byte per byte a prima del guasto; versione invariata (1); ordine e chiave di idempotenza del tentativo fallito assenti; nessun ordine parziale; il contatore di commit intercettati aumenta e `lastRedisError` contiene `ERR`.
- **Rimozione del guasto e ripresa:** rimossa la modalità `fail-set`, retry con la stessa chiave e payload → 201, versione 2, un solo ordine; replay stessa chiave → 200 `replay: true` stesso ordine; operazione valida successiva con chiave nuova → 201.
- **Riproducibilità:** test dedicato con 3 cicli consecutivi di SET fallita; a ogni ciclo lo stato resta invariato, poi il retry con la stessa chiave riesce con un solo ordine (versione incrementata di 1).
- **Esito:** PASS (Redis reale, 2/2 test; `npm run verify` 127/127). Limite dichiarato: il guasto è iniettato riscrivendo la riga SET tramite proxy, non tramite configurazione interna di Redis (non disponibile); la scrittura è comunque eseguita sul server Redis reale e fallisce nel comando SET.

### 4.7 Configurazione Preview e reset demo — prove (25 dicembre 2026)

- `DEMO_RESET_TOKEN` generato con `openssl rand -hex 32`, salvato solo in un file temporaneo esterno con permessi ristretti e non stampato. Aggiunto con `vercel env add DEMO_RESET_TOKEN preview --force --yes --no-sensitive` (exit 0).
- `vercel env ls production`: nessun `DEMO_RESET_TOKEN`; Production mantiene solo le 5 variabili KV/Redis preesistenti, non modificate. Verifica via `vercel env pull preview` in file temporaneo esterno (poi rimosso): `DEMO_RESET_TOKEN` presente, `len=64`, `hex64=True`.
- `ORDERS_REDIS_KEY` in Preview = `piennolo:orders:test`.
- Deploy Preview: `vercel deploy --yes` da worktree pulito al commit locale `6d66fbd` → deployment `dpl_DF7xvkRuyDHBtk2EwbxNyeeV9hvP`, target `preview`, stato `READY`, URL `https://785451ef94dfc648f9afb6817434004365fd9eab5c18694c-amv2b5zqx.vercel.app`. Metadati Git del deployment vuoti (`VERCEL_GIT_COMMIT_SHA` assente) perché il progetto Vercel non ha l'integrazione Git collegata; la sorgente è il commit locale `6d66fbd` con working tree pulito. Questa Preview corrisponde all'artefatto `6d66fbd`, non a HEAD `aaec2767ad8521b69215214fb25a7684602abb69` (vedi §8 e §10).
- Reset demo su Preview: 401 token assente, 403 token errato, 403 token valido senza Origin, 403 Origin esterno, 403 `Origin: null`, 200 token valido + stessa origine. Production non coinvolta.

## 5. Release Manager — checklist, nota di rilascio, rollback

> Nota storica: le voci e gli stati di questa sezione sono quelli del 25 dicembre 2026 e sono **storici**, superati dall'aggiornamento del 26 dicembre 2026 riportato in §12.

Checklist:

- [x] Branch dedicato `feat/fase2-macchina-stati-sicurezza-qa`
- [x] `npm run verify` verde in locale
- [x] Commit `1d459dd33c4f1693b6cad947f097bfb09f4da81d` su HEAD e su `origin/feat/fase2-macchina-stati-sicurezza-qa` (17 percorsi: 14 modificati e 3 nuovi)
- [x] Push del branch → completato (HEAD locale e remoto `961ffa3b09985b2b33405873ebb2bc9e4e845be9`, che include `1d459dd33c4f1693b6cad947f097bfb09f4da81d`); il blocco del token documentato in precedenza è superato
- [x] CI GitHub verde su HEAD → PASS (workflow `Qualità` #7, SUCCESS su `961ffa3`, tre job: quality, redis-integration, e2e; run #6 SUCCESS su `1d459dd`). Storico: #5 SUCCESS su `aaec276`, #4 SUCCESS su `c881628`
- [x] Preview build `6d66fbd` verificata → PASS (`dpl_DF7xvkRuyDHBtk2EwbxNyeeV9hvP`, target Preview; smoke API 8/8, smoke UI 6/6, reset demo e rate limit verificati). Corrisponde a `6d66fbd`, non a HEAD
- [ ] Preview aggiornata a HEAD `961ffa3` o alle correzioni R1–R5 → NOT TESTED (non creata né verificata)
- [x] Correzioni R1, R2 e R4 → committate e pushate nel commit `1d459dd`; presenti nel branch remoto e verificate dalla CI run #6. Non sono in Preview. Mancano: Preview aggiornata verificata, merge, deploy
- [ ] Chiusura Fase 2 e promozione Production → **NO-GO** (non approvate)
- [x] Verifiche locali (chiusura definitiva, 25 dic 2026): Vitest 127/127 (unit 113 + Redis 14, di cui fault injection 2), Playwright 44/44 (22 test × 2 viewport), Redis reale 14/14; `npm audit` 0; `npm audit --omit=dev` 0. Revisione precedente: Vitest 125/125 (unit 113 + Redis 12), Playwright 44/44
- [x] Security Audit: nessun rilievo Alta aperto; #8 reset demo chiuso (token Preview verificato); #3 rate limit **RISCHIO ACCETTATO** documentato; fault injection Redis PASS
- [x] Verbale con evidenze per ogni voce
- [x] Nota di rilascio pronta
- [x] Piano di rollback scritto
- [ ] Approvazione esplicita dell'utente (in attesa)
- [x] Deploy Preview e smoke nuova build
- [ ] Deploy Produzione e smoke post-rilascio (vietato in questa fase)
- [ ] Riga in `docs/rilasci.md` (non aggiunta: il registro contiene solo promozioni in Production e nessun deploy Production è avvenuto)
- [x] Aggiornamento 26 dicembre 2026 (storico, superato il 27 dicembre 2026): commit `68162f1` (R5–R10) pushato su GitHub; CI run `51950201744` SUCCESS (Redis 15/15); Preview `dpl_9gQvhuQqDzQSNvAq4WYch61wH9EV` verificata (§12 e §12.5); R4, R5 e R7 PASS su Preview, R6 BLOCKED; Production invariata; Fase 2 **NON APPROVATA** (NO-GO motivato dal solo R6 ancora bloccato)
- [x] Aggiornamento 27 dicembre 2026: R6 **PASS** su Preview (token scaduto e `iat` futuro, §12.5); R1–R10 **PASS**; documentazione R2 riallineata; Production invariata; Fase 2 in attesa di revisione indipendente e approvazione esplicita (nessun blocker tecnico aperto noto)

Nota di rilascio: macchina a stati ufficiale con azioni (`reschedule`, `moveToToday`, `bake`, `ready`, `dispatch`, `deliver`, `cancel`) e 409 sulle transizioni vietate; `orderMetrics` 14 proprietà con partizione esatta e `commissionSaved` intero; cancellazione tracciata e C5 con sessione operatore firmata, scadenza e revoca; interfaccia operatore completa (login PIN, motivo obbligatorio, conferma, logout, messaggi di errore); `POST` con rate limit, idempotenza atomica su Redis e 409 su payload diverso; lavagna con controllo ottimistico di versione e retry su Redis; `DELETE` protetto; reset demo separato, con protezione e token opzionale; colonna PRONTO e Sforna, Sposta a oggi/data, Cancella, badge SCADUTO; dipendenze aggiornate (Next 16.5.3) con `npm audit` a 0; Vitest + Playwright + workflow CI.

Piano di rollback: `vercel rollback` al deployment di produzione precedente approvato, oppure redeploy del commit precedente (`871ef2c`, Fase 1). Le modifiche R1/R2/R4 sono committate sul branch (`1d459dd`) e non sono in Production. La produzione non è stata toccata.

---

## 6. Revisione indipendente — stato per ruolo

> Nota storica: la tabella e la nota di stato di questa sezione sono quelle del 25 dicembre 2026 e sono **storiche**, superate dall'aggiornamento del 26 dicembre 2026 riportato in §12.

Nota: le voci seguenti sono evidenze tecniche raccolte da un unico agente; non valgono come certificazione indipendente. Il gate resta in attesa dell'ispezione dell'utente.

| Ruolo | Verifica richiesta | Esito | Evidenza |
|---|---|---|---|
| Test Engineer | Verifica tecnica dei test | PASS | Chiusura definitiva: Vitest 127/127 (unit 113 + Redis 14: `redis-concurrency` 12 + fault injection 2), Playwright locale 44/44 (22 test × 2 viewport), smoke UI Preview 6/6; test Redis su istanza reale, non in memoria |
| Reality Checker | Flussi reali e casi limite in locale | PASS | E2E C5 UI 2/2, suite completa 44/44 (22 test × 2 viewport), idempotenza client 20 esecuzioni; casi limite (motivo mancante, conferma, logout, token scaduto) coperti |
| Reality Checker | Flussi reali su Preview nuova build | PASS | Preview `dpl_DF7xvkRuyDHBtk2EwbxNyeeV9hvP`: smoke API 8/8, smoke UI 6/6 (mobile 390, desktop 1440), reset demo con token/Origin, rate limit con 429 e `Retry-After: 60`, replay, persistenza Redis, console pulita e nessuna richiesta API inattesa. Evidenza prodotta dallo stesso agente, non certificazione indipendente |
| Security Auditor | Nuova revisione di sicurezza (segreti, endpoint, rate limit, autorizzazioni, dipendenze) | PASS con 1 rischio accettato | #8 chiuso (token Preview verificato), #3 **RISCHIO ACCETTATO** documentato (Vercel verificato; self-hosting richiede proxy attendibile), `npm audit` 0/0, fault injection Redis PASS; nessun rilievo Alta aperto |
| Release Manager | Controllo perimetro e condizioni di rilascio | PASS sul perimetro; CI verde su HEAD `961ffa3`; R1/R2/R4 committati e pushati; rilascio NOT TESTED; giudizio **NO-GO** | Perimetro: HEAD locale e remoto `961ffa3b09985b2b33405873ebb2bc9e4e845be9` (con `1d459dd33c4f1693b6cad947f097bfb09f4da81d` incluso) pushato su GitHub, CI `Qualità` #7 SUCCESS su `961ffa3` e #6 SUCCESS su `1d459dd` (tre job), Preview verificata solo sull'artefatto `6d66fbd`, correzioni R1/R2/R4 nel commit `1d459dd` ma non in Preview; nessun merge/Production/env Production; Fase 2 NON APPROVATA |

---

Nota di stato (25 dicembre 2026, aggiornata per R2, R4 e cronologia CI): il branch è pushato su GitHub (HEAD locale e remoto `961ffa3b09985b2b33405873ebb2bc9e4e845be9`, con `1d459dd` incluso) e i workflow `Qualità` #7 su `961ffa3` e #6 su `1d459dd` sono SUCCESS; le run #5 (`aaec276`) e #4 (`c881628`) sono SUCCESS. La Preview verificata corrisponde all'artefatto `6d66fbd`, non a HEAD. Le correzioni R1, R2 e R4 sono committate e pushate nel commit `1d459dd` e verificate dalla CI run #6; non sono in Preview e non sono in Production. Restano **non autorizzati** merge, PR, deploy Preview e deploy Production. Nessuna modifica a variabili o dati Production. Fase 2 **NON APPROVATA** e giudizio **NO-GO** per Production e chiusura della Fase 2. Stato aggiornato in §8, §9 e §10.

## 7. Intervento correttivo finale (24 dicembre 2026)

Verifiche eseguite (24 dic 2026): `npm run verify` exit 0; Vitest 10 file 121/121; Playwright 36/36 (mobile 390 e desktop 1440); Redis reale 11/11; `npm audit` 0; `npm audit --omit=dev` 0. Deploy/commit/push non eseguiti (STOP).

Chiusura dei tre rilievi residui (25 dic 2026): `npm run verify` exit 0; Vitest 10 file **125/125** (unit 113 + Redis 12); Playwright **44/44** (22 test × 2 viewport); Redis reale 12/12; `npm audit` 0; `npm audit --omit=dev` 0. Dettagli in Rilievo A/E e §8.

Chiusura definitiva (25 dic 2026): `npm run verify` exit 0; Vitest 11 file **127/127** (unit 113 + Redis 14, inclusi 2 test fault injection); Playwright locale **44/44**; Redis reale 14/14; smoke API Preview 8/8; smoke UI Preview 6/6; `npm audit` 0; `npm audit --omit=dev` 0; commit locale `6d66fbd`; push/CI erano bloccati in quella fase (situazione storica superata: oggi HEAD locale e remoto `961ffa3`, CI `Qualità` #7 e #6 SUCCESS; dettagli in §8). Dettagli in §1, §2, §4.6, §4.7 e §8.

### Rilievo A — Idempotenza stabile nel client

- **Problema iniziale:** `createOrder` in `src/components/piennolo/piennolo-app.tsx` generava un nuovo UUID a ogni invocazione; se il server creava l'ordine ma la risposta si perdeva, il tentativo successivo poteva creare un duplicato.
- **Modifica eseguita:** la chiave e il payload dell'operazione pendente sono ora persistiti in `sessionStorage` (`piennolo-pending-order-v1`) per sopravvivere al refresh. Su errore di rete, timeout, risposta ambigua (5xx) o rate limit (429) l'operazione resta pendente (stato esplicito «ordine in verifica») con la stessa chiave e lo stesso payload; non viene eseguito `saveLocal()` come fallback. Il retry riutilizza lo stesso payload e la stessa chiave. Dopo un successo definitivo o un errore definitivo gestito (4xx di validazione o conflitto), l'operazione pendente è eliminata. Un nuovo ordine, anche identico, riceve una nuova chiave. Se l'utente modifica il carrello con un'operazione pendente, la vecchia chiave non è riutilizzata: la precedente è conservata in `piennolo-pending-recovery-v1` e la nuova riceve una nuova chiave. Test E2E Playwright dedicati (`tests/e2e/idempotency-client.spec.ts`: 10 dichiarazioni `test()` × 2 viewport = 20 esecuzioni) coprono perdita di risposta, retry, refresh, nuovo ordine identico, modifica carrello, errore di rete, 5xx, 429 con `Retry-After`, 429 ripetuti, 4xx definitivo e refresh durante l'attesa.
- **File coinvolti:** `src/components/piennolo/piennolo-app.tsx`.
- **Test specifici:** `tests/unit/idempotency.test.ts` (11) e `tests/integration/redis-concurrency.test.ts` (3 test POST/rate limit su Redis reale) coprono replay/retry/un solo ordine lato server; `tests/e2e/idempotency-client.spec.ts` (10 dichiarazioni `test()` × 2 viewport = 20 esecuzioni) copre perdita di risposta, retry, refresh, nuovo ordine identico, modifica carrello, errore di rete, 5xx, 429 con e senza `Retry-After`, 4xx definitivo e refresh durante l'attesa del 429.
- **Evidenze:** chiusura definitiva: Vitest 127/127; Playwright locale 44/44 (idempotency-client: 20 esecuzioni PASS); smoke UI Preview 6/6; build exit 0.
- **Esito:** PASS (logica client e test E2E dedicati, inclusa la perdita di risposta; verificato anche su Preview); la parte server è coperta da test.
- **Rischio residuo:** se l'utente modifica il carrello tra un tentativo fallito e il successivo, la chiave cambia (nuova operazione) e il retry non deduplica; comportamento atteso.

### Rilievo B — Sicurezza delle scritture Redis in caso di errore Lua

- **Problema iniziale:** gli script Lua sono atomici rispetto all'interleaving ma non garantiscono rollback delle scritture già effettuate se un comando successivo genera un errore; un test che simula il fallimento di `eval` prima dell'esecuzione non copre il failure mode reale.
- **Modifica eseguita:** consolidamento dello stato correlato (ordini, versione, mappa idempotenza) in un **unico blob JSON** sotto `ordersKey()`, scritto con una sola `SET` atomica dentro lo script Lua. Il commit non scrive più chiavi separate per ordini/versione/idempotenza. `commitOrders` accetta anche `revokeKey` per il controllo atomico della revoca C5. `CommitResult` esteso con `revoked`.
- **File coinvolti:** `src/lib/store.ts`, `src/app/api/orders/route.ts`.
- **Test specifici:** `tests/unit/store-concurrency.test.ts` (4), `tests/unit/idempotency.test.ts` (11), `tests/unit/idempotency-failure.test.ts` (1), `tests/integration/redis-concurrency.test.ts` (12).
- **Evidenze:** Vitest 127/127; Redis reale 14/14 (inclusi 2 test fault injection); `npm run verify` exit 0.
- **Esito (chiusura definitiva 25 dic 2026):** PASS. Fault injection reale su Redis: proxy HTTP locale verso Upstash che riscrive solo la riga `SET` dello script Lua di commit (`redis.call('SET', ordersKey, cjson.encode(persisted), 'PIENNOLO_INJECTED_FAULT')`); Redis esegue il vero script e rifiuta il comando `SET` con `ERR`. Verificati: 500, blob invariato (ordini, versione, mappa idempotenza), nessun ordine parziale, retry stessa chiave 201, replay 200, operazione successiva 201, 3 cicli ripetuti. Dettagli in §4.6.
- **Rischio residuo:** un errore di rete dopo l'invio dello script non produce scritture parziali (o tutto il blob è scritto o nulla); memoria/file restano single-process. Il guasto è iniettato tramite proxy che altera la chiamata `SET` (non tramite configurazione interna del server Redis).

### Rilievo C — Revoca token C5 e cancellazione concorrente

- **Problema iniziale:** la verifica della revoca del token e il commit della cancellazione erano operazioni separate; una richiesta poteva superare il controllo del token, subire una revoca tramite logout e completare comunque la cancellazione.
- **Modifica eseguita:** il `revokeKey` (`op:revoked:<jti>`) viene passato a `commitOrders`/`updateOrders` e verificato dentro lo stesso script Lua atomico, immediatamente prima della scrittura; se il token risulta revocato il commit è rifiutato (`revoked: true`) e il server risponde 403 senza scrivere. Il controllo rapido pre-commit resta per risposta immediata.
- **File coinvolti:** `src/lib/store.ts`, `src/app/api/orders/route.ts`.
- **Test specifici:** `tests/unit/c5-auth.test.ts` (13: 11 + 2 nuovi: token revocato non autorizza il commit; race concorrente cancellazione/logout) e `tests/integration/redis-concurrency.test.ts` (3 test C5 su Redis reale: Scenario 1, Scenario 2, scenario concorrente con `Promise.all`). Nella chiusura Fase 2 il test «Scenario deterministico concorrente: revoca durante commit (interleaving)» è stato rinominato «Scenario concorrente (`Promise.all`): revoca e cancellazione in parallelo → nessuna cancellazione dopo revoca completata»: usava `Promise.all` senza sincronizzazione esplicita, quindi è un test di race concorrente, non un interleaving deterministico. I due scenari sequenziali sono invariati. Il test verifica anche che, dopo revoca completata, una successiva cancellazione con lo stesso token riceva 403 e l'ordine resti `delivering`.
- **Evidenze:** chiusura definitiva: Vitest 127/127; Redis reale 14/14; smoke API Preview: logout 200 e token revocato 403 con ordine fermo in `delivering`.
- **Esito:** PASS (memoria e Redis reale: Scenario 1, Scenario 2 e scenario concorrente `Promise.all`; stesso script Lua; Preview reale). La proprietà «nessuna cancellazione committata dopo una revoca già completata» è verificata in modo deterministico dallo Scenario 1 (revoca prima del commit → 403) e dal controllo finale del test concorrente; l'ordine relativo tra commit e revoca nella race non è controllato da un clock o da un hook.
- **Semantica temporale della revoca:** la revoca non è retroattiva. Una richiesta già autorizzata e committata prima della revoca non viene annullata; la revoca impedisce solo i commit successivi. Il token resta valido fino alla scadenza naturale per le letture, ma non per nuove scritture C5.
- **Rischio residuo:** finestra tra il controllo pre-commit e il commit coperta dal controllo atomico in Lua; nessun commit dopo revoca.

### Rilievo D — Protezione fail-closed dell'endpoint demo reset

- **Problema iniziale:** `DEMO_RESET_TOKEN` non configurato in Preview; una richiesta senza `Origin` poteva superare il controllo previsto.
- **Modifica eseguita:** `src/app/api/demo/reset/route.ts` riscritto: in Preview senza token il reset è disabilitato (403); in Production disabilitato; senza token in Preview/Production extraProtection restituisce 403; con token configurato il token è verificato server-side e, in Preview/Production, è richiesto anche un `Origin` della stessa origine; un token valido senza `Origin` è rifiutato (403); `Origin` assente, malformato o esterno è rifiutato; in locale/dev la richiesta è consentita senza `Origin` (pulsante demo same-origin) e, se `Origin` è presente, viene validato. `Origin` resta protezione aggiuntiva, mai sostituto dell'autenticazione.
- **File coinvolti:** `src/app/api/demo/reset/route.ts`, `tests/unit/security.test.ts`.
- **Test specifici:** `tests/unit/security.test.ts` (16: 7 + 9 nuovi fail-closed: Preview senza/con token, token assente/errato/valido, senza Origin, Production, locale/dev).
- **Evidenze:** Vitest 127/127; Playwright locale 44/44; Preview `dpl_DF7xvkRuyDHBtk2EwbxNyeeV9hvP`: token assente 401, errato 403, valido senza Origin 403, Origin esterno/`null` 403, valido con stessa origine 200; configurazione solo Preview verificata (§4.7).
- **Esito (chiusura definitiva 25 dic 2026):** PASS (locale e Preview reale). `DEMO_RESET_TOKEN` configurato solo in Preview; Production non modificata.
- **Rischio residuo:** nessun rilievo aperto per il reset demo. Il token va ruotato secondo la procedura documentata e non deve mai essere inserito nel repository o nei log.

### Rilievo E — HTTP 429 e idempotenza client (chiusura 25 dicembre 2026)

- **Problema:** un 429 sul POST veniva trattato come 4xx definitivo e cancellava l'operazione pendente; il replay di una chiave già registrata poteva essere bloccato dal rate limit.
- **Modifica client (`src/components/piennolo/piennolo-app.tsx`):** il 429 è classificato come errore temporaneo: l'operazione pendente resta in `sessionStorage` e in memoria con la stessa chiave e lo stesso payload. Il client legge `Retry-After` (secondi o data HTTP) e mostra «Troppe richieste. Riprova tra N secondi: l'ordine resta in verifica.»; senza header mostra «Troppe richieste. Riprova tra poco: l'ordine resta in verifica.». Il pulsante «Riprova invio» e l'invio del form restano disponibili. Restano temporanei anche errore di rete e 5xx. I 4xx di validazione o conflitto (400/401/403/404/409) chiudono l'operazione e eliminano la chiave pendente. Su esito ambiguo la chiave non viene mai cancellata o rigenerata.
- **Modifica server (`src/app/api/orders/route.ts`, `src/lib/store.ts`):** prima del rate limit, se la `Idempotency-Key` corrisponde a una voce ancora valida, il server restituisce il replay (200, stesso ordine) o il conflitto di payload (409), senza scritture e senza incrementare il contatore di creazione. Le chiavi nuove restano soggette a 10 richieste/60 s per IP; il 429 include l'header `Retry-After: 60`. La verifica non permette bypass: una chiave sconosciuta non ottiene replay e consuma il contatore; una chiave nota restituisce solo l'ordine già committato. La deduplicazione atomica nel commit resta invariata.
- **File coinvolti:** `src/components/piennolo/piennolo-app.tsx`, `src/app/api/orders/route.ts`, `src/lib/store.ts`; test `tests/unit/idempotency.test.ts`, `tests/integration/redis-concurrency.test.ts`, `tests/e2e/idempotency-client.spec.ts`.
- **Test aggiunti:** 3 test API in memoria (replay sotto rate limit, 429 con `Retry-After` per chiave nuova, 409 con payload diverso sotto rate limit), 1 test su Redis reale, 4 test E2E (risposta persa + 429 + retry con stessa chiave; 429 ripetuti senza perdita; 4xx definitivo; refresh durante l'attesa del 429) × 2 viewport.
- **Evidenze:** `npm run verify` exit 0; Vitest 127/127; Playwright locale 44/44; Redis reale 14/14; Preview: rate limit reale 10×201 + 429 con `Retry-After: 60`, replay sotto limite 200, payload diverso 409; smoke UI Preview: 429 con `Retry-After` → messaggio «Riprova tra 5 secondi», operazione pendente conservata, retry con stessa chiave → replay senza duplicato; errore rete → retry; risposta persa → retry.
- **Esito (chiusura definitiva 25 dic 2026):** PASS (locale, memoria, Redis reale e Preview).
- **Rischio residuo:** il rate limit è per IP da `x-forwarded-for` (rilievo #3, **RISCHIO ACCETTATO**); il retry è manuale, non automatico; il client non mostra un conto alla rovescia, solo il messaggio con i secondi di `Retry-After`.

### Rilievo F — Rate limit e IP: formalizzazione del rischio (25 dicembre 2026)

- **Classificazione:** **RISCHIO ACCETTATO**, non rischio eliminato.
- **Comportamento verificato su Vercel Preview:** 11 richieste POST valide con `x-forwarded-for` falsificati diversi → 10×201, 11ª 429 con `Retry-After: 60`; chiave nuova sotto limite → 429 `Retry-After: 60`; replay stessa chiave → 200 `replay: true` stesso ordine; stessa chiave payload diverso → 409. L'header fornito dal client non viene usato da Vercel: l'IP è quello impostato dal proxy della piattaforma.
- **Self-hosting:** l'header `x-forwarded-for` è controllabile dal client; serve un reverse proxy attendibile che lo sovrascriva con l'IP della connessione e una politica esplicita di estrazione dell'IP. Documentato in `docs/qualita-e-rilascio.md` §5 (S3).
- **Implementazione:** non modificata in modo inutile; il comportamento su Vercel Preview è corretto. Nessuna vulnerabilità sfruttabile individuata su Vercel.
- **Esito:** RISCHIO ACCETTATO documentato; nessun PASS di «rischio eliminato».

## 8. Stato finale (aggiornato il 25 dicembre 2026 per R2)

- Fase 2: **NON APPROVATA**; giudizio complessivo **NO-GO** per Production e per la chiusura della Fase 2, in attesa di revisione e autorizzazione esplicita dell'utente.
- R1, R2 e R4: **committate e pushate** nel commit `1d459dd`, verificate dalla CI run #6. Non in Preview e non in Production. Merge e deploy restano non autorizzati. Stato aggiornato in §9 e §10.
- Git: branch `feat/fase2-macchina-stati-sicurezza-qa`, HEAD locale e remoto `961ffa3b09985b2b33405873ebb2bc9e4e845be9` (`docs: correct Fase 2 CI verification record`; `origin/feat/fase2-macchina-stati-sicurezza-qa` = `961ffa3b09985b2b33405873ebb2bc9e4e845be9`). Il commit delle correzioni applicative R1–R4 è `1d459dd33c4f1693b6cad947f097bfb09f4da81d` (`fix: close R1 privacy and R4 cancellation security`), incluso in HEAD. Commit precedenti: `aaec2767ad8521b69215214fb25a7684602abb69`, `c881628`. Il branch è pushato su GitHub; il blocco del token documentato nelle sezioni storiche è superato. Working tree con le modifiche R5 non ancora committate. Nessun merge, nessun deploy/promozione Production.
- Verifiche locali (25 dic 2026): `npm run verify` exit 0; Vitest 11 file **127/127** (unit 113 + Redis 14 = `redis-concurrency` 12 + `redis-fault-injection` 2); Playwright locale **44/44** (22 test × 2 viewport: mobile 390, desktop 1440; idempotency-client 10 × 2 = 20 esecuzioni); Redis reale 14/14; `npm audit` 0; `npm audit --omit=dev` 0.
- Contenuto del commit `1d459dd`: **17 percorsi** (14 modificati e 3 nuovi: questo documento, 6 file in `src/`, 7 file in `tests/`, più `tests/e2e/r1-logout-cache.spec.ts`, `tests/unit/r1-public-projection.test.ts`, `tests/unit/r4-revocation-error.test.ts`); 1737 inserzioni e 164 cancellazioni. `git status --short` vuoto dopo il commit.
- Correzioni R1, R2 e R4: **committate e pushate** nel commit `1d459dd` e verificate dalla CI run #6. Non sono in Preview e non sono in Production. Merge, PR, deploy Preview e deploy Production restano **non autorizzati**.
- Preview Vercel verificata: **PASS sull'artefatto `6d66fbd`**. Deployment `dpl_DF7xvkRuyDHBtk2EwbxNyeeV9hvP`, target Preview, URL https://785451ef94dfc648f9afb6817434004365fd9eab5c18694c-amv2b5zqx.vercel.app, creato da CLI da worktree pulito al commit locale `6d66fbd`; Redis `piennolo:orders:test`; `DEMO_RESET_TOKEN` presente solo in Preview (64 hex). Smoke API 8/8, smoke UI 6/6 (mobile/desktop, console pulita, nessuna richiesta API inattesa), reset demo 401/403/403/403/200, rate limit 10×201 + 429 `Retry-After: 60`, replay 200, payload diverso 409. Limite dichiarato: metadati Git del deployment vuoti perché l'integrazione Git del progetto non è collegata. **Corrispondenza:** questa Preview corrisponde a `6d66fbd`, non a `c881628`; una Preview aggiornata a `c881628` o a R1 non è stata verificata (NOT TESTED).
- GitHub Actions: **PASS su HEAD `961ffa3`**. Workflow `Qualità`, run #7 (SUCCESS, tre job) su `961ffa3`; run #6 (run ID `51857411970`, https://github.com/tanoange/WebSite-Git/actions/runs/51857411970): conclusione **success** su `1d459dd`. Cronologia verificata direttamente su GitHub: run #5 SUCCESS su `aaec276` (run ID `51828146881`), run #4 SUCCESS su `c881628` (run ID `51809797486`).
- Run #6, risultato dei tre job: `quality` (Lint, typecheck, unit test, build) **success**, 22:27:36 → 22:28:14; `redis-integration` (Redis reale effimero + SRH) **success**, 22:27:37 → 22:28:23, con lo step bloccante «Verify Redis test report (14 passed, 0 skipped, 0 failed)» **success**; `e2e` (Playwright, Chromium) **success**, 22:28:21 → 22:31:38.
- R1, R2 e R4 in CI: **presenti** nella run #6 su `1d459dd` (tutti e tre i job SUCCESS). In Preview: **assenti** (la Preview verificata è l'artefatto `6d66fbd`). In Production: **assenti**.
- Redis fault injection: **PASS** (2/2 test su Redis reale: SET fallita dentro lo script Lua, blob/versione/idempotenza invariati, retry 201, replay 200, 3 cicli ripetuti; §4.6).
- Reset demo Preview: **PASS** (token assente 401, errato 403, valido senza Origin 403, Origin esterno/`null` 403, valido con stessa origine 200; Production non modificata).
- Rate limit IP: **RISCHIO ACCETTATO** (non eliminato). Su Vercel Preview l'header `x-forwarded-for` è impostato dalla piattaforma (header falsificati ignorati); in self-hosting serve proxy attendibile e politica di estrazione IP (`docs/qualita-e-rilascio.md` §5).
- Rilievi: nessun rilievo Alta aperto. #8 reset demo **chiuso**; #3 rate limit **RISCHIO ACCETTATO** (basso). R1: corretto e verificato dalla CI run #6; non in Preview. R2: documentazione allineata allo stato reale. R4: corretto e verificato dalla CI run #6; restano i rilievi bassi di §9.
- Production: **non modificata e non coinvolta**. Nessun deploy Production, nessun merge, nessuna modifica alle variabili o ai dati Production.
- Pacchetto: `/tmp/verifica-fase2-chiusura-definitiva.txt` (generato). Pacchetti precedenti: `/tmp/verifica-fase2-chiusura.txt`, `/tmp/verifica-fase2-approvazione-finale.txt`.
- STOP: la decisione finale di approvazione della Fase 2 e qualsiasi autorizzazione alla produzione restano esclusivamente all'utente.
- Aggiornamento 26 dicembre 2026 (storico, superato il 27 dicembre 2026): stato superato da §12 (commit `68162f1`, CI run `51950201744`, Preview `dpl_9gQvhuQqDzQSNvAq4WYch61wH9EV`; R4, R5 e R7 PASS su Preview, R6 BLOCKED; NO-GO motivato dal solo R6).
- Aggiornamento 27 dicembre 2026: R6 **PASS** su Preview (token scaduto e `iat` futuro, §12.5); R1–R10 **PASS**; nessun blocker tecnico aperto noto; Fase 2 in attesa di revisione indipendente e approvazione esplicita.

## 9. R4 — Cancellazioni autorizzate, identità dal token e revoca atomica (25 dicembre 2026)

R4 chiude il perimetro delle cancellazioni: autenticazione obbligatoria, identità derivata dal token verificato e revoca del token controllata in modo atomico dentro Redis. Le modifiche sono nel commit `1d459dd`, pushate su GitHub e verificate dalla CI run #6 (tre job SUCCESS). Non sono in Preview e non sono in Production: merge e deploy restano non autorizzati.

> Nota storica: questa sezione descrive lo stato del 25 dicembre 2026 ed è **storica**, superata dall'aggiornamento del 26 dicembre 2026 riportato in §12 (commit `68162f1`, CI run `51950201744`, Preview `dpl_9gQvhuQqDzQSNvAq4WYch61wH9EV`).

| Voce | Comportamento | File |
|---|---|---|
| Autenticazione obbligatoria C1–C5 | Ogni cancellazione richiede un token operatore valido. Token assente o malformato → 401; token scaduto → 401; token contraffatto, di altro segreto o revocato → 403; segreto non configurato → 503 | `src/app/api/orders/route.ts`, `src/lib/auth.ts` |
| Identità `cancelledBy` dal token | `cancelledBy` deriva solo dal campo `sub` del token verificato lato server. I campi `cancelledBy`, `cancelAuthorized` e simili presenti nel body sono ignorati (spoofing inefficace) | `src/app/api/orders/route.ts`, `src/lib/orders.ts` |
| Revoca atomica Redis tramite Lua | Lo script Lua di commit legge `op:revoked:<jti>` prima del controllo di versione e della `SET`: se il token risulta revocato il commit è rifiutato (`revoked: true`) e il server risponde 403 senza scrivere. La verifica rapida pre-commit resta per la risposta immediata | `src/lib/store.ts` (`COMMIT_SCRIPT`), `src/app/api/orders/route.ts` |
| Conflitto di versione e retry | Ogni scrittura passa da `commitOrders(expectedVersion, …)`. In conflitto `updateOrders` rilegge uno snapshot e riesegue la mutazione, fino a 64 tentativi; conflitto persistente o transizione non più ammessa → 409 | `src/lib/store.ts`, `src/lib/orders.ts` |
| Cancellazioni offline rifiutate | Con rete assente la cancellazione da IN CONSEGNA è bloccata nell'interfaccia con messaggio esplicito: nessuna autorizzazione locale, nessuna coda di cancellazioni | `src/components/piennolo/piennolo-app.tsx`, `src/components/piennolo/board-view.tsx` |
| Errore 503 fail-closed | Se `OPERATOR_SESSION_SECRET` manca, login 503 e verifica del token 403: nessun fallback su altri segreti | `src/lib/auth.ts`, `src/app/api/operator/session/route.ts` |
| Pulsante Cancella | `Cancella` è disabilitato senza sessione operatore (`disabled={isBusy || !operatorId}`); motivo obbligatorio e conferma esplicita in IN CONSEGNA | `src/components/piennolo/board-view.tsx` |

Nota sul diff del commit `1d459dd`: `src/lib/store.ts` **non è modificato**. Lo script Lua con la lettura di `revokeKey` (`KEYS[2]`) prima della versione e della `SET` era già presente in `aaec276`. Le modifiche R4 sono in `src/app/api/orders/route.ts` (una sola verifica del token per tutte le cancellazioni, 503 fail-closed, `revokeKey` passato allo step di commit), in `src/lib/orders.ts` (`nextStatusFor` caso `cancel` fail-closed) e nei test. Le modifiche R1 sono in `src/lib/orders.ts` (proiezione pubblica), nelle route, in `piennolo-app.tsx`, `board-view.tsx`, `order-view.tsx` e `tracking-view.tsx`.

Test Redis e unitari aggiunti o adattati:

| Test | Conteggio | Copertura |
|---|---|---|
| `tests/integration/redis-concurrency.test.ts` | 12 | Concorrenza e idempotenza su Redis, più 3 scenari C5/R4: revoca prima del commit → 403 e ordine fermo in `delivering`; commit prima della revoca → 200 e successive 403; scenario concorrente `Promise.all` → 200 o 403, stato coerente, nessuna cancellazione dopo revoca completata |
| `tests/integration/redis-fault-injection.test.ts` | 2 | SET fallita nello script Lua: 500, blob/versione/idempotenza invariati, retry 201, replay 200, 3 cicli |
| `tests/unit/c5-auth.test.ts` | 16 | Login, rate limit, motivo mancante, token contraffatto/scaduto/revocato, spoofing body ignorato, segreti mancanti (503/403), token revocato non autorizza il commit, interleaving cancellazione/logout |
| `tests/unit/r4-revocation-error.test.ts` | 1 | Errore di lettura della revoca durante il commit: caso `revoked` con `kvGet` simulato |
| `tests/unit/api-orders.test.ts`, `tests/unit/order-state.test.ts` | adattati | Transizioni inclusa `cancel` fail-closed senza `cancelAuthorized` e `cancelledBy` |

Test E2E sul polling tardivo: il polling client confronta il token della richiesta in corso con quello attuale e scarta la risposta arrivata dopo una modifica di stato o un logout. Il comportamento è coperto dagli scenari R1 in `tests/e2e/r1-logout-cache.spec.ts` (7 scenari × 2 viewport), inclusa la risposta tardiva dopo il logout e il blocco delle cancellazioni offline.

Rilievi aperti su R4, tutti di gravità bassa o informativa:

- Il ramo `if ('revoked' in outcome && outcome.revoked) → 403` di `src/app/api/orders/route.ts` non è coperto via HTTP; è coperto solo dal test unitario con `kvGet` simulato.
- La race `Promise.all` non è deterministica: il test accetta sia 200 sia 403.
- `PATCH` non ha rate limit (comportamento preesistente, invariato).
- La revoca è controllata prima della versione: un token revocato riceve 403 e non 409.
- Le chiavi vuote `KEYS[2]`/`KEYS[3]` passate a `EVAL` non sono verificate su Upstash o `hiett/serverless-redis-http`.

## 10. Distinzione delle evidenze (allineamento finale, 25 dicembre 2026)

| Categoria | Cosa contiene | Stato dichiarato |
|---|---|---|
| Test eseguiti localmente | `npm run lint`, `npx tsc --noEmit`, `npm run build`, 132 test unitari, 64 esecuzioni Playwright, 14 test Redis su Redis reale via `redis-memory-server` e bridge HTTP temporaneo | Eseguiti dall'autore sul working tree locale; lint, typecheck, 132 unit e 64 Playwright rieseguiti il 25 dic 2026 con esito PASS (i 14 Redis saltati in locale per `.env.local` assente). Non pubblicati |
| Test verificati dalla revisione indipendente | Lettura del codice e dei test; tre file unitari eseguiti in sola lettura (31 test passati); `git diff --check` exit 0; verifica di HEAD, file modificati e test non tracciati | Verificati. Lint, typecheck, build, Playwright e Redis **non** sono stati rieseguiti nella revisione |
| Test eseguiti sulla stessa infrastruttura SRH ufficiale della CI | I 14 test Redis nella run #6 | **Verificati**: job `redis-integration` SUCCESS con lo step bloccante «Verify Redis test report (14 passed, 0 skipped, 0 failed)» SUCCESS su `redis:7.2-alpine` e `hiett/serverless-redis-http:0.0.10`. In locale gli stessi 14 test sono saltati per `.env.local` assente |
| Verifiche CI già concluse sul commit pubblicato | Workflow `Qualità` #6 SUCCESS su `1d459dd` (tre job); #5 SUCCESS su `aaec276`; #4 SUCCESS su `c881628` | Concluse. La run #6 copre R1, R2 e R4 |

Blocco di stato: R1, R2 e R4 sono **committate e pushate** nel commit `1d459dd` e verificate dalla CI run #6. In Preview e in Production **non** sono presenti. Restano **non autorizzati**: commit di altre modifiche, PR, merge, deploy Preview e deploy Production, e ogni modifica alle variabili d'ambiente. Questa attività è solo documentale: nessun commit, nessun push. Aggiornamento 26 dicembre 2026: R1–R10 sono inclusi nel commit `68162f1`, presente in CI (run `51950201744`) e nella Preview `dpl_9gQvhuQqDzQSNvAq4WYch61wH9EV`; vedi §12 per esiti e limiti della verifica Preview.

## 11. R5 — Limite server-side del motivo di cancellazione (25 dicembre 2026)

Stato originario (25 dicembre 2026): **solo working tree**, non committato e non pushato. Le modifiche sono in `src/app/api/orders/route.ts` e nel nuovo `tests/unit/r5-cancel-reason.test.ts`; i documenti `docs/qualita-e-rilascio.md` e `docs/audit-engineering-qa.md` sono allineati. `src/lib/orders.ts` non è modificato. **Aggiornamento 26 dicembre 2026:** R5 è committato nel commit `68162f1`, passato in CI (run `51950201744`) e presente nella Preview `dpl_9gQvhuQqDzQSNvAq4WYch61wH9EV`; la validazione del motivo è verificata funzionalmente su Preview (PASS, §12.5).

Rilievo originale: `cancelReason` era validato solo come non vuoto per C5. Nessun tetto lato server: un `PATCH /api/orders` diretto con `{"action":"cancel","cancelReason":"<lungo>"}` e un token operatore valido salvava il testo intero, fino al limite del corpo della richiesta (circa 4,5 MB su Vercel). Il `maxLength={240}` del client era aggirabile.

| Voce | Comportamento | File e righe |
|---|---|---|
| Limite 240 caratteri | Costante `MAX_CANCEL_REASON_LENGTH = 240`, allineata al `maxLength` del client | `src/app/api/orders/route.ts:38` |
| Conteggio dopo `trim()` | `cancelReason` è tagliato una sola volta (`:358`); il conteggio usa la stringa già tagliata (`:400`) | `src/app/api/orders/route.ts:354-358`, `:400` |
| Conteggio Unicode | Grafemi con `Intl.Segmenter` granularità `grapheme`: una emoji vale 1 carattere | `src/app/api/orders/route.ts:41-49` |
| Fallback senza `Intl.Segmenter` | Conteggio dei code point (`Array.from`). Più restrittivo per alcuni grafemi composti, per esempio le famiglie emoji con ZWJ. Direzione sicura: nessun testo lungo passa | `src/app/api/orders/route.ts:41-49` |
| Testo oltre il limite | HTTP **400** con messaggio «troppo lungo», nessun troncamento silenzioso | `src/app/api/orders/route.ts:400-406` |
| Valore non stringa | Numero, oggetto o `null` presente → HTTP **400** «Motivo della cancellazione non valido». Prima di R5 diventava `""` in silenzio | `src/app/api/orders/route.ts:397-399` |
| C1–C4 | Motivo assente o vuoto consentito: 200 con `cancelReason: ""`, campo sempre presente | `src/app/api/orders/route.ts:408-410`, `src/lib/orders.ts:443-445` |
| C5 | Motivo obbligatorio e non vuoto: 400, comportamento invariato rispetto a R4 | `src/app/api/orders/route.ts:408-410` |
| Precedenza autenticazione e revoca (R4) | I controlli R5 stanno dopo la verifica del token (`:379-382`), l'errore di revoca 503 (`:384-391`) e la revoca 403 (`:393-395`). Senza token resta 401, con token revocato resta 403 | `src/app/api/orders/route.ts:396` |
| Rifiuto senza scritture | Ogni rifiuto restituisce `{ stop }` prima di `revokeKey` e di `next`: nessun commit, ordine e audit invariati, token non revocato | `src/app/api/orders/route.ts:396-410` |

Rilievi della revisione indipendente READ-ONLY e correzioni richieste:

| # | Gravità | Stato | Sintesi |
|---|---|---|---|
| M1 | Media | **CORRETTO** | Il requisito «conteggio dopo `trim()`» non aveva test. Aggiunti: 230 caratteri utili + 70 spazi finali → 200 con 230 caratteri salvati; 50 spazi iniziali + 241 caratteri utili → 400 |
| L1 | Bassa | **CORRETTO** | Il confine di 240 non era provato su C1–C4. Aggiunto: C1–C4 con esattamente 240 caratteri → 200 |
| L2 | Bassa | **CORRETTO** | Il 400 per tipo non valido era provato solo su C1–C4. Aggiunto: C5 con `cancelReason` numerico → 400 con messaggio di tipo non valido |
| L3 | Bassa | **ANNOTATO** | La validazione della motivazione può restituire **400 prima** del controllo dello stato dell'ordine. Su un ordine già CONSEGNATO o cancellato, una motivazione oltre il limite dà 400 invece del precedente 409. Il rifiuto resta senza scritture; cambia solo il codice di errore |
| L4 | Bassa | **ANNOTATO** | Il fallback senza `Intl.Segmenter` conta i code point e non è coperto da test: Node 24.22.0 ha `Intl.Segmenter` (verificato), quindi il ramo non viene eseguito. Può essere più restrittivo per alcuni grafemi composti. Non è un difetto: nessun testo oltre il limite passa |
| L5 | Bassa | **CORRETTO** | `docs/qualita-e-rilascio.md` §3.4, `docs/audit-engineering-qa.md` §2.3.4 e questo verbale documentano ora il limite di 240, il conteggio Unicode, il 400 per tipo non valido e il fallback |

Test (`tests/unit/r5-cancel-reason.test.ts`, 13 test):

| Test | Atteso | Esito |
|---|---|---|
| C5, 240 caratteri multibyte | 200, motivo salvato intero | PASS |
| C5, 240 emoji (480 unità UTF-16) | 200: si contano i grafemi, non le unità | PASS |
| C5, 241 caratteri | 400, ordine in `delivering`, audit vuoto | PASS |
| C5, 241 emoji | 400 | PASS |
| C1–C4, motivo di 500 caratteri | 400, ordine in `confirmed` | PASS |
| Numero, oggetto e `null` | 400 con messaggio di tipo non valido | PASS |
| C1–C4 senza motivo | 200 con `cancelReason: ""` e audit completo | PASS |
| C5 senza motivo e con soli spazi | 400, nessuna modifica | PASS |
| Senza token motivo lungo / con token | 401 / 400: precedenza R4 intatta | PASS |
| M1: 230 utili + 70 spazi finali | 200, salvati 230 caratteri | PASS |
| M1: 50 spazi iniziali + 241 utili | 400, ordine fermo in `delivering` | PASS |
| L1: C1–C4 con 240 caratteri | 200, motivo salvato intero | PASS |
| L2: C5 con motivo numerico | 400 con messaggio di tipo non valido | PASS |

Verifiche locali (25 dicembre 2026, working tree R5): `npx tsc --noEmit` exit 0; `npm run lint` exit 0; `npm run test` **145 passati, 14 saltati** (12 file passati, 2 saltati; i 14 Redis sono saltati perché `.env.local` non è configurato); `npm run build` exit 0; `git diff --check` exit 0. Playwright non rieseguito: il client ha già `maxLength={240}` e la modifica aggiunge solo rifiuti lato server.

Nota di processo (25 dicembre 2026): la revisione READ-ONLY ha dato **NEEDS WORK** sulle lacune M1, L1 e L2. Le lacune sono corrette e la documentazione L5 è aggiornata. R5 non era chiuso in quella data e attendeva una nuova revisione indipendente READ-ONLY. **Superato il 26 dicembre 2026:** R5 è incluso nel commit `68162f1`, coperto dai test unitari/Redis e dalla CI run `51950201744`; su Preview la validazione del motivo è verificata (PASS, §12.5). Stato aggiornato in §12.

**Aggiornamento 27 dicembre 2026:** R5 e R6 sono **PASS** su Preview; R1–R10 sono **PASS**; R6 chiuso con token scaduto e `iat` futuro (§12.3, §12.5).

## 12. R5–R10 — commit, CI e verifica funzionale Preview (26 dicembre 2026; aggiornamento R6 del 27 dicembre 2026)

### 12.1 Commit e CI

- Commit `68162f1f8962ed8ecf4109dbbc15b633ae8fc03e` (`fix: complete Fase 2 audit findings R5-R10`), branch `feat/fase2-macchina-stati-sicurezza-qa`, pushato su `origin` (stesso SHA). 19 file: 11 modificati e 8 nuovi, 1581 inserzioni e 51 cancellazioni. Contiene R5–R10, le correzioni R1–R4 (come commit antenati) e l'aggiornamento documentale R5. Working tree pulito dopo il commit.
- Commit documentali locali non pushati: `75bee4ac49c00fc12797d3f579ae8fb32909e10c` (`docs: finalize Fase 2 Preview verification record`) e `15806b7a141ad2c7adb26338c97b762b699f31b1` (`docs: update Fase 2 final Preview verification`). `origin` resta `68162f1`; il presente aggiornamento R6 del 27 dicembre 2026 è nel working tree e non è committato.
- CI GitHub Actions: run `51950201744`, evento `push`, SHA `68162f1`, branch `feat/fase2-macchina-stati-sicurezza-qa`, stato **completed/success** (creata il 26 dicembre 2026 12:50:37 UTC, conclusa 12:55:39 UTC), https://github.com/tanoange/WebSite-Git/actions/runs/51950201744.

| Job | Esito | Step chiave |
|---|---|---|
| `quality` (Lint, typecheck, unit test, build) | **success** | Lint, Typecheck, Unit and API tests (Vitest), Build, Audit dipendenze tutti success |
| `redis-integration` (Redis reale effimero + SRH) | **success** | Preflight SRH success; Redis integration tests success; **Verify Redis test report (15 passed, 0 skipped, 0 failed) success** |
| `e2e` (Playwright, Chromium, storage memory) | **success** | Install Chromium success; E2E tests (Playwright) success |

- R10: `.github/workflows/quality.yml:103` riporta «Verify Redis test report (15 passed, 0 skipped, 0 failed)» e `:108` `const expectedPassed = 15;`. Il controllo fail-closed è alle righe 148–156 (messaggio di errore alla riga 158) e richiede tutte le condizioni: `report.success === true`, `total === 15`, `passed === 15`, `skipped === 0`, `failed === 0`, `failedSuites === 0`, `summary.todo === 0`.
- Limite noto: il download dei log completi richiede autenticazione (`403`); il conteggio esatto 15 passati / 0 saltati / 0 falliti è garantito dallo step bloccante, risultato `success`.
- Evidenze locali: `tsc --noEmit`, `npm run lint`, `npm run build` e `git diff --check` exit 0 raccolti durante R5–R10 sul contenuto poi confluito nel commit `68162f1` e non rieseguiti in questa attività documentale. `npm run test:unit` è stato rieseguito il 27 dicembre 2026 sul working tree corrente (solo storage in memoria, nessun accesso Preview): **16 file passati, 186 test passati, 0 falliti**. I 15 test di integrazione Redis sono dichiarati 15 (`redis-concurrency` 13 + `redis-fault-injection` 2) e non sono stati eseguiti in locale perché `.env.local` non è configurato; nella CI run `51950201744` lo step bloccante riporta «15 passed, 0 skipped, 0 failed». **Conteggio dichiarato:** 201 test (186 unitari + 15 di integrazione); **risultati effettivi disponibili:** 186/186 unitari in locale (27 dicembre 2026) e 15/15 integrazione in CI (run `51950201744`). Il precedente «186 passati, 15 saltati» era il risultato locale di `npm run test` senza Redis, non un conteggio diverso di test. I test R5–R10 sono coperti dai test unitari (`r5-cancel-reason` 13, `r6-token-format` 17, `r7-security-headers` 6, `r8-reset-demo` 9, `r9-idempotency-persistence` 9), dai test Redis (`redis-concurrency` 13 + `redis-fault-injection` 2) e dai test E2E R8 (4 test distinti, eseguiti su 2 viewport per un totale di 8 esecuzioni; categoria separata). Il totale **201** resta 186 unitari + 15 integrazione Redis e non include gli E2E. I test unitari sono stati rieseguiti il 27 dicembre 2026; Redis ed E2E non sono stati rieseguiti in questa attività.

### 12.2 Preview di `68162f1`

- URL: https://785451ef94dfc648f9afb6817434004365fd9eab5c18694c-5ia4alomb.vercel.app
- Deployment ID: `dpl_9gQvhuQqDzQSNvAq4WYch61wH9EV`, progetto `prj_Ot4gabFlT2OGCjd5I2Qbg6Hrx3Ay` (`website-4eb9/785451ef94dfc648f9afb6817434004365fd9eab5c18694c`), target **preview**, stato **READY**, creato il 26 dicembre 2026 13:08:25 UTC (14:08 Europe/Rome).
- Sorgente: clone `/Users/tanoange/Desktop/Fase2-clean` pulita al commit `68162f1`, deploy CLI esplicito `vercel deploy --yes --target=preview --scope website-4eb9`. Metadati Git del deployment vuoti (integrazione Git del progetto non collegata). Evidenza dell'artefatto: gli header HTTP di `/` e `/api/orders` (incluso `upgrade-insecure-requests` e `X-Powered-By` assente) dimostrano la presenza dei marcatori R7; il messaggio R8 «solo in questo browser» presente nel chunk client `/app/page-8815e29046369f2a.js` dimostra la presenza del messaggio R8. Questi elementi sono compatibili con il codice del commit distribuito, ma non dimostrano da soli l'identità integrale del commit, dato che i metadati Git del deployment sono vuoti (l'identità della sorgente resta garantita dalla clone pulita al commit `68162f1` e dal deploy CLI).
- Variabili Preview: presenti `KV_REST_API_URL`, `KV_REST_API_TOKEN`, `ORDERS_REDIS_KEY` (`piennolo:orders:test`), `ADMIN_RESET_SECRET`, `DEMO_RESET_TOKEN`, `OPERATOR_PIN`, `OPERATOR_SESSION_SECRET`, `OPERATOR_ID`; `ORDERS_STORAGE` e `DISABLE_DEMO_RESET` assenti. Nessuna variabile modificata; valori non letti né stampati.
- Production: **invariata**. Deployment attivo sempre `dpl_AtbHe1XaeMw81QPY9jKEMqWKVtq1` (`a16kc5j3a`, 24 dicembre 2026), alias `https://785451ef94dfc648f9afb6817434004365f.vercel.app`.

### 12.3 Risultati funzionali sulla Preview

Test eseguiti esclusivamente sull'URL Preview indicato, con richieste HTTP e Chromium headless (Playwright) dalla clone locale. Nessun accesso a Production, nessun reset demo valido, nessuna modifica di codice, configurazione o variabili. Nella prima sessione le credenziali di test non erano disponibili in modo sicuro (R4 e R5 BLOCKED, R6 e R7 parziali). Nella seconda sessione del 26 dicembre 2026 il PIN operatore è stato fornito dall'utente tramite input nascosto, senza echo né salvataggio su file, e non è stato stampato (§12.5). La tabella riporta lo stato finale dopo le sessioni.

| Test | Esito | Procedura e risultato osservato | Limiti / parti non verificate |
|---|---|---|---|
| R1 Privacy | **PASS** | `GET /api/orders` senza autenticazione → HTTP 200; proiezione pubblica con sole chiavi `id, code, slot, items, subtotal, deliveryFee, total, status, createdAt, updatedAt, etaAt, source, deliveredAt, scheduledDate`; nessun campo `customerName`, `phone`, `address`, `note`, `cancelledBy`, `cancelReason`, nessun token o segreto. `GET /` → HTTP 200, nessun riferimento sensibile nella pagina | Verificata solo la vista pubblica; la vista operatore richiede credenziali |
| R2 Documentazione | **PASS** | Confronto tra commit `68162f1`, run `51950201744` e documenti: riallineato il 26 dicembre 2026 in `75bee4a` e `15806b7`; aggiornato il 27 dicembre 2026 con esito R6 PASS, HEAD reale `15806b7`, stato dei commit e conteggio test (186 unitari + 15 integrazione, distinti). `docs/rilasci.md` non modificato (registra solo promozioni in Production, nessuna avvenuta) | Presente aggiornamento 27 dicembre 2026 non committato; in attesa di revisione indipendente. Nessun R6 BLOCKED residuo |
| R3 CI | **PASS** | Run `51950201744` su `68162f1`: `completed/success`; job `quality`, `redis-integration`, `e2e` tutti `success`; step Redis «15 passed, 0 skipped, 0 failed» `success` | Log completi non scaricabili senza autenticazione (`403`); conteggio garantito dallo step bloccante |
| R4 Autenticazione e cancellazione | **PASS** | Prima sessione: `PATCH cancel` senza token → HTTP 401 «Autenticazione operatore richiesta.»; Bearer con 1 segmento, 3 segmenti o firma non valida → HTTP 403 «Credenziale non valida.». Seconda sessione con PIN operatore valido (§12.5): login **HTTP 200**; cancellazione autenticata di O1 (`OP-1046`) con body spoof `cancelledBy: "spoof-hacker"`, `cancelAuthorized: true`, `cancelledFrom: "fake"` → **HTTP 200**, `status: cancelled`, `cancelledFrom: confirmed`, `cancelledBy` uguale all'`operatorId` della sessione (spoof ignorato); logout **HTTP 200** `revoked: true`; riuso del token revocato su O2 (`OP-1047`) → **HTTP 403** «Credenziale revocata.»; O2 rimasto `confirmed`, audit `NO_AUDIT` | Nessun limite per R4 su Preview |
| R5 Limite `cancelReason` | **PASS** | Seconda sessione con sessione valida (§12.5): O3 (`OP-1048`, C1–C4) motivo 241 caratteri → **HTTP 400** «troppo lungo (max 240 caratteri)»; 240 caratteri → **HTTP 200**, `cancelled`, `reasonLen: 240`. O4 (`OP-1049`, C5 in `delivering`) 241 emoji → **HTTP 400** troppo lungo; 240 emoji → **HTTP 200**, `cancelled`, 480 unità UTF-16 = **240 grafemi**. O5 (`OP-1050`, C1–C4) motivo numerico, `null` e oggetto → **HTTP 400** «Motivo della cancellazione non valido.», poi motivo vuoto `""` → **HTTP 200**, `cancelled`, `reasonLen: 0`. O6 (`OP-1051`, C5 in `delivering`) motivo vuoto e soli spazi → **HTTP 400** «Per cancellare da IN CONSEGNA serve un motivo.»; numerico e `null` → **HTTP 400** tipo non valido; 241 emoji → **HTTP 400** troppo lungo; motivo valido → **HTTP 200**, `cancelled`. Dopo i rifiuti: ordine nello stato precedente e audit `NO_AUDIT`; `cancelledBy` = sessione | Nessun limite per R5 su Preview |
| R6 Token e rate limit | **PASS** | Preview `dpl_9gQvhuQqDzQSNvAq4WYch61wH9EV`: token scaduto — login `2026-12-26T15:20:06Z`, scadenza `2026-12-26T15:50:06Z`, `DELETE` `2026-12-26T15:52:36Z` → **HTTP 401** «Credenziale scaduta.» (1 tentativo); `iat` futuro — C1 **HTTP 200** `revoked=true`, C2 **HTTP 401** «Credenziale scaduta.», T con `iat = now + 600` secondi ed `exp` già scaduto → **HTTP 403** «Credenziale non valida.». Firma con `issueOperatorSession`, segreto Preview inserito dal titolare tramite input nascosto, token non stampati né salvati. Già verificati: Bearer malformati (1 segmento `abc`, 3 segmenti `aa.bb.cc`, 2 segmenti con firma errata) → **HTTP 403** «Credenziale non valida.»; token assente → **HTTP 401**; token revocato → **HTTP 403** «Credenziale revocata.»; rate limit login 10×401 e 11ª **HTTP 429** con `Retry-After: 60` | Nessun limite per R6 su Preview; nessuna richiesta a `/api/orders` durante il test; nessun ordine modificato |
| R7 Security headers | **PASS** | Su `/` e `/api/orders`: `Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests` (senza `unsafe-eval` in Preview); `X-Frame-Options: DENY`; `X-Content-Type-Options: nosniff`; `Referrer-Policy: strict-origin-when-cross-origin`; `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`; `Cross-Origin-Opener-Policy: same-origin`; `X-Powered-By` assente; `Strict-Transport-Security` presente (non requisito bloccante R7). Seconda sessione: due login riusciti **HTTP 200** con **`Cache-Control: no-store`** (§12.5) | Nessun limite per R7 su Preview |
| R8 Reset Demo | **PASS** | UI Preview con Chromium headless (390 e 1440 px). Clic su «Reset Demo» senza credenziali: `POST /api/demo/reset` senza `authorization` né `x-demo-reset-token` → HTTP 401; messaggio «Reset demo non consentito dal server (HTTP 401: Autenticazione richiesta per il reset demo.): la demo è ripartita solo in questo browser, la lavagna condivisa non è stata resettata.»; nessun messaggio di successo; fallback locale con `OP-1044` nascosto e ricomparsa dopo polling (circa 3 s); elenco server invariato (8 ordini prima e dopo). Con `POST /api/demo/reset` e `GET /api/orders` interrotti solo nel browser: messaggio «Server non raggiungibile: la demo è ripartita solo in questo browser, la lavagna condivisa non è stata resettata.»; nessun falso successo | Nessun reset valido eseguito; il token valido non è stato usato |
| R9 Idempotenza Redis | **PASS** | Chiave `test-preview-R5-R10-68162f1-a-1798291080` con payload P1 → HTTP 201 `OP-1044` (`ord-my4g2v0c-968gg`, `confirmed`); stessa chiave e P1 → HTTP 200, `replay: true`, stesso ordine; stessa chiave e payload diverso → HTTP 409 «Chiave di idempotenza già usata con un payload diverso.»; chiave nuova `test-preview-R5-R10-68162f1-b-1798291080` → HTTP 201 `OP-1045` (`ord-my4g2wf4-v9w8h`); replay di P1 dopo 2 s → HTTP 200 stesso ordine; `GET /api/orders` contiene entrambi (8 ordini totali al momento del test) | Persistenza verificata su Redis Preview (`piennolo:orders:test`) con replay e GET; il ramo file di R9 si verifica solo in locale/unità. Gli ordini di prova non sono rimovibili senza credenziale admin o reset (vietati) |
| R10 Gate CI | **PASS** | `.github/workflows/quality.yml:103` «15 passed, 0 skipped, 0 failed» e `:108` `expectedPassed = 15`; controllo fail-closed (righe 148–156, messaggio di errore alla riga 158) su `report.success === true`, `total === 15`, `passed === 15`, `skipped === 0`, `failed === 0`, `failedSuites === 0`, `summary.todo === 0`. Nella run `51950201744` lo step è `success` | Coerente con i 15 test Redis del commit `68162f1` |

### 12.4 Dati residui, distinzione delle evidenze e discrepanze aperte

- Dati residui sulla sola Preview condivisa (`piennolo:orders:test`): la lavagna contiene ora **14 ordini**: gli **8 ordini preesistenti `OP-1038`–`OP-1045`**, rimasti invariati (`OP-1038=delivered`, `OP-1039=delivering`, `OP-1040=preparing`, `OP-1041=preparing`, `OP-1042=cancelled`, `OP-1043=delivered`, `OP-1044=confirmed`, `OP-1045=confirmed`), più **6 ordini di test** creati nella seconda sessione Preview del 26 dicembre 2026 (`OP-1046`–`OP-1051`, tabella §12.5). Cinque ordini di test risultano `cancelled` (per le prove R4/R5); **`OP-1047` resta `confirmed` intenzionalmente** come ordine di controllo per i tentativi non autorizzati e con token revocato. Gli ordini di test hanno cliente «TEST R4-R7 Preview», telefono fittizio `000 000 0000`, indirizzo «Via Test 1, Preview», nota interna «TEST R4-R7 commit 68162f1 - non ordine reale», non esposta dalla proiezione pubblica. Gli ordini `OP-1044` e `OP-1045` creati nella sessione precedente non sono stati modificati. Nessun reset demo valido eseguito (vietato); nessun ordine o dato reale usato; Production non toccata.
- Evidenze CI/unitari/Redis (run `51950201744`, Vitest, 15 test Redis su Redis effimero + SRH, E2E CI in storage memory), evidenze locali e evidenze funzionali Preview (tabelle §12.3 e §12.5) sono categorie distinte e non si sostituiscono. La seconda sessione Preview ha eseguito solo richieste HTTP verso l'URL Preview (§12.5); nessun test locale o CI aggiuntivo, nessun reset, nessuna modifica a codice, configurazioni o variabili. Il PIN operatore è stato fornito dall'utente tramite input nascosto, senza echo e senza salvataggio su file o log; PIN, token, cookie e header di autenticazione non sono stati stampati. Questo aggiornamento documentale è solo documentale. Le evidenze R6 derivano da richieste HTTP alla sola Preview `dpl_9gQvhuQqDzQSNvAq4WYch61wH9EV` e dalla firma locale con `issueOperatorSession` e segreto inserito dal titolare tramite input nascosto; C1 ha revocato solo il JTI sintetico; il TTL effettivo della revoca è `max(1, exp - now)` e non supera i 120 secondi del token di controllo. C2 e T non producono scritture Redis perché falliscono la verifica precedente; nessun ordine è stato toccato.
- Discrepanze aperte: **nessuna** su R6. R6 è **PASS** su Preview (token scaduto e `iat` futuro, §12.3 e §12.5); R1–R10 sono **PASS**. Restano soggetti a chiusura: il presente aggiornamento del verbale (27 dicembre 2026) non è committato; la CI verde è la run `51950201744` su `68162f1` e il HEAD `15806b7` (solo documentale) non è pushato; la revisione indipendente Reality Checker/Security Auditor e l'approvazione esplicita dell'utente restano in attesa. Il giudizio resta **NON APPROVATA / NO-GO** fino a tale revisione/approvazione, non per R6. Il precedente riferimento a §12.5 non committato è superato: §12.5 è nel commit `15806b7`.
- `docs/rilasci.md`: nessuna riga aggiunta. Il registro contiene solo promozioni in Production; in questa fase non è avvenuto nessun deploy o promozione Production e Fase 2 non è approvata.

### 12.5 Verifica funzionale Preview R4–R7 e chiusura R6 (26 dicembre 2026; aggiornamento 27 dicembre 2026)

Verifiche eseguite esclusivamente sulla Preview `dpl_9gQvhuQqDzQSNvAq4WYch61wH9EV` indicata in §12.2, via HTTP, con PIN operatore fornito dall'utente tramite finestra di input nascosta (nessun echo, nessun file, nessun log; PIN e token non stampati). Nessun accesso a Production, nessun reset globale, nessun ordine reale, nessuna modifica a codice, configurazioni o variabili. Prima di ogni mutazione l'ordine di test è stato verificato come dedicato (cliente, telefono e indirizzo di test).

Per R6 il segreto Preview è stato inserito dal titolare tramite input nascosto; i token sono stati generati in memoria con `issueOperatorSession` senza modificare il codice e senza stampare o salvare segreto/token. Le richieste R6 hanno usato solo `DELETE /api/operator/session`; C1 ha revocato esclusivamente il JTI sintetico; il TTL effettivo della revoca è `max(1, exp - now)` e non supera i 120 secondi del token di controllo. C2 e T non producono scritture Redis perché falliscono la verifica precedente; nessun ordine è stato modificato.

| Test | Esito | Prove HTTP osservate |
|---|---|---|
| R4 | **PASS completo** | Login valido **HTTP 200** (`ok: true`, token e `operatorId` presenti, non stampati). `PATCH cancel` senza token su `OP-1047` → **HTTP 401** «Autenticazione operatore richiesta.», ordine invariato (`confirmed`, `NO_AUDIT`). Cancellazione autenticata di `OP-1046` con body spoof (`cancelledBy: "spoof-hacker"`, `cancelAuthorized: true`, `cancelledFrom: "fake"`) → **HTTP 200**, `status: cancelled`, `cancelledFrom: confirmed`, `cancelledBy` uguale all'`operatorId` della sessione: spoof ignorato. Logout → **HTTP 200**, `revoked: true`. Riuso del token revocato su `OP-1047` → **HTTP 403** «Credenziale revocata.»; `OP-1047` rimasto `confirmed` e `NO_AUDIT` |
| R5 | **PASS completo** | `OP-1048` (C1–C4): 241 caratteri → **HTTP 400** «troppo lungo (max 240 caratteri)», poi 240 caratteri → **HTTP 200**, `cancelled`, `reasonLen: 240`. `OP-1049` (C5, in `delivering`): 241 emoji → **HTTP 400** troppo lungo, poi 240 emoji → **HTTP 200**, `cancelled`, 480 unità UTF-16 = **240 grafemi** (misura in grafemi). `OP-1050` (C1–C4): motivo numerico, `null` e oggetto → **HTTP 400** «Motivo della cancellazione non valido.», poi motivo vuoto `""` ammesso → **HTTP 200**, `cancelled`, `reasonLen: 0`. `OP-1051` (C5, in `delivering`): motivo vuoto e soli spazi → **HTTP 400** «Per cancellare da IN CONSEGNA serve un motivo.»; numerico e `null` → **HTTP 400** tipo non valido; 241 emoji → **HTTP 400** troppo lungo; motivo valido → **HTTP 200**, `cancelled`. Dopo i rifiuti: stato dell'ordine invariato e audit `NO_AUDIT`. `cancelledBy` derivato dalla sessione |
| R6 | **PASS completo** | Token scaduto: login `2026-12-26T15:20:06Z`, scadenza `2026-12-26T15:50:06Z`, `DELETE` `2026-12-26T15:52:36Z` → **HTTP 401** «Credenziale scaduta.» (1 tentativo; nessuna richiesta a `/api/orders`). `iat` futuro: C1 → **HTTP 200**, `revoked=true`; C2 → **HTTP 401** «Credenziale scaduta.»; T (`iat = now + 600` secondi, `exp` già scaduto) → **HTTP 403** «Credenziale non valida.». Firma con `issueOperatorSession` e segreto Preview fornito dal titolare tramite input nascosto; token non stampati né salvati. C1 revoca solo il JTI sintetico; il TTL effettivo della revoca è `max(1, exp - now)` e non supera i 120 secondi del token di controllo. C2 e T non producono scritture Redis perché falliscono la verifica precedente; nessun ordine modificato. Già verificati: token malformato → **HTTP 403**, token assente → **HTTP 401**, token revocato → **HTTP 403**, rate limit login 10 tentativi → **HTTP 401**, 11° → **HTTP 429** con `Retry-After: 60` |
| R7 | **PASS completo** | Due login riusciti nella sessione, entrambi **HTTP 200** con header **`Cache-Control: no-store`**; gli altri security header erano già verificati nella prima sessione (§12.3) |

Per R6, C1 e C2 usano la stessa firma e lo stesso segreto e restituiscono rispettivamente 200 e 401: la firma è valida e il controllo `exp` produce 401. T, con `iat` futuro ed `exp` scaduto, restituisce 403; in `src/lib/auth.ts` il controllo `iat` precede quello `exp`. Il rifiuto di T è quindi attribuibile al controllo `iat`, non a una firma errata.

Ordini di test creati nella seconda sessione (totale 6):

| Ordine | ID | Uso nei test | Stato finale |
|---|---|---|---|
| `OP-1046` | `ord-my4h051h-feerv` | R4: cancellazione autenticata con body spoof | `cancelled` |
| `OP-1047` | `ord-my4h05lv-binw7` | R4: tentativi senza token e con token revocato | **`confirmed` (intenzionalmente)** |
| `OP-1048` | `ord-my4h0g7i-xx94y` | R5 C1–C4: 241 rifiutato, 240 accettato | `cancelled` |
| `OP-1049` | `ord-my4h0p0y-b1zba` | R5 C5: 241 emoji rifiutato, 240 emoji accettato | `cancelled` |
| `OP-1050` | `ord-my4h4yju-birfa` | R5 C1–C4: rifiuti per 241 e tipi non validi, poi motivo vuoto accettato | `cancelled` |
| `OP-1051` | `ord-my4h53sw-8qcqh` | R5 C5: rifiuti per motivo vuoto/spazi/tipi/241 emoji, poi motivo valido accettato | `cancelled` |

Ordini preesistenti verificati invariati dopo i test (8): `OP-1038=delivered`, `OP-1039=delivering`, `OP-1040=preparing`, `OP-1041=preparing`, `OP-1042=cancelled`, `OP-1043=delivered`, `OP-1044=confirmed`, `OP-1045=confirmed`. La Preview contiene ora **14 ordini** (8 preesistenti + 6 di test).

## 13. Audit demo Piennolo, correzioni e nuova Preview (27 dicembre 2026)

Sessione richiesta dall'utente: audit funzionale READ-ONLY della Preview demo Piennolo, correzione dei problemi riscontrati, CI sul commit aggiornato e nuova Preview di verifica. Nessun merge e nessun deploy Production eseguiti. PIN operatore fornito dall'utente in chat, usato solo in memoria e mai stampato né salvato su file. Dati demo sintetici; Preview su Redis dedicato `piennolo:orders:test`.

### 13.1 Audit READ-ONLY sulla Preview `dpl_9gQvhuQqDzQSNvAq4WYch61wH9EV`

Strumenti: richieste HTTP e Chromium headless (Playwright) a 390 px e 1440 px verso l'URL Preview. Esiti:

| Area | Esito | Evidenza |
|---|---|---|
| Autenticazione | PASS | PIN errato → 401; PIN valido → 200 `Cache-Control: no-store`; logout → 200 `revoked: true`; riuso token revocato → 403 «Credenziale revocata.»; `GET` con token revocato → sola proiezione pubblica; sessione locale scaduta ignorata (form PIN, nessun dato personale); token solo in `sessionStorage`, assente in `localStorage` |
| Rate limit login | PASS | tentativi errati → 401 fino al limite, poi 429 con `Retry-After: 60` |
| Ordini e stati | PASS | creazione 201; bake→preparing→ready→dispatch→delivering→deliver 200 con `etaAt` invariato e `deliveredAt` registrato; PATCH con solo `status` → 409; `deliver` da `confirmed` → 409; persistenza verificata dopo `GET` |
| Idempotenza | PASS | stessa chiave e stesso payload → 200 `replay: true` stesso ordine; stessa chiave con payload diverso → 409 |
| Cancellazioni | PASS | senza credenziale → 401; C1 con sessione e motivo → 200, `cancelledBy` uguale all'operatore del token; C5 senza motivo (solo spazi) → 400; C5 con motivo e body spoof (`cancelledBy`, `cancelAuthorized`, `cancelledFrom`) → 200, spoof ignorato, `cancelledFrom: delivering`; UI: dialogo obbliga motivo e conferma |
| Privacy API pubblica | PASS | `GET /api/orders` pubblico con sole chiavi pubbliche; nessun dato personale, `cancelReason` o `cancelledBy` |
| Security header | PASS | CSP senza `unsafe-eval` e con `upgrade-insecure-requests`, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, Permissions-Policy, COOP, `X-Powered-By` assente |
| UI 390/1440 | PASS | apertura, 3 tab, 5 colonne, validazione form vuoto con messaggi, nessun errore pagina, nessuno scroll orizzontale della pagina |
| Reset Demo | PASS (parziale) | da UI senza token → 401, messaggio «la demo è ripartita solo in questo browser, la lavagna condivisa non è stata resettata», elenco server invariato (14 prima e 14 dopo), fallback locale attivo. Reset con `DEMO_RESET_TOKEN` valido non eseguito: token non fornito |
| Errori console | NOTA | unico errore: script toolbar `vercel.live` bloccato dalla CSP; non incide sull'app, assente in locale/CI |

### 13.2 Problemi riscontrati e correzioni

| # | Gravità | Problema | Correzione | Test |
|---|---|---|---|---|
| 1 | P2 | Ordini aperti di giorni precedenti non segnalati in lavagna: badge tab 6 ma «Lavagna Oggi 0» e «Prenotati 0»; requisito `docs/qualita-e-rilascio.md` «segnalati come arretrati» | `backlogOrders` in `src/lib/orders.ts`; banner «Ordini arretrati di giorni precedenti» in `src/components/piennolo/board-view.tsx` con codice, stato, giorno e fascia (senza dati personali); stili in `src/app/globals.css` | `tests/unit/order-backlog.test.ts` (4) + E2E in `tests/e2e/board-flow.spec.ts` (1 test × 2 viewport) |
| 2 | P2 | `GET /api/orders` autenticato (dati personali completi) rispondeva `Cache-Control: public, max-age=0, must-revalidate` | `Cache-Control: no-store` su tutte le risposte privilegiate di `src/app/api/orders/route.ts` (GET, POST, replay idempotente, PATCH e DELETE admin); risposta pubblica invariata | `tests/unit/api-orders.test.ts` (4 nuovi test + verifica su DELETE) |
| 3 | P3 | Intestazione del verbale ferma a `15806b7`/`68162f1` | Nota di aggiornamento in testa e presente §13 | Revisione documentale |
| 4 | P3 | Errore console `vercel.live` su Preview (CSP) | Nessuna modifica: è la toolbar Preview di Vercel, non l'applicazione | — |

Limiti residui: il banner segnala gli arretrati ma non offre azioni (restano nel loro giorno); arretrati e stato vanno gestiti dal banco con le azioni disponibili solo sugli ordini di oggi. Reset con token valido e scadenza temporale del token non rieseguiti in questa sessione (già PASS storico §12.5).

### 13.3 Commit, test e CI

- Commit `59ec699bd3c9919d5b20e3f0b205777e8ddbe7a3` (`fix: show backlog orders in board and no-store private API responses`), 7 file (4 sorgente/CSS, 3 test), pushato su `origin/feat/fase2-macchina-stati-sicurezza-qa`.
- Verifiche locali: `npm run lint` exit 0; `npm run typecheck` exit 0; `npm run test` 17 file passati, **194 test passati, 15 saltati** (15 test Redis di integrazione saltati in locale perché Redis non è configurato in `.env.local`); `npm run build` exit 0; test E2E mirato «arretrati» 2/2 passati (390 e 1440).
- CI GitHub Actions: run `52113294461` (workflow `Quality` #10) su `59ec699`, **completed/success** (creata 13:08:53 UTC, conclusa 13:14:02 UTC), https://github.com/tanoange/WebSite-Git/actions/runs/52113294461. Job `Lint, typecheck, unit test, build`, `Redis integration (Redis reale effimero + SRH)` con step bloccante «15 passed, 0 skipped, 0 failed», `Playwright E2E (Chromium, storage memory)` tutti `success`. Totale test: 209 (194 unitari + 15 integrazione Redis); gli E2E sono categoria separata (32 dichiarazioni + 1 nuova = 33 × 2 viewport = 66 esecuzioni).

### 13.4 Nuova Preview e collaudo

- Preview: https://785451ef94dfc648f9afb6817434004365fd9eab5c18694c-4lwe6m8qy.vercel.app, deployment `dpl_9dZxeiVT12qNT7WqVqDfsST12dZj`, target preview, stato Ready, creato il 27 dicembre 2026 14:14 Europe/Rome dal commit `59ec699` con tree pulito. Production invariata (`dpl_AtbHe1XaeMw81QPY9jKEMqWKVtq1`).
- Collaudo sulla nuova Preview: `GET /` 200 con security header; `GET /api/orders` pubblico 200 senza dati personali; login valido 200 `Cache-Control: no-store`; `GET`, `POST`, replay e `PATCH` con credenziale ora `Cache-Control: no-store`; replay idempotenza 200 stesso ordine; payload diverso 409; cancellazione 200 con `cancelledBy` dalla sessione e motivo; logout 200 `revoked: true`; reset senza token 401; banner arretrati visibile a 390 e 1440 con 6 ordini aperti del 25–26 dicembre (`OP-1039`, `OP-1040`, `OP-1041`, `OP-1044`, `OP-1045`, `OP-1047`), nessuno scroll orizzontale, nessun errore pagina; login/logout UI con dati personali dopo login e sessione solo in `sessionStorage`.
- Dati di test aggiunti alla sola Preview demo: `OP-1052` delivered, `OP-1053`–`OP-1059` cancelled, `OP-1060` cancelled; cliente/telefono/indirizzo sintetici «AUDIT …», nota «AUDIT 27-12-2026 Preview … non ordine reale». La lavagna Preview contiene 23 ordini sintetici.

### 13.5 Stato

Audit demo Piennolo completato; problemi P2 corretti, verificati in locale, CI e nuova Preview. **Nessun P0/P1 aperto.** Merge su `main` e deploy Production **non eseguiti**: richiesta autorizzazione esplicita dell'utente dopo revisione indipendente READ-ONLY del risultato finale.

## 14. Merge su `main`, deploy Production e collaudo Production (27 dicembre 2026)

Autorizzazione esplicita dell'utente: merge della feature branch, deploy Production e collaudo non distruttivo (§14.1–§14.4). Nessuna modifica a codice, Preview o Development.

### 14.1 Merge e CI

- Merge fast-forward (nessun force): `main` locale e `origin/main` = `a22aeb6b0c71b43636b540cb67b3713cf0ca9127`; push `871ef2c..a22aeb6`; working tree pulito al momento del deploy.
- CI su `a22aeb6`: run `52115423911` (branch `feat/fase2-macchina-stati-sicurezza-qa`) e run `52120581355` (branch `main`), entrambe **completed/success**; job `Lint, typecheck, unit test, build`, `Redis integration` e `Playwright E2E` tutti `success`.

### 14.2 Deploy Production

- Deployment finale: `dpl_EgiCaufXbphTWyoPWsokjJjXW4pY`, URL `https://785451ef94dfc648f9afb6817434004365fd9eab5c18694c-lkasyv7zt.vercel.app`, stato **Ready** (build 17s, 26s al Ready, nessun errore), alias Production `https://785451ef94dfc648f9afb6817434004365f.vercel.app` e `...-website-4eb9.vercel.app` aggiornati (HTTP 200).
- Deployment precedente `dpl_GiL9nT7A5851yrL3j7NJvfJc4PnG` è stato sostituito: il login non era verificabile perché `OPERATOR_PIN`, di tipo Secret, non è leggibile con `vercel env pull` (valore `[encrypted]`, login 401). L'utente ha poi impostato un PIN noto e ha autorizzato il nuovo deploy.
- I metadati Git del deployment restano vuoti: il progetto Vercel non è collegato a Git, quindi non esiste auto-deploy e la prova dello SHA è il `main` locale pulito al momento del `vercel deploy --prod`.
- Variabili Production (9, valori non letti né stampati): `ADMIN_RESET_SECRET`, `OPERATOR_ID`, `OPERATOR_SESSION_SECRET`, `OPERATOR_PIN` (tipo Secret) e `KV_URL`, `KV_REST_API_URL`, `KV_REST_API_TOKEN`, `KV_REST_API_READ_ONLY_TOKEN`, `REDIS_URL` (tipo Config, condivise). Nessuna variabile modificata in questa fase.

### 14.3 Collaudo Production (non distruttivo)

PIN inserito dall'utente con input nascosto; token solo in memoria; nessun valore stampato o salvato. 45 controlli, **45 PASS, 0 FAIL**.

| Area | Esito | Evidenza |
|---|---|---|
| Home Production | PASS | HTTP 200 |
| Header di sicurezza | PASS | CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, Referrer-Policy, Permissions-Policy presenti |
| API pubblica `GET /api/orders` | PASS | HTTP 200, 4 ordini, nessun dato personale |
| Login PIN valido | PASS | HTTP 200, token HMAC emesso con `expiresAt` a 30 minuti |
| Lettura autenticata | PASS | HTTP 200, dati completi, `Cache-Control: no-store` |
| Stati ordini e tracking | PASS | `{"preparing":2,"delivering":1,"delivered":1}`, codici e stati leggibili (primo `OP-1041`) |
| Ordini arretrati | PASS | 0 aperti di giorni precedenti |
| Logout API e revoca | PASS | DELETE 200 `revoked: true`; GET con lo stesso token restituisce solo la proiezione pubblica senza dati personali |
| Lavagna e viste banco | PASS | Tab Banco, campo PIN, Lavagna Oggi e Prenotati Prossimi Giorni renderizzati; login da UI mostra lo stato operatore e nasconde il campo PIN |
| Tracking lato cliente | PASS | Vista Tracking renderizzata a 1440px e 390px |
| Logout da UI | PASS | Torna il campo PIN e la sessione è rimossa da `sessionStorage` |
| Responsive 1440×900 e 390×844 | PASS | Nessun overflow orizzontale in login, lavagna e tracking; nessun errore pagina |
| Dati Production | PASS | Nessun ordine creato, modificato o cancellato; nessun reset |

### 14.4 Limiti residui

- `OPERATOR_PIN` è di tipo Secret: il valore resta illeggibile anche in seguito (nemmeno con `vercel env pull`). Per cambiarlo serve impostarlo di nuovo dalla dashboard o con `vercel env add` e rifare un deploy.
- Deployment senza SHA Git nei metadati (progetto non collegato a Git): la tracciabilità dello SHA dipende da git locale e dal registro di questo verbale.
- Rate limit login: 10 tentativi per minuto per IP.
- Nessun test di carico, nessun test su browser diversi da Chromium e nessun test su Safari/iOS in questa sessione.
- Verifica eseguita dallo stesso agente che ha coordinato le correzioni: non è una certificazione indipendente.

### 14.5 Stato

Collaudo Production completato: **45 PASS, 0 FAIL, nessun controllo NOT TESTED**. Demo pronta per la presentazione. Registro aggiornato in `docs/rilasci.md`. Nessun rollback eseguito.
