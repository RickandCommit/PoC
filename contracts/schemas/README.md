# NEXUM API v0.8 — JSON Schemas (Draft 2020-12)

Collocare qui i **16 file JSON Schema** ufficiali della specifica NEXUM v0.8 (descritti in `docs/architettura_poc.md` §3.1).

> **Vincolo di naming:** il nome di ogni file deve coincidere esattamente con il suo `$id` (es. `balances.response.json`), perché gli schemi delle risposte (`request-create.response.json`, `requests-list.response.json`, `request-show.response.json`) referenziano `request.json` tramite `$ref` relativo.

Elenco atteso:
1. `token.request.json`
2. `token.response.json`
3. `token.error.json`
4. `employee-lookup.request.json`
5. `employee-lookup.response.json`
6. `employee-token.response.json`
7. `request.json`
8. `request-show.response.json`
9. `requests-list.response.json`
10. `request-create.request.json`
11. `request-create.response.json`
12. `request-preview.response.json`
13. `summary.response.json`
14. `holidays.response.json`
15. `balances.response.json`
16. `error.json`
