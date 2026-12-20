# Strategia Operativa — Autofficine a Legnano

Fonte dati: `leads/autofficine-legnano.json` (43 attività, 0 con sito web).

## 1. Lettura dei dati

| Categoria | Numero |
|---|---|
| Officina autoriparazioni | 29 |
| Carrozzeria | 6 |
| Meccanico e assistenza automobili | 2 |
| Negozio di pneumatici | 1 |
| Autoriparatore | 1 |
| Concessionario auto | 1 |
| Altro (ufficio aziendale, fornitore materie plastiche, libreria per bambini) | 3 |

- **Nucleo di 38 officine meccaniche e gommisti** + **6 carrozzerie** (settore con logica diversa: sinistri, assicurazioni, tempi di fermo).
- **Nessuna attività ha un sito web.** Il canale di contatto è Google Maps, telefono e passaparola.
- Le 3 attività "Altro" sono rumore di scraping da escludere (la libreria "Officina delle idee" ha ingannato la query).
- Molte ditte sono a conduzione familiare o con nome di persona (es. "Pagani Stefano", "Toia Carlo", "Barone Carlo"): il titolare è anche il meccanico, non ha un ufficio dedicato.
- Due grossi marchi in zona (Pirelli, Galbersanini, Castrol Service): possono avere più struttura, ma restano senza sito.

## 2. Il Problema Operativo Nascosto

Le officine di Legnano perdono ore e clienti in **tre punti che il titolare non misura**:

1. **La gestione dei lavori vive su carta, lavagna e WhatsApp.** Quando il cliente chiama "a che punto è la mia macchina?", il titolare o un meccanico lascia la postazione per rispondere. Con 3-4 auto in lavorazione e ricambi in attesa, il cliente viene ricontattato solo a lavoro finito, o peggio non viene avvisato e l'auto resta in cortile.
2. **Il telefono interrompe il lavoro.** Preventivi al telefono, appuntamenti presi a voce, richieste "quanto costa il tagliando?", "avete posto domani?", "posso portarla alle 8?" — tutte telefonate ripetitive che nessuno traccia. Il risultato tipico: doppie prenotazioni o buchi in officina.
3. **Preventivi e conti a voce, senza storico.** Il preventivo si fa a parole o su un foglio. Il cliente non ha nulla di scritto, il titolare non ricorda quanto aveva detto, e quando arriva il conto nascono discussioni o sconti non voluti. Inoltre i lavoretti consigliati ("tra 5.000 km la cinghia") si perdono: nessun richiamo automatico, quindi niente lavoro ripetuto.

**Dove si perde denaro ogni settimana:** 1-2 ore/giorno del titolare o dell'addetto alla reception al telefono e su WhatsApp, auto che restano ferme in attesa di un preventivo o di un pezzo senza che il cliente lo sappia, e clienti persi per mancato richiamo.

**Dato chiave per la vendita:** nessuna delle 43 attività ha un sito. Chi arriva da Google Maps trova solo numero di telefono e orari. Non si tratta di vendere "un sito", ma di sostituire telefono e carta con strumenti che fanno risparmiare tempo da subito.

## 3. Tre Micro-Tool AI su Misura

Tutti sono web-app interne semplici, da usare su Mac, iPad o telefono in officina. Nessun sito pubblico obbligatorio.

### Tool A — "Lavagna Officina" (tracciamento lavori in tempo reale + avvisi al cliente)
- Dashboard con le auto in officina divise per stato: *In attesa ricambio*, *In lavorazione*, *Pronto per il ritiro*, *Consegnato*.
- Per ogni auto: cliente, targa, lavoro, meccanico assegnato, ora prevista di consegna.
- **AI**: genera in automatico il messaggio WhatsApp/SMS per il cliente ("La tua auto è pronta", "Siamo in attesa del ricambio, ti aggiorniamo giovedì").
- **Valore mostrato**: il titolare a fine giornata vede quante auto sono ferme in attesa e da quanti giorni. Il cliente smette di chiamare in officina.
- **Prezzo suggerito**: 250-300 €/mese.

### Tool B — "Reception AI" (gestione appuntamenti e promemoria automatici)
- Calendario appuntamenti per meccanico e per ponte sollevatore; capienza giorni con eventuale auto di cortesia.
- **AI**: modulo web o WhatsApp dove il cliente scrive il problema e chiede un orario; l'AI propone gli slot liberi e compila la scheda.
- **Promemoria automatico** il giorno prima ("Domani alle 8:30 il tagliando della tua Panda") per ridurre i no-show e i buchi.
- **Valore mostrato**: riduce le telefonate ripetitive e i buchi in agenda; il titolare vede l'agenda piena senza stare al telefono.
- **Prezzo suggerito**: 300-350 €/mese.

### Tool C — "Preventivo Facile" (calcolatore preventivi rapido con storico e richiami)
- Listino servizi (tagliando, freni, cinghia, cambio gomme, ecc.) con ore e ricambi già preimpostati.
- In 30 secondi si compone il preventivo e si invia al cliente come PDF/WhatsApp con il logo dell'officina; il cliente accetta o rifiuta.
- **AI**: dal messaggio del cliente ("mi fa rumore allo sterzo") suggerisce la voce di listino e stima l'ordine di prezzo.
- **Storico clienti**: targa, ultimi lavori, km, scadenze. Al momento giusto l'AI genera il messaggio di richiamo ("È ora del tagliando").
- **Valore mostrato**: niente più preventivi a voce né discussioni; i lavori consigliati diventano richiami automatici che portano in officina.
- **Prezzo suggerito**: 250-350 €/mese.

Ogni tool può essere venduto singolarmente o in bundle a **600-750 €/mese** per i due più richiesti (A + C).

## 4. Target prioritario

- **Prima fascia (19-20 officine)**: officine autoriparazioni indipendenti e a nome di persona, senza sito, con titolare presente in officina. Massimo bisogno, decisione rapida.
- **Seconda fascia (6 carrozzerie)**: hanno un flusso più complesso (pratiche assicurative, tempi di fermo), il Tool A è il più adatto ma il ciclo di vendita è più lungo.
- **Da valutare a parte**: Pirelli e grandi marchi (hanno struttura più grande, potrebbero avere già software gestionali).
- **Escludere**: le 3 attività non del settore.

## 5. Approccio di Vendita Diretto

1. **Visita a freddo in officina, mai in orario di punta.** Mattina tra le 9 e le 10 o pomeriggio tra le 15 e le 16, quando il flusso è calmo.
2. **Apri con una domanda, non con il prodotto:** «Quante volte al giorno la chiamano per sapere se l'auto è pronta? E quante auto le restano ferme in attesa di un pezzo senza che il cliente lo sappia?»
3. **Mostra dal vivo sul tuo iPad** il tool con dati di esempio di un'officina di Legnano. Cambia stato a un'auto e genera il messaggio WhatsApp: «Questo lo fa in 5 secondi. Lei quanto ci mette oggi?»
4. **Calcolo del risparmio:** 1 ora al giorno × 22 giorni = 22 ore/mese; anche a 30 €/ora sono 660 €/mese di tempo del titolare, più i clienti richiamati. Il canone da 300 €/mese si ripaga con un solo lavoretto in più al mese.
5. **Prova gratuita in officina:** lascia il tool caricato con 2-3 auto reali per una settimana. Se il titolare smette di usarlo, la vendita è già persa; se lo usa, il canone si chiude da solo.
6. **Non vendere "AI"**: vendi «meno telefonate, nessuna auto dimenticata, niente preventivi a voce».

## 6. Stop

Non è stato modificato nulla in `src/`. In attesa della scelta dell'utente su quale Micro-Tool costruire.
