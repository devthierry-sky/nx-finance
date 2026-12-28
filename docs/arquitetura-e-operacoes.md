# Monevo — Arquitetura e operações

Documento técnico do estado final: integração frontend ↔ backend PostgreSQL, modelo de ocorrências recorrentes, segurança local, migração, backup e testes.

## 1. Arquitetura atual

```
frontend (React + Vite)
   │  apiClient (fetch, timeout, AbortSignal)
   ▼
backend (Node + Express)
   │  Prisma 7 + @prisma/adapter-pg
   ▼
PostgreSQL
```

- O PostgreSQL é a **fonte autoritativa** de todos os dados financeiros.
- O `localStorage` guarda apenas: preferências de interface (`monevo_settings`, `monevo_hide_values`), cache de cotações/CDI, status da migração e a **cópia legada** dos dados financeiros usada na migração.
- Aplicação pessoal, uso local, sem autenticação multiusuário.

## 2. Comunicação frontend ↔ backend

`frontend/src/services/api/apiClient.js`:

- base em `VITE_API_URL` (padrão `http://localhost:3001/api`);
- timeout de 30 s (120 s em operações administrativas);
- combina timeout com o `AbortSignal` do chamador;
- cancelamento é propagado como `AbortError` (ignorado pelas telas);
- erros viram `ApiError` com `status`, `details`, `field` e `code`;
- entende os formatos `{ error }` e `{ message }` do backend;
- Operações de manutenção usam sessão autenticada do usuário e timeout de 120 s para backups grandes.

Datas trafegam como `YYYY-MM-DD` (colunas `DATE`); valores monetários como `Number` derivado de `Decimal`.

## 3. Serviços do frontend

| Arquivo | Papel |
|---|---|
| `services/dataService.js` | Fachada assíncrona da API (CRUD por entidade, recorrências, cálculos). |
| `services/calculations.js` | Cálculos puros do dashboard/orçamentos/metas, agregados em centavos. |
| `services/recurringOccurrences.js` | Regras puras de recorrência e ocorrências (datas, normalização, períodos). |
| `services/backupService.js` | Migração do `localStorage`, backup, importação/restauração e reset. |
| `services/preferences.js` | Leitura/gravação das preferências locais. |
| `services/transactionFilters.js` | Filtros, ordenação e resumos de movimentações. |
| `services/marketData.js` | Cotações e CDI externos (cache local permitido). |
| `hooks/useAsyncData.js` | Carga assíncrona com `AbortController` e descarte de respostas obsoletas. |

## 4. Backend

Camadas: `routes → controllers (Zod) → services (Prisma) → PostgreSQL`.

| Recurso | Rotas |
|---|---|
| Categorias | `/api/categories` (+ `POST /:id/reassign`) |
| Movimentações | `/api/transactions` |
| Contas recorrentes | `/api/recurring-bills` (+ pagamento e valor de ocorrência) |
| Orçamentos | `/api/budgets` (+ `/month/:monthYear`) |
| Metas | `/api/goals` |
| Investimentos | `/api/investments` |
| Manutenção | `/api/maintenance/export`, `/import`, `/reset` |
| Saúde | `/api/health` |

### Segurança local

- `server.js` escuta em `HOST` (padrão `127.0.0.1`).
- CORS permite `localhost`/`127.0.0.1` (qualquer porta) e origens exatas de `CORS_ORIGINS`; origens não permitidas não recebem cabeçalhos CORS. CORS restringe navegadores, mas não autentica nem bloqueia clientes fora do navegador.
- Corpo JSON: 1 MB no geral, 10 MB em `/api/maintenance`.
- Rate limit em memória: 300 req/min na API, 20 req/min em manutenção.
- `X-Powered-By` desabilitado; `nosniff`, `DENY` e `no-store`.
- JSON malformado/payload grande retorna JSON, sem stack trace.
- As rotas `/api/maintenance` exigem sessão autenticada e restringem os dados ao usuário da sessão.
- Recurring payment/amount, exclusão de movimentação vinculada, reatribuição de categorias e importação usam transações; operações read-modify-write usam `Serializable` com retry.

## 5. Modelo de dados

Entidades: `Category`, `Transaction`, `TransactionAttachment`, `RecurringBill`, `RecurringBillOccurrence`, `Budget`, `Goal`, `Investment`, `CreditCard` e `CreditCardInvoice`.

- `RecurringBillOccurrence` é a fonte de verdade das ocorrências: conta, data de referência, valor individual, estado/data de pagamento e transação associada. Unique por `(recurringBillId, dueDate)` e `transactionId` único.
- As colunas `paidOccurrences`/`occurrenceAmounts` de `RecurringBill` permanecem apenas como legado congelado (backfill já executado); a API devolve campos derivados da tabela para compatibilidade.
- FKs de categoria/conta/investimento usam `ON DELETE SET NULL`; ocorrências usam `ON DELETE CASCADE` a partir da conta e `SET NULL` a partir da transação.
- Uniques: `Transaction(recurringBillId, recurringOccurrenceDate)`, `Budget(monthYear, categoryId)`, `RecurringBillOccurrence(recurringBillId, dueDate)`.
- CHECKs: valores positivos, `dueDay` 1–31, `endDate >= startDate`, formato de `monthYear`, par conta/data de ocorrência consistente.
- Migrations: `init`, categorias/contas recorrentes, orçamentos/metas/investimentos, identidades/autenticação, cobrança, TOTP, rate limits, auditoria, criação recorrente, vínculo de cartões, faturas e anexos.
- O módulo de investimentos (operações, proventos, histórico de preços, benchmarks, alocação ideal e integração com a brapi) está documentado em [`investimentos.md`](investimentos.md).
- `CreditCardInvoice` guarda o pagamento por cartão e data de fechamento; as compras e totais do ciclo são calculados a partir das movimentações vinculadas. O estado aberto/fechado é derivado do fechamento e do dia local.
- `TransactionAttachment` guarda somente metadados no PostgreSQL; o conteúdo fica em `backend/uploads/receipts/<userId>` (ou `RECEIPT_STORAGE_DIR`) com nome de armazenamento aleatório. O limite atual é 8 MB por arquivo, 12 por movimentação e 250 MB por usuário.

## 6. Fluxo de migração (localStorage → PostgreSQL)

1. Configurações → "Migração dos dados do navegador" lê as seis chaves `monevo_*`.
2. `buildMigrationPayload` valida estrutura, valores, datas, IDs duplicados e normaliza contas recorrentes legadas.
3. Erros bloqueiam o envio e são exibidos por entidade/registro.
4. `POST /api/maintenance/import` em modo `merge`, dentro de `prisma.$transaction`.
5. O servidor preserva IDs, resolve referências por ID ou chave natural, remapeia relacionamentos, converte `paidOccurrences`/`occurrenceAmounts` em `RecurringBillOccurrence` e anula referências inexistentes com aviso.
6. O frontend relê o snapshot do servidor e reconcilia por ID/chave natural.
7. A cópia local **não é apagada**; a remoção é uma ação explícita posterior.
8. Repetir a migração é idempotente.

Se a reconciliação falhar após importação bem-sucedida, o status é gravado com `reconciliationError` e o usuário é informado de que repetir é seguro.

## 7. Backup, restauração e reset

- **Exportar:** `GET /api/maintenance/export` (inclui ocorrências, estado de pagamento de faturas e entidades do módulo de investimentos) + preferências locais. Arquivos de comprovantes não são incluídos.
- **Importar (merge):** mescla sem sobrescrever valores existentes; preferências locais só são aplicadas após sucesso.
- **Restaurar (replace):** exige digitar `SUBSTITUIR`, permite baixar o backup atual antes e substitui tudo em uma transação.
- **Reset:** confirmação na UI + `{ confirmation: 'APAGAR' }` no backend; apaga tudo em uma transação. A cópia legada do navegador é preservada.

Backups vazios não podem ser usados em modo `replace`.

## 8. Endpoints de manutenção

| Método | Rota | Proteção |
|---|---|---|
| GET | `/api/maintenance/export` | Sessão autenticada + rate limit; exporta somente os dados da conta atual |
| POST | `/api/maintenance/import` | Sessão autenticada + CSRF + rate limit; `replace` exige `confirmation: "SUBSTITUIR"` |
| POST | `/api/maintenance/reset` | Sessão autenticada + CSRF + rate limit; exige `confirmation: "APAGAR"` |

## 9. Segurança

As rotas de manutenção usam a sessão da aplicação e escopo por usuário. Operações que alteram dados exigem proteção CSRF. Em produção, configure HTTPS e as origens exatas em `CORS_ORIGINS`.

- CORS local libera qualquer porta de `localhost` (adequado ao desenvolvimento).
- Rate limit em memória não é compartilhado entre processos.
- Headers de segurança incluem CSP restritiva e, em produção (`NODE_ENV=production`), HSTS.
- Dependências restantes do backend com advisories são de CLI/dev (Prisma CLI, nodemon); o frontend está sem vulnerabilidades no `npm audit`.

## 10. Limitações conhecidas

- Update no frontend faz GET + PUT; em duas abas simultâneas vale a última escrita.
- A paginação de movimentações é opt-in (`page`/`pageSize`); as demais listagens não paginam.
- O estado de filtros/mês das páginas é perdido ao navegar entre páginas.
- Preferências da interface persistidas no servidor incluem tema claro/escuro, densidade, tamanho de fonte, limite mensal padrão e ocultação de valores. Conversão de moeda ainda não existe.
- O PWA guarda o shell estático, mas os dados financeiros e alterações dependem de conexão. Anexos não são espelhados pelo backup S3/R2 atual e exigem cópia protegida separada.
- `Investment.amount` é a posição inicial persistida; aportes vinculados são somados para exibição.
- A FK de `Transaction.recurringBillId` usa `SET NULL`, enquanto a CHECK exige o par conta/data consistente: exclusões de contas recorrentes devem passar pelo serviço (`deleteRecurringBill` limpa os dois campos). Exclusões diretas no banco podem violar a CHECK.
- Migrations com índices/CHECKs únicos foram aplicadas após verificação de ausência de duplicatas; em outro ambiente, faça backup e saneie os dados antes de `migrate deploy`.
- O `@prisma/adapter-pg` 7.10 emite `DeprecationWarning` do `pg` (`client.query()` concorrente na transação) em operações com múltiplas relações dentro de transação interativa — bug upstream conhecido (#29407), corrigido no Prisma 8, mas ainda sem adapter-pg 8 estável publicado. Não afeta resultados; o código mantém chamadas sequenciais em `tx` (nunca `Promise.all` no cliente da transação). Reavaliar o upgrade de major quando o adapter estável sair.

## 11. Como rodar localmente (Windows)

Requisitos: Node.js, npm, PostgreSQL e as dependências instaladas.

```powershell
# na raiz do projeto
npm run install:all

# configure backend/.env com DATABASE_URL
# (e opcionalmente frontend/.env com VITE_API_URL)

npm run db:migrate
npm run dev
```

`npm run dev` inicia backend e frontend, mostra os endereços e encerra ambos com Ctrl+C. O backend valida a conexão com o PostgreSQL e avisa se o banco estiver indisponível.

Alternativa manual:

```powershell
cd backend; npm run dev
cd frontend; npm run dev
```

## 12. Como testar

```powershell
# frontend
cd frontend
npm test
npm run lint
npm run build

# smoke opcional com a API rodando (cria e remove registros descartáveis)
# em AUTH_MODE=required, defina antes: $env:MONEVO_SESSION_COOKIE = 'nx_session=<token>'
node tests/integration/backend-smoke.mjs

# backend (requer PostgreSQL configurado)
cd backend
npm test
```

Os testes do backend rodam contra o banco de `backend/.env`, criam apenas registros descartáveis e os removem ao final. Os testes de `replace`/`reset` executam dentro de transações sempre revertidas, sem alterar dados persistidos.
