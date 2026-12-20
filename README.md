# WebSite

Progetto Next.js con App Router, TypeScript, Tailwind CSS ed ESLint.

## Avvio locale

```bash
npm install
npm run dev
```

Apri [http://localhost:3000](http://localhost:3000). La home è ancora la pagina iniziale di Next.js: prima di costruire il sito del cliente servono città, settore e contenuti approvati.

## Controlli

```bash
npm run lint
npx tsc --noEmit --incremental false
npm run build
```

La build usa webpack per non richiedere l'apertura di porte locali da parte di Turbopack. I font sono stack di sistema, quindi la compilazione non deve scaricarli da Google Fonts.

## Ricerca attività con Playwright

Il progetto include `scraper.py`. Richiede Python 3.9 o superiore e Playwright. Crea un ambiente locale e installa Playwright e Chromium:

```bash
python3 -m venv .venv39
.venv39/bin/python -m pip install -r requirements.txt
.venv39/bin/python -m playwright install chromium
```

Esempi:

```bash
.venv39/bin/python scraper.py "Attività commerciali Milano" without_site --limit 100
.venv39/bin/python scraper.py "Ristoranti Milano" with_site --limit 100
```

Lo script legge un numero limitato di schede visibili su Google Maps e scrive `leads/qualified_leads.json`. Non garantisce un elenco completo; l'assenza di un sito nella scheda non prova che l'attività non abbia un sito. I selettori di Maps possono cambiare. Non eseguire lo scraper senza una richiesta esplicita per una città o una ricerca.

## Strumenti

- Vercel CLI è disponibile globalmente. Il progetto non è ancora collegato a un account o progetto Vercel.
- Impeccable non è installato: il tentativo di installarlo nel progetto è stato bloccato dall'indisponibilità DNS verso npm.
- img2threejs è una skill per host compatibili (Codex, Claude Code e OpenCode nella guida attuale); non risulta integrata nelle regole Cursor di questo progetto. Per usarla servono inoltre Python 3.10 o superiore.
- Le regole in `.cursor/rules/` sono istruzioni per Cursor, non agenti autonomi che si avviano da soli.

Le installazioni o gli utilizzi che richiedono credenziali, fatturazione o modifiche fuori da questo progetto vanno valutati separatamente.
