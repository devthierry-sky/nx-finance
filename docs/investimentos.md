# Monevo — Módulo de investimentos

## 1. Visão geral

A interface do módulo foi simplificada para três áreas: **Resumo**, **Carteira** e **Movimentações**. O objetivo é um controle pessoal simples e confiável: aportes, retiradas, valor atual e patrimônio.

Áreas e recursos avançados (proventos detalhados, benchmarks, XIRR/TWR, alocação ideal, histórico de operações complexo) foram **removidos da interface**. Seus dados, tabelas e endpoints permanecem no backend para preservar histórico, backup e restauração.

```
React (Investimentos)
   │  apiClient → /api/investments/*
   ▼
Express (controllers → services)
   │  Prisma
   ▼
PostgreSQL

MarketDataService (backend)
   ├── BrapiProvider  → brapi.dev (cotações, histórico, proventos quando disponível)
   └── BenchmarkProvider → Banco Central (CDI/IPCA), brapi (Ibovespa), IFIX indisponível
```

## 2. Modelo de dados

Novas tabelas (migration `20261222150000_investment_module`):

| Modelo | Papel |
|---|---|
| `InvestmentTransaction` | Compra, venda, aporte, resgate e posição inicial. Guarda quantidade, preço unitário, taxas, valor bruto e líquido. |
| `InvestmentIncome` | Proventos (dividendo, JCP, rendimento de FII, outro) com data com, pagamento, quantidade, valor unitário, bruto, impostos, líquido e status (`pending`/`received`). `externalId` único evita duplicidade de importação. |
| `InvestmentPriceHistory` | Histórico de preços por ativo/fonte/data. Único por `(investmentId, source, quotedAt)`. |
| `InvestmentBenchmarkHistory` | Série dos indicadores por benchmark/data. Único por `(benchmark, date)`. |
| `InvestmentAllocationTarget` | Percentual ideal por classe (único por classe). |

`Investment` recebeu campos de mercado (`marketPrice`, `marketPriceAt`, `marketChange`, `marketChangePercent`, `marketVolume`, `marketSource`) sem sobrescrever `currentPrice` manual.

A migration também converteu os dados antigos:
- `Investment.amount/date/quantity` → uma operação `initial_position`;
- cada `Transaction` genérica do tipo `investment` com `investmentId` → uma operação `contribution` vinculada.

Nenhum dado existente foi removido. As colunas antigas continuam existindo por compatibilidade.

## 3. Formulários

### Novo/editar ativo
- **Renda variável (Ações, FIIs, ETFs, Cripto, Fundos, Outros):** nome, classe, ticker, instituição/corretora, observações.
- **Renda fixa:** nome, classe, tipo de título (CDB, LCI, LCA, Tesouro Direto, Outro), emissor, indexador (CDI, IPCA, Prefixado, Híbrido), forma de remuneração, `% do CDI`, taxa contratada, liquidez, vencimento e observações.
- O cadastro não exige compra imediata. O ativo aparece na lista e nos seletores após salvar.

### Lançamentos
- Filtro por classe e busca por nome/ticker no seletor de ativos.
- Os tipos de operação são derivados da classe: renda variável → compra, venda, posição inicial; renda fixa → aporte, resgate, posição inicial.
- Ao trocar o ativo, o tipo é ajustado automaticamente.
- **O campo Preço unitário permanece sempre visível nas operações de renda variável** (compra, venda e posição inicial).
- Renda fixa usa valor aplicado/resgatado; o formulário não mistura com compra/venda.
- Prévia calculada: compra `quantidade × preço + custos`; venda `quantidade × preço − custos`.

### Movimentações simplificadas (interface atual)
- **Aporte:** renda variável → compra (quantidade + preço); renda fixa → aplicação (valor).
- **Retirada:** renda variável → venda (quantidade + preço, limitada à posição); renda fixa → resgate (valor).
- **Posição inicial:** quantidade/preço médio ou valor total de custo; não entra em "investimentos do mês".
- Editar/excluir recalcula automaticamente os totais (posições são derivadas).

## 4. Regras financeiras

- **Custo médio ponderado:** compras e posições iniciais somam ao custo; vendas removem `custo × (quantidade vendida / quantidade total)` e geram resultado realizado `= líquido − custo removido`.
- **Taxas:** compra soma taxas ao custo (`bruto + taxas`); venda reduz o líquido (`bruto − taxas`).
- **Venda acima da posição:** rejeitada pelo serviço (400).
- **Resgate de renda fixa:** reduz o custo até o valor resgatado; o excedente é resultado realizado. Não é tratado como venda de ação/FII.
- **Aportes e resgates não são lucro/prejuízo por si só.**
- **Proventos:** `received` entram no resultado; `pending` aparecem separados e nunca são somados como dinheiro recebido. O líquido é `bruto − impostos`.
- **Indicadores:**
  - rentabilidade simples = resultado total / custo das posições;
  - **XIRR** (TIR com datas) para a rentabilidade consolidada, considerando aportes, resgates e proventos;
  - **TWR mensal** apenas para os últimos 12 meses quando há preço em todos os meses; caso contrário fica indisponível;
  - benchmarks usam a variação do índice no mesmo período, anualizada para comparação;
  - retorno real desconta o IPCA quando disponível.

Nenhum cálculo usa posições persistidas: tudo é derivado das operações a cada leitura. Editar ou excluir uma operação recalcula automaticamente.

## 5. Dados de mercado

- Token: `BRAPI_TOKEN`, **apenas no backend** (`.env`). O frontend não recebe o token.
- Cache em memória de 5 minutos por ticker; histórico de preços é persistido sob demanda.
- Falha do provedor **preserva a última cotação válida** e retorna o erro por ativo.
- Limite de requisições (429), timeout (15 s) e erros de autenticação são tratados com mensagens claras.
- CDI e IPCA vêm do Banco Central (SGS 12 e 433). O Ibovespa depende do token/configuração da brapi. O IFIX não tem provedor público configurado nesta versão e é exibido como indisponível.
- O plano gratuito da brapi limita tickers e recursos; sem token, cotações ficam indisponíveis. Nada é simulado.

### Atualização automática de cotações

- Iniciada por `server.js` somente quando `BRAPI_TOKEN` está configurado.
- Primeira execução após 10 s e depois a cada `MARKET_REFRESH_INTERVAL_MS` (padrão: 15 minutos).
- Sequencial, com trava para nunca haver duas execuções simultâneas, cache de 5 minutos e tratamento de limite do provedor.
- `GET /api/market-data/status` informa última tentativa, último sucesso, último erro, intervalo e se está configurado.
- Falha em um ativo não impede os demais; a última cotação válida é preservada.
- A interface funciona normalmente com a brapi indisponível.

## 6. Endpoints

| Método | Rota |
|---|---|
| GET | `/api/investments/portfolio` |
| GET | `/api/investments/transactions` |
| GET/POST | `/api/investments/:id/transactions` |
| PUT/DELETE | `/api/investments/:id/transactions/:transactionId` |
| GET/POST | `/api/investments/:id/incomes` |
| PUT/DELETE | `/api/investments/:id/incomes/:incomeId` |
| POST | `/api/investments/:id/incomes/sync` |
| GET | `/api/investments/:id/prices` |
| GET | `/api/investment-incomes` (filtros `investmentId`, `status`, `type`, `year`) |
| GET/PUT | `/api/investment-allocation-targets` |
| POST | `/api/market-data/quotes/refresh` |
| GET | `/api/market-data/quotes/:ticker` |
| GET/POST | `/api/market-data/investments/:id/price-history[/refresh]` |
| GET/POST | `/api/market-data/benchmarks[/refresh]` |

## 7. Backup e restauração

As novas entidades são exportadas e importadas por `/api/maintenance/export|import`:
`investmentTransactions`, `investmentIncomes`, `investmentPriceHistory`, `investmentBenchmarkHistory` e `investmentAllocationTargets`. A importação remapeia `investmentId` (e o vínculo opcional com `Transaction`), valida referências, evita duplicidades por `externalId`/chaves únicas e participa da mesma transação com rollback.

## 8. Dados de referência da carteira

Os valores das imagens foram usados como referência em teste, **sem cadastrá-los automaticamente no banco do usuário**. O teste valida:

- patrimônio atual: **R$ 500,72** (confere exatamente);
- custo conhecido das posições: **R$ 509,05** usando o valor atual da renda fixa como custo, pois o custo histórico dela não foi informado;
- ganho de capital correspondente: **−R$ 8,33**.

Divergências documentadas, sem ajustes artificiais:
- a plataforma informa R$ 507,25 investidos e −R$ 6,53 de ganho; isso exigiria um custo de R$ 162,90 na renda fixa, que não foi fornecido e **não foi inventado**;
- a soma dos proventos individuais é **R$ 6,81**, enquanto o resumo da plataforma mostra **R$ 6,80**;
- a rentabilidade acumulada informada (−5,57%) vem de uma série mensal histórica e não é reproduzível a partir do snapshot atual; o sistema calcula XIRR/rentabilidade simples a partir dos fluxos registrados.

## 9. Limitações conhecidas

- Preços históricos só existem a partir das sincronizações feitas com a brapi; sem eles a evolução usa o custo e é sinalizada.
- IFIX indisponível nesta versão; Ibovespa requer brapi configurada.
- A sincronização de proventos depende do provedor retornar dados (varia por plano).
- O XIRR é money-weighted e não é diretamente comparável ao TWR dos benchmarks; a metodologia está exibida na tela.
- Não há edição de `investmentId` de uma operação (apenas dos demais campos).

## 10. Testes

O backend cobre cálculos puros (replay, XIRR, anualização), integração (compra, venda parcial, venda acima da posição, edição, exclusão, proventos previstos/recebidos, duplicidade de `externalId`, alocação ideal, cache/falha do provedor, histórico de preços e backup). O frontend cobre os contratos das rotas e a importação/exportação.

```powershell
cd backend; npm test
cd frontend; npm test
```
