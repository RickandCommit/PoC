# NEXUM AI Concierge — Proof of Concept (PoC)

Proof of Concept sviluppato dal gruppo **RickandCommit** (Università di Padova) per il capitolato **C2 — NEXUM: Concierge per Richieste Operative** (Eggon S.r.l.).

## Obiettivo e Perimetro del PoC

Il PoC ha l'unico scopo di dimostrare la fattibilità tecnologica end-to-end dell'architettura scelta prima della fase MVP/PB, validando i 3 flussi verticali ad alto rischio:

1. **Ingestione asincrona e RAG citazionale**: upload PDF da Backoffice → `ActiveStorage` → `Solid Queue` → `Docling Serve` → pulizia testo & chunking → embedding `AWS Bedrock` → `PostgreSQL + pgvector` (bucket separati `company_policy` e `product_manual`), con citazioni puntuali e astensione controllata.
2. **Consultazione presenze e invio richieste (API NEXUM v0.8)**: flusso OAuth 2-step + `lookup` con `time_zone`, saldi/riepilogo (`simulated` / `501`), validatore deterministico di preavviso (7 gg / 30 gg), anteprima con `preview_digest` e conferma idempotente (`Idempotency-Key`, `Idempotent-Replayed`, `409 preview_mismatch`).
3. **Sicurezza e tracciabilità**: blocco prompt injection (`PromptGuard`), zero leak di token/segreti/dettagli HTTP verso il frontend e registrazione su `audit_logs`.

## Architettura del Repository e del Backend

```text
PoC---Concierge/
├── backend/              # Ruby on Rails 8 API (Architettura Esagonale / Ports & Adapters)
│   ├── app/domain/ports/ # 4 Porte: LlmPort, NexumPort, VectorStorePort, ParserPort
│   ├── app/adapters/     # 4 Adapter: RubyLlmBedrockAdapter, NexumHttpAdapter, PgvectorAdapter, DoclingAdapter
│   ├── app/services/     # ChatOrchestrator, RagRetriever, LeaveRequestWorkflow, AttendanceOverviewService, PromptGuard, AuditLogger
│   ├── app/jobs/         # Documents::ConvertJob, IndexJob, ReaperJob (Solid Queue)
│   └── spec/             # Suite RSpec + SimpleCov + validazione 16 JSON Schema v0.8
├── contracts/schemas/    # 16 JSON Schema ufficiali API NEXUM v0.8
├── db/init/              # Inizializzazione PostgreSQL + estensioni vector e pgcrypto
├── docs/                 # Documento di architettura PoC (architettura_poc.md)
├── docker-compose.yml    # Orchestrazione servizi (db, docling, backend, worker, frontend)
└── Makefile              # Comandi rapidi di build, test e lint
```

## Avvio Rapido (Docker Compose)

1. Configurare le variabili d'ambiente locali:
   ```bash
   cp .env.example .env
   ```
   *(Di default `LLM_MOCK=true` abilita il funzionamento offline senza credenziali AWS Bedrock; per puntare all'ambiente reale valorizzare `NEXUM_BASE_URL`, `NEXUM_CLIENT_ID`, `NEXUM_CLIENT_SECRET` e le chiavi AWS in `.env`.)*
2. Avviare i servizi backend (`db`, `docling`, `backend`, `worker`) o l'intero stack:
   ```bash
   make up-backend
   make db-prepare
   ```
3. Verificare lo stato del backend su `http://localhost:3000/api/v1/health`.

## Verifica e Qualità del Codice

```bash
make check   # Valida docker-compose.yml, esegue RuboCop e tutta la suite RSpec
make lint    # Solo RuboCop (0 offense, complessità ciclomatica < 10)
make test    # Solo RSpec + report SimpleCov (soglia >= 75%)
```

## Sicurezza e Dati Riservati

- I file `.env` e qualsiasi documento aziendale riservato (es. `*Regolamento*EGGON*.pdf`) sono esclusi dal versionamento tramite `.gitignore` e non devono mai essere committati.
