# Analisi specifica — Pizzeria 'O Piennolo, Legnano

Fonti: `leads/pizzerie-legnano-senza-sito.json`, ricerca web su Google Maps, sito `pizzeria-o-piennolo.it`, Just Eat, Deliveroo, Tripadvisor. Dati letti in data odierna; valutazioni e prezzi possono cambiare. Le cifre di ROI sono ipotesi dichiarate.

## 1. Carta d'identità

| Campo | Valore |
|---|---|
| Nome | Pizzeria 'O Piennolo |
| Indirizzo | Corso Giuseppe Garibaldi 145, 20025 Legnano (MI) |
| Telefono | +39 351 837 7625 |
| Categoria Maps | Pizza da asporto (takeaway) |
| Sito su Google Maps | **non indicato** (il file scraper lo segna senza sito) |
| Sito reale trovato | `pizzeria-o-piennolo.it` (menu con pulsante "Ordina online" verso Just Eat) |
| Google Maps | 4,7 su 5, 407 recensioni |
| Just Eat | circa 3,9 su 5, 250+ recensioni; minimo 10 €, consegna 2 €, 15% di sconto su alcuni articoli, Carta Fedeltà |
| Deliveroo | 4,1 su 5, 56 recensioni; consegna "Delivered by Pizzeria O' Piennolo" (la pizzeria ha rider propri) e nessun tracciamento ordine per il cliente |
| Orari | Pranzo 11:45-14:00, cena 18:45-22:30, 7 giorni; domenica solo cena |
| Sala | Locale piccolo (una recensione parla di 2 tavoli) |
| Prezzi menu | Margherita 6,50 €, Marinara 5,50 €, pizze speciali 10-12 €, panuozzi 10 € |

## 2. Dove si può operare (i buchi trovati)

1. **Il sito non è collegato al profilo Google Maps.** 407 recensioni a 4,7 sono il miglior biglietto da visita della pizzeria, ma chi la trova su Maps non vede il sito né un pulsante per ordinare diretto. Il sito esiste: va solo aggiunto al profilo e reso un vero canale d'ordine.
2. **La reputazione è divisa in tre.** Su Google 4,7; su Just Eat 3,9; su Deliveroo 4,1. Il cliente abituale che ordina da Just Eat vede 3,9. Le recensioni positive delle consegne non finiscono su Google e non vengono chieste dopo il ritiro.
3. **Due piattaforme di delivery più il telefono.** La pizzeria paga commissioni su Just Eat e Deliveroo, in più fa sconti e consegna a 2 €. Ha già i rider propri (Deliveroo dichiara consegna fatta dalla pizzeria), quindi può consegnare diretto senza intermediari. Il canale diretto però non esiste.
4. **Picco pranzo e cena con comande su tre canali.** Telefono, Just Eat, Deliveroo e ritiro in locale nello stesso momento. I rider sono propri ma non c'è tracciamento ordine per il cliente (lo dice la scheda Deliveroo). Ci sono ordini persi o in ritardo senza avviso.
5. **Nessun elenco clienti proprio.** La "Carta Fedeltà" esiste su Just Eat, quindi i dati del cliente restano nella piattaforma. Chi ordinerebbe di nuovo non viene richiamato dalla pizzeria.

## 3. Quattro Micro-Tool AI vendibili

Tutte le cifre sono ipotesi da sostituire con i numeri reali della pizzeria. Ipotesi base: 40 ordini delivery a settimana, scontrino medio 22 €, commissione media piattaforme 25%, 4,3 settimane al mese. Delivery mensile = 40 × 22 × 4,3 = 3.784 €; commissioni = circa 946 €/mese.

### Tool 1 — "Ordina Diretto" (ordine diretto su WhatsApp + menu digitale)
- **Cosa fa:** bottone "Ordina su WhatsApp" sul sito e sulla scheda Google. L'AI capisce il messaggio del cliente, propone pizze dal menu reale, conferma indirizzo e orario, crea l'ordine per il banco. Il cliente entra nell'elenco della pizzeria.
- **Buco coperto:** punti 1, 3 e 5. Sito non collegato a Maps, commissioni a due piattaforme, nessun elenco clienti.
- **ROI:** se il 25% degli ordini passa diretto (10 a settimana), commissioni risparmiate = 10 × 22 € × 25% × 4,3 = circa **236 €/mese**. Al 50% diretto, circa **473 €/mese**. In più i rider propri già esistenti vengono usati a costo pieno.
- **Canone suggerito:** 300-350 €/mese.

### Tool 2 — "Recensione in Tasca" (recupero reputazione Google)
- **Cosa fa:** dopo ogni consegna o ritiro diretto, l'AI manda un messaggio WhatsApp con il link diretto alla recensione Google. Solo ai clienti soddisfatti; chi risponde male viene girato al titolare in privato.
- **Buco coperto:** punto 2. Google 4,7 contro Just Eat 3,9: il cliente che legge la piattaforma non vede il vero gradimento.
- **ROI:** spostare 1 cliente su 10 dal canale piattaforma (3,9) a Google (4,7) e chiedere la recensione fa salire il numero di recensioni Google e riduce il peso del 3,9. Stima prudente: +20-30 recensioni al mese. Vale come riduzione del tasso di abbandono sull'ordine da piattaforma: ogni 1% di ordini in più = 3.784 € × 1% = circa **38 €/mese**; con il 5% in più circa **189 €/mese**.
- **Canone suggerito:** 250-300 €/mese.

### Tool 3 — "Comanda Veloce" (lavagna unica per pranzo e cena + tracking rider)
- **Cosa fa:** un solo schermo con tutte le comande (telefono, WhatsApp, Just Eat, Deliveroo, ritiro), stato per ogni ordine, tempo trascorso e semaforo di ritardo. L'AI legge messaggi e telefonate e crea la comanda. Il rider riceve l'indirizzo sul telefono; il cliente riceve un messaggio "in consegna, arriva in 10 minuti".
- **Buco coperto:** punto 4. Picco su tre canali, rider propri senza tracciamento.
- **ROI:** 2 ordini persi o sbagliati a settimana × 22 € × 4,3 = circa **189 €/mese**; con 3 ordini a settimana circa **284 €/mese**. Più 5 minuti risparmiati a sera e meno recensioni negative.
- **Canone suggerito:** 250-350 €/mese.

### Tool 4 — "Cliente di Ritorno" (richiamo automatico degli abituali)
- **Cosa fa:** elenco clienti con storico ordini. Dopo 17-21 giorni di silenzio l'AI manda un messaggio personale: «Ciao Marco, la settimana scorsa hai preso la Margherita e la Diavola. Stasera la Margherita è con la mozzarella di Agerola, vuoi che te la prenoti?». Include offerta solo per clienti diretti, non per le piattaforme.
- **Buco coperto:** punto 5. La fedeltà oggi vive solo dentro Just Eat.
- **ROI:** con 300 clienti in elenco e un 5% in più che riordina al mese = 15 ordini × 22 € = circa **330 €/mese** di incasso aggiuntivo.
- **Canone suggerito:** 250-300 €/mese.

### Bundle
- **Tool 1 + Tool 3** per il picco e il canale diretto: **500-550 €/mese**. ROI combinato circa 425-757 €/mese solo di commissioni e ordini salvati.
- **Tutti e 4** a **850-950 €/mese**. Con un solo cliente la pizzeria copre il canone con le sole commissioni risparmiate.

## 4. Domanda gancio dal vivo (per il titolare)

«Su Google avete 4,7 con 400 recensioni. Su Just Eat il cliente legge 3,9. Secondo te perché?»
Poi: «Se il prossimo cliente che ordina da Just Eat potesse ordinare direttamente da te, quanto ti resterebbe di più in tasca stasera?»

## 5. Messaggio WhatsApp pronto

> Ciao, sono [Tuo nome]. Ho visto 'O Piennolo su Google Maps: 4,7 con 400 recensioni, ma il sito non è collegato alla scheda e gli ordini passano da Just Eat e Deliveroo.
> Ho fatto un conto per una pizzeria come la vostra: spostando un ordine su quattro sul diretto si risparmiano circa 230 € al mese di commissioni. Voi avete già i rider.
> Posso passare 10 minuti in un orario calmo per mostrarvi il numero con il vostro menu? Se non conviene, ci fermiamo lì. [Tuo numero]

## 6. Stop

Nessun file in `src/` modificato. In attesa della scelta del tool da costruire.
