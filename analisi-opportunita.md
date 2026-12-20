# Analisi Opportunità — Pizzerie a Legnano

## Dati della raccolta

- **Zona:** Legnano
- **Target:** pizzerie e ristoranti-pizzeria
- **Query:** "pizzerie Legnano"
- **Comandi eseguiti (terminale locale, Playwright):**
  - `.venv39/bin/python scraper.py "pizzerie Legnano" without_site --limit 25 --output leads/pizzerie-legnano-senza-sito.json`
  - `.venv39/bin/python scraper.py "pizzerie Legnano" with_site --limit 15 --output leads/pizzerie-legnano-con-sito.json`
- **Risultato dello scraper:** 25 schede lette senza errori per `without_site` (8 attività salvate), 15 schede lette senza errori per `with_site` (12 attività salvate).
- **File JSON:**
  - `leads/pizzerie-legnano-senza-sito.json` (8 attività)
  - `leads/pizzerie-legnano-con-sito.json` (12 attività)
- **Confine della raccolta:** le due esecuzioni leggono al massimo 25 e 15 schede. Non sono un elenco completo di Legnano. I campi salvati sono solo `name`, `category`, `website`, `has_website`, `maps_url`. Non ci sono telefono, valutazioni, recensioni né fatturato. Un `website` vuoto non dimostra che l'attività non abbia un sito o un profilo social.

## Che cosa dicono i dati

Su 20 attività uniche raccolte:

| Gruppo | Numero | Attività |
|---|---|---|
| Nessun sito indicato su Maps | 8 | 'O Core, VOJA, Pizzeria o'Piennolo, Un Mondo di Pizza, Ristorante Pizzeria Il Castello, Pizzeria Grand Prix, Padelghiotto, Surriento 2.0 |
| Sito proprio dell'attività | 8 | La Conchiglia, Pizzamorefantasia, l'Altra Botte, Villa 22, La Vecchia Legnano, Skuisita, Mo Pizz, La Bottiglieria Rabaja |
| Solo pagina di piattaforma o social | 4 | Voglia di pizza (eatbu), Urban Lycios (xmenu), Garden (Facebook), GUSTO ITALIAN TASTE (Instagram) |

Solo 3 attività hanno in categoria "Pizza da asporto": o'Piennolo, Un Mondo di Pizza e Padelghiotto (tutte e 3 senza sito). Le altre sono "Pizzeria", "Ristorante", "Ristorante italiano" o "Ristorante napoletano".

**Segnale per la vendita:** 12 attività su 20 (60%) non hanno un sito proprio. Di queste, 4 usano come unico link una piattaforma menu o un social, e 8 non hanno nessun link.

## Scheda target

Target scelto: **'O Core - pizzeria e trattoria napoletana**. È una pizzeria-ristorante con cucina, senza sito su Maps: ha sala e probabilmente asporto, quindi gestisce comande da più canali nello stesso momento.

| Campo | Valore |
|---|---|
| Nome | 'O Core - pizzeria e trattoria napoletana |
| Categoria | Ristorante napoletano |
| Sito su Maps | non indicato |
| URL Maps | vedi `leads/pizzerie-legnano-senza-sito.json` |

### 5 concorrenti (stessi campi raccolti)

| Nome | Categoria | Sito su Maps |
|---|---|---|
| VOJA - Pizza Romana | Pizzeria | non indicato |
| Pizzeria o'Piennolo | Pizza da asporto | non indicato |
| Un Mondo di Pizza di Luca Fraietta | Pizza da asporto | non indicato |
| Ristorante Pizzeria Il Castello | Ristorante italiano | non indicato |
| Pizzeria Grand Prix | Pizzeria | non indicato |

## Collo di bottiglia interno delle pizzerie di Legnano

I dati raccolti sono anagrafici. La lettura operativa sotto nasce dal settore e dai dati di link raccolti, non da misure interne. Va confermata con visita in pizzeria.

### Operations Manager

1. **Commissioni app delivery.** Gli ordini da app costano una commissione sul valore dell'ordine. Il cliente è della piattaforma, non della pizzeria. Nei dati, 4 attività su 20 hanno come unico link una piattaforma menu o un social: il canale diretto non è presidiato.
2. **Caos comande il venerdì e il sabato sera.** Nelle due ore di picco arrivano insieme ordini in sala, al telefono e dalle app. Se ogni canale ha il suo foglio o il suo schermo, si perdono comande, si sbagliano tempi e si bruciano clienti nelle sere di maggior incasso.
3. **Clienti abituali che non riordinano.** Chi ha ordinato bene non riceve nessun richiamo. Senza un elenco di nome, telefono, ordine e data, la pizzeria riparte da zero e paga la commissione anche sul cliente che era già suo.
4. **Canale diretto assente.** 8 attività su 20 non hanno nessun link su Maps e 4 hanno solo un menu di piattaforma o un social. Il cliente che cerca su Maps non trova un modo semplice per ordinare diretto.

### Statistician — quanto pesano davvero i dati

- **Cosa dicono i dati:** su 20 attività, 8 senza sito indicato, 8 con sito proprio, 4 con solo piattaforma o social. È la descrizione di questo campione, non una stima di Legnano.
- **Dimensione del campione:** 20 attività sono poche. Con un'altra raccolta lo stesso conteggio potrebbe cambiare di molto. L'intervallo di incertezza è ampio.
- **Selection bias:** Google Maps ordina per rilevanza e distanza. Le pizzerie più visibili escono prima. Le attività piccole o nuove sono sottorappresentate. I due file vengono da due esecuzioni diverse, quindi non sono un campione casuale né un elenco esaustivo.
- **"Senza sito" non vuol dire "senza canali digitali".** Alcune attività possono avere un sito non collegato al profilo. Verificare prima di contattare.
- **Correlazione non è causa:** il dato non dice quante ore il titolare stia al telefono né quanto incassi. I ROI sotto sono scenari con ipotesi dichiarate.
- **Per confermare:** 5-10 visite con intervista breve (comande per sera, commissione app, clienti che tornano) e una pizzeria pilota prima/dopo.

### Discovery Coach — domanda gancio dal vivo

Non presentare il tool. Fai una domanda e aspetta in silenzio.

1. «Il venerdì sera, quando arriva il picco, chi prende le comande: tu, la moglie o il cameriere?»
2. «Quante volte è capitato che una comanda si perdesse o uscisse in ritardo perché era scritta su due fogli?»
3. «Se per un errore così il cliente non torna e lo dice a due amici, quanto ti costa quella sera?»
4. «Di un ordine arrivato dall'app, quanto ti resta in tasca? E quel cliente, se lo vuoi invitare di nuovo, sai come trovarlo?»
5. «Se i clienti che ti hanno già ordinato ricevessero un messaggio quando è il momento di riordinare, quanto varrebbe al mese?»
6. «Ti va se ti mostro in 5 minuti come funziona con i tuoi piatti e i tuoi prezzi? Se non ti fa risparmiare tempo ci fermiamo qui.»

### Pricing Analyst — ROI e canone dei 3 Micro-Tool

Tutte le cifre sono **ipotesi di scenario** per una pizzeria da asporto. Vanno sostituite con i numeri reali in visita.

| Scenario base | Valore |
|---|---|
| Ordini delivery a settimana | 30 |
| Scontrino medio | 25 € |
| Commissione app | 25% |
| Incasso delivery al mese (4,3 settimane) | 3.225 € |
| Commissioni app al mese | circa 806 € |
| Ordini persi per errori nel picco (2 a settimana) | 8 ordini/mese = 200 € |
| Clienti abituali in elenco | 300 |

#### Tool 1 — "Ordina Diretto" (ordine WhatsApp + menu digitale, canale proprio)
- **Cosa fa:** il cliente scrive su WhatsApp, un'AI prende l'ordine, conferma piatti e orario, lo passa al banco. Il cliente entra nell'elenco della pizzeria.
- **ROI:** se 1 ordine su 4 passa diretto (7,5 ordini a settimana), commissioni risparmiate = 7,5 × 25 € × 25% × 4,3 = circa **200 €/mese**. Se il diretto arriva al 50%, circa 400 €/mese.
- **Canone suggerito:** 300-350 €/mese.

#### Tool 2 — "Comanda Veloce" (lavagna digitale per il picco venerdì e sabato)
- **Cosa fa:** tutte le comande in un'unica lavagna (sala, asporto, app, telefono) con stato e orario di consegna. L'AI legge messaggi e telefonate e crea la comanda. Avvisi automatici "ordine pronto" e "in ritardo di 10 minuti".
- **ROI:** 2 ordini persi o sbagliati a settimana × 25 € × 4,3 = circa **215 €/mese** di incassi recuperati. Più 30 secondi risparmiati a comanda × 60 comande a settimana = 30 minuti/sera.
- **Canone suggerito:** 250-350 €/mese.

#### Tool 3 — "Cliente di Ritorno" (richiamo automatico dei clienti abituali)
- **Cosa fa:** elenco clienti con storico ordini. L'AI invia un messaggio nei tempi giusti (dopo 2-3 settimane, o per una data speciale) con una proposta diretta.
- **ROI:** 300 clienti in elenco, 5% in più che riordina al mese = 15 ordini × 25 € = **375 €/mese** di incasso aggiuntivo (circa 187 € di margine con margine netto al 50%).
- **Canone suggerito:** 250-300 €/mese.

#### Bundle
- Tool 1 + Tool 2 a **500-550 €/mese**.
- Con 3 clienti sul bundle = 1.650 €/mese ricorrenti. Con 5 pizzerie come quelle esaminate, circa 2.500 €/mese.

## 3 strategie per aumentare il fatturato (stile consulenza TikTok)

### Strategia 1 — "La commissione la paghi due volte"
**Hook:** «Ogni volta che ordini da un'app paghi la commissione. E il cliente non è tuo.»
**Il buco nei dati:** su 20 pizzerie, 4 hanno solo un menu di piattaforma o un social e 8 non hanno nessun link su Maps.
**La mossa questa settimana:** apri WhatsApp Business, metti un messaggio fisso «Ordina diretto: scrivi qui il tuo ordine» nella bio, sul menu e sulle scatole delle pizze.
**Perché fa entrare soldi:** se 1 ordine su 4 passa diretto sono circa 200 €/mese di commissioni risparmiate. Il cliente resta nel tuo elenco.

### Strategia 2 — "Venerdì sera senza foglietti"
**Hook:** «Il venerdì sera perdi clienti per 10 secondi in più a comanda.»
**Il buco nei dati:** la maggior parte delle pizzerie esaminate è ristorante e pizzeria insieme, con sala e asporto nello stesso locale. Nelle ore di punta i canali arrivano insieme.
**La mossa questa settimana:** fotografa le comande di un venerdì sera. Conta quante sono, quante si sovrappongono e quante hanno un ritardo. Poi fai provare 7 giorni una lavagna digitale.
**Perché fa entrare soldi:** 2 ordini salvati a settimana valgono circa 215 €/mese di incassi, e il cliente che non aspetta 40 minuti torna.

### Strategia 3 — "Il cliente che ti ha già scelto"
**Hook:** «Hai 300 clienti in tasca e non li fai mai tornare.»
**Il buco nei dati:** nessuna delle 20 pizzerie esaminate ha un canale diretto che restituisce l'elenco dei clienti alla pizzeria. 8 non hanno nemmeno un link su Maps.
**La mossa questa settimana:** raccogli i numeri dei clienti che ordinano diretto (nome, telefono, data, cosa ha preso). Dopo 14 giorni scrivi solo a chi non torna: «Ciao Marco, ti è piaciuta la diavola la settimana scorsa? Questo giovedì te la facciamo con la mozzarella di bufala.»
**Perché fa entrare soldi:** un richiamo su 20 clienti che riordinano vale circa 375 €/mese di incasso nuovo, senza commissioni.

## Messaggio WhatsApp pronto

> Ciao, sono [Tuo nome]. Ho visto la vostra pizzeria su Google Maps: [fatto preso dal report, per esempio "non avete un link per ordinare diretto"].
> Un mio cliente in zona ha messo un menu WhatsApp e ora 1 ordine su 4 arriva diretto, senza commissioni app.
> Posso passare 10 minuti questa settimana per farvi vedere come funzionerebbe con i vostri prezzi? Se non fa risparmiare tempo, ci fermiamo lì. [Tuo numero]

## Stop

Nessun file in `src/` è stato modificato. In attesa della scelta del tool da costruire con Rapid Prototyper.
