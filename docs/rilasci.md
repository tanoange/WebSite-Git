# Registro Rilasci — WebSite-Git

Registro delle promozioni in produzione. Compilare solo dopo approvazione esplicita dell'utente e smoke test post-rilascio.

Istruzioni:
- Una riga per ogni rilascio in produzione.
- Le evidenze (checklist, verbale Reality Checker, Security Audit) restano nel verbale del rilascio.
- Rollback: indicare il deployment o commit di ritorno.

| Data (Europe/Rome) | Versione / Commit | Ambiente di verifica (Preview URL) | Esito verifica (GO / NEEDS WORK / NO-GO) | Approvazione utente | Esito deploy | Smoke test | Rollback previsto | Note |
|---|---|---|---|---|---|---|---|---|
| 27-12-2026 | `a22aeb6` | Preview + Production (`dpl_EgiCaufXbphTWyoPWsokjJjXW4pY`) | GO | Sì (redeploy Production autorizzato) | Ready | 45 PASS / 0 FAIL / 0 NOT TESTED | Deployment precedente `dpl_GiL9nT7A5851yrL3j7NJvfJc4PnG`, solo su autorizzazione | Evidenze nel §14 di `docs/fase2-verbale-preview.md`. Alias Production aggiornato, 200. |
