# Dashboard Improvements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Corrigir inconsistências reais do Dashboard (mascaramento, atalhos duplicados, mês/contas recorrentes, acessibilidade do seletor) e elevar design e funcionalidades com hierarquia, insights, tendência de 6 meses, metas, carteira, drill-down e estados de carregamento/vazio.

**Architecture:** Lógica financeira/derivada em serviços puros testáveis (`dashboardSummary.js`, `dashboardInsights.js`, `transactionFilters.js`, `recurringOccurrences.js`). Componentes de apresentação focados em `components/dashboard/` e seletor de período acessível isolado. `Dashboard.jsx` apenas busca dados, deriva estado via utilitários e compõe as seções; `MainLayout` concentra atalhos globais e HelpModal.

**Tech Stack:** React 19, Vite 8, lucide-react, CSS existente em `App.css`, Node test runner (`node --test`), oxlint.

**Spec:** Pedido do usuário nesta sessão + revisão do Dashboard em 2026-12-24 (itens de correção, design e funcionalidades descritos no plano).

## Global Constraints

- Escopo frontend; não alterar backend, schema Prisma, migrações, regras financeiras, contratos de API ou integração brapi.
- Preservar dados reais (PostgreSQL): 13 categorias, 7 movimentações, 2 contas recorrentes (1 ocorrência), 1 orçamento, 1 meta, 1 investimento ("Inter"), 1 transação de investimento.
- `sessionStorage` apenas para estado efêmero de UI; nenhuma persistência financeira no navegador.
- Preservar identidade visual (tema escuro, Lucide, tokens semânticos), acessibilidade AA e `prefers-reduced-motion`.
- Sem dependências novas.
- Sem push. Commits locais atômicos por tarefa.

## Review Focus

- Valores mascarados (`H`) em TODAS as áreas do Dashboard (cards, gráfico, orçamento, contas, recentes, widgets, insights, tendência).
- Navegação de mês fora do mês atual não deve exibir rótulos relativos enganosos em contas recorrentes (“Vence hoje” etc.).
- Atalhos `Ctrl+K`, `N`, `H`, `?` não devem duplicar listeners nem disparar dentro de modais/campos.
- Valores monetários negativos/zero e ausência de base no mês anterior nas comparações e tendências.
- Drill-down do gráfico/cards deve abrir Movimentações com filtros corretos (tipo/categoria/mês) e sem arrastar busca/faixa antigas.

---

### Task 1: Utilidades puras do resumo do Dashboard

**Files:**
- Create: `frontend/src/services/dashboardSummary.js`
- Test: `frontend/tests/dashboardSummary.test.js`

**Interfaces:**
- Produces:
  - `shiftMonth(monthYear: string, delta: number) => string` (`YYYY-MM`, valida entrada; retorna mês atual se inválido)
  - `getMonthTotals(transactions, monthYear) => { income, expense, balance }`
  - `getComparison(current, previous, previousMonthLabel = 'mês anterior') => { direction: 'up'|'down'|'flat'|'none', changePercent: number|null, label: string }`
  - `getTrendTone(metric, direction) => 'good'|'bad'|'neutral'`
  - `getSavingsRate(income, balance) => number|null`
  - `getMonthlyTrend(transactions, endMonth, months = 6) => Array<{ month, income, expense, balance }>`
  - `getRecentTransactionsForMonth(transactions, monthYear, limit = 6) => Array<transaction>`

**Steps:**
- [x] Write failing tests for: shift across years/negative delta; totals ignore other months and sum in cents; comparison up/down/flat/no-base/zero; tone for income/expense/balance; savings rate positive/negative/no income; 6-month trend ending at selected month; recent filtered by month, date+createdAt+id descending, limit.
- [x] Run `npm test` in `frontend` and confirm failures due to missing module.
- [x] Implement `frontend/src/services/dashboardSummary.js` reusing `getTotalByType`/`roundMoney` from `calculations.js` and `getCurrentMonthYear` from `formatters.js`.
- [x] Run focused test `node --test tests/dashboardSummary.test.js` and full `npm test`.
- [x] Commit `feat: adiciona utilitários puros do resumo do dashboard`.

### Task 2: Insights acionáveis e filtros de drill-down

**Files:**
- Create: `frontend/src/services/dashboardInsights.js`
- Test: `frontend/tests/dashboardInsights.test.js`
- Modify: `frontend/src/services/transactionFilters.js`
- Test: `frontend/tests/transactionFilters.test.js`

**Interfaces:**
- Produces `buildDashboardInsights({ monthlyIncome, monthlyBalance, monthlyExpenses, previousMonthExpenses, categories, budgetProgress, upcomingBills, selectedMonth, today = new Date(), formatMoney = String }) => Insight[]`
  - `Insight = { id, kind: 'budget'|'bill'|'category'|'savings', tone: 'positive'|'info'|'warning'|'danger', title, detail, action?: { page, filters? } }`
  - Budget >= 80% (prioridade por %): danger se >=100, warning caso contrário; action `{ page: 'budgets' }`.
  - Conta pendente/orçamento recorrente no mês corrente: atrasada ou vencendo em até 7 dias; action `{ page: 'recurring-bills' }`. Ignorar se `selectedMonth` não for o mês atual.
  - Categoria: maior alta percentual vs. mês anterior quando current > previous > 0 (warning); se nenhuma alta, maior queda (positive); action `{ page: 'transactions', filters: { type: 'expense', categoryId } }`.
  - Poupança: déficit (danger), taxa >=20% (positive), 0–19% (info); sem renda não gera insight. Limitar a 4 itens.
- Produces `createDrillDownFilters(currentFilters, { type = 'all', categoryId = null, monthYear } = {}) => Filters`:
  - parte de `createDefaultFilters()`, preserva `sortBy`/`sortOrder` atuais, define `monthYear`, `type`, `category: categoryId || 'all'`, limpa `search` e `valueRange` (`{ min: '', max: '' }`).

**Steps:**
- [x] Write failing tests for each insight kind/tone/action, ordering, limit and empty inputs; and drill-down filter merge/reset.
- [x] Run `npm test` and confirm RED.
- [x] Implement `dashboardInsights.js` and export `createDrillDownFilters` in `transactionFilters.js`.
- [x] Run tests GREEN; commit `feat: adiciona insights do dashboard e filtros de drill-down`.

### Task 3: Status temporal de contas recorrentes ancorado no mês selecionado

**Files:**
- Modify: `frontend/src/services/recurringOccurrences.js`
- Test: `frontend/tests/recurringOccurrences.test.js`
- Modify: `frontend/src/components/recurring-bills/RecurringBills.jsx`

**Interfaces:**
- Produces `getOccurrenceTemporalStatus({ dueDate, status, selectedMonth, now = new Date() }) => { status: 'paid'|'pending'|'overdue', relativeLabel: string }`
  - `paid` => `{ status: 'paid', relativeLabel: 'Pago' }`.
  - Sem `selectedMonth`/datas inválidas => fallback pendente sem label.
  - Mês selecionado === mês atual: compara com `now` (hoje/amanhã/em N dias/atrasado há N dias; status overdue se diff < 0).
  - Mês passado e não pago => `{ status: 'overdue', relativeLabel: 'Não paga' }`.
  - Mês futuro e não pago => `{ status: 'pending', relativeLabel: 'Agendada' }`.
- `RecurringBills` aceita `selectedMonth` opcional e usa o helper; título vira `<h2>` para hierarquia.

**Steps:**
- [x] Write failing tests for paid/today/tomorrow/future/overdue/current-month, past, future, invalid date.
- [x] Confirm RED; implement helper and wire `RecurringBills` (usar `getOccurrenceTemporalStatus` no lugar de `getStatus`/`getRelativeLabel`).
- [x] Tests GREEN; lint/build; commit `fix: ancora status de contas recorrentes ao mês selecionado`.

### Task 4: Atalhos globais sem duplicação e HelpModal no layout

**Files:**
- Modify: `frontend/src/hooks/useKeyboardShortcuts.js`
- Modify: `frontend/src/components/layout/MainLayout.jsx`
- Modify: `frontend/src/pages/Dashboard.jsx` (remover hook/HelpModal/estado de ajuda; botão de ajuda dispara `monevo:command` `open-help`)

**Steps:**
- [x] `useKeyboardShortcuts` passa a ser chamado apenas em `MainLayout`; `Ctrl/Cmd+K` alterna paleta (funciona mesmo em inputs), `N`, `H`, `?` ignoram inputs/editáveis e qualquer `[aria-modal="true"]`; remover hack de Escape que alterava `aria-expanded` no DOM.
- [x] `MainLayout` usa o hook com `onOpenSearch` (toggle), `onNewTransaction` (`runAction('new-transaction')`), `onToggleHelp` (abre `HelpModal`); renderiza `<HelpModal>`; escuta `monevo:command` `open-help` para o botão do Dashboard. Remove listener Ctrl+K próprio.
- [x] Verificar lint/build; validar atalhos no navegador ao final da Task 7; commit `fix: centraliza atalhos globais e remove conflito de Ctrl+K`.

### Task 5: Seletor de mês acessível e barra de período

**Files:**
- Create: `frontend/src/components/dashboard/MonthSelector.jsx`
- Create: `frontend/src/components/dashboard/DashboardPeriodToolbar.jsx`
- Modify: `frontend/src/App.css`

**Interfaces:**
- `MonthSelector({ month, onChange })`: trigger `aria-haspopup="dialog"`, `aria-expanded`, `aria-controls`; popover `role="dialog"` com ano anterior/próximo e grade de meses com `aria-pressed`; foco inicial no mês selecionado ao abrir; setas movem foco (grade 4 colunas), Home/End; Escape fecha e devolve foco ao trigger; clique externo fecha; seleção fecha e restaura foco; label acessível com mês/ano atuais.
- `DashboardPeriodToolbar({ month, onChange })`: label “Período”, selo “Mês atual” ou “Visualizando histórico”, botões ‹ › (mês anterior/próximo via `shiftMonth`), `MonthSelector`, botão “Mês atual” quando fora do mês corrente.

**Steps:**
- [x] Implementar componentes e estilos responsivos (toolbar quebra bem em ≤640px; foco visível; sem overflow).
- [x] Substituir o dropdown antigo em `Dashboard.jsx` (remover `seletorAberto`, `anoVisivel`, `seletorRef`, `MESES` e efeito de clique externo). A integração completa do Dashboard ocorre na Task 7; manter render funcionando.
- [x] Lint/build; commit `feat: adiciona seletor de mês acessível com navegação de período`.

### Task 6: Componentes de apresentação do Dashboard

**Files:**
- Modify: `frontend/src/components/dashboard/StatCard.jsx`
- Create: `frontend/src/components/dashboard/AnimatedCurrency.jsx`
- Modify: `frontend/src/components/dashboard/ExpenseChart.jsx`
- Modify: `frontend/src/components/dashboard/BudgetProgress.jsx`
- Create: `frontend/src/components/dashboard/DashboardInsights.jsx`
- Create: `frontend/src/components/dashboard/MonthlyTrendChart.jsx`
- Create: `frontend/src/components/dashboard/GoalsWidget.jsx`
- Create: `frontend/src/components/dashboard/PortfolioWidget.jsx`
- Create: `frontend/src/components/dashboard/RecentTransactions.jsx`
- Create: `frontend/src/components/dashboard/DashboardSkeleton.jsx`

**Interfaces:**
- `StatCard({ title, value, type, hint, featured, trend, secondary, onAction, actionLabel })`: trend `{ direction, tone, label }` com ícone semântico (não só cor); featured com destaque visual; action é `<button>` real.
- `AnimatedCurrency({ value, duration = 450 })`: usa `formatCurrency` + `maskValue` via `useValueVisibility`; count-up com rAF; sem animação com `prefers-reduced-motion` ou `hideValues`.
- `ExpenseChart({ expenses, categories, currencyFormatter, onSelectCategory, onViewAll })`: barras decorativas (`aria-hidden`), legenda em `<button>`s acessíveis com nome/percentual/valor e ação de drill-down; total rotulado; tooltip continua.
- `BudgetProgress({ budgets, totalLimit, totalSpent, currencyFormatter, onManage })`: não renderiza overview com zeros quando `budgets.length === 0`; empty state ilustrado com CTA “Criar orçamento”; ordena por risco? (ordenamento feito no Dashboard).
- `DashboardInsights({ insights, onAction })`: seção “Insights do mês” (oculta se vazio), cards com ícone por kind/tone, título, detalhe e botão de ação opcional.
- `MonthlyTrendChart({ trend, formatMoney })`: card com legenda Receitas/Despesas, 6 colunas de barras animadas (barGrow), tooltip/aria-label por mês com valores mascarados; layout responsivo.
- `GoalsWidget({ goals, formatMoney, onManage })`: progresso via `getGoalProgress`, resumo e até 3 metas com barras; empty state ilustrado com CTA.
- `PortfolioWidget({ overview, formatMoney, onManage })`: patrimônio atual, total investido, resultado nominal e %; empty state ilustrado com CTA; não quebra se `nominalResult` for null.
- `RecentTransactions({ transactions, categories, formatMoney, onViewAll, onNewTransaction })`: card com título “Movimentações do mês”, botão “Ver todas”; lista responsiva (descrição + valor, meta com data/categoria/tipo); empty state com ícone e CTA; sem tabela que esconde a 5ª coluna.
- `DashboardSkeleton()`: skeleton das seções (cards, grid principal, tendência, contas/recentes, widgets) com `role="status"`.

**Steps:**
- [x] Implementar/ajustar componentes e estilos em `App.css`, usando tokens existentes e sem hex novos fora da paleta já existente.
- [x] Lint/build; commit `feat: adiciona componentes do dashboard (cards, insights, tendência, metas, carteira e recentes)`.

### Task 7: Montagem final do Dashboard e CSS responsivo

**Files:**
- Modify: `frontend/src/pages/Dashboard.jsx`
- Modify: `frontend/src/App.css`
- Modify: `frontend/src/components/recurring-bills/RecurringBills.jsx` (se necessário para layout)
- Modify: `frontend/src/components/common/index.js` (se export necessário)

**Steps:**
- [x] Reescrever `Dashboard.jsx` usando utilitários das Tasks 1–3, componentes das Tasks 5–6 e hook global removido:
  - `dataService.goals.getAll` no `Promise.all`; `EMPTY_DATA` com `goals`.
  - `formatMoney = useCallback(value => maskValue(formatCurrency(value), hideValues), [hideValues])` para TODOS os valores (cards, gráfico, orçamento, contas, metas, carteira, recentes, tendência, insights).
  - Stats com hero “Saldo do mês” (taxa de poupança, variação, acumulado como secundário) e tendências semânticas; `AnimatedCurrency` nos valores.
  - Insights via `buildDashboardInsights`; ações navegam ou abrem Movimentações com `createDrillDownFilters` gravado em `sessionStorage` (`transactions:filters`) antes de `onNavigate('transactions')`.
  - Orçamento ordenado por risco; gráfico com drill-down por categoria e “ver todas as despesas”; contas com `selectedMonth`; recentes filtradas pelo mês + `limit=6`.
  - Seção de tendência de 6 meses; grid de widgets Metas + Carteira; skeleton por seção durante `loading && !data`.
  - Botão de ajuda dispara `open-help`; `Extrato`/ações usam navegação existente.
- [x] CSS: layout `.cards-container` (hero 1.5fr + 3 cards em ≥1280px; 2 colunas em tablet; 1 coluna em mobile), `.dashboard-secondary-grid`, `.dashboard-widgets-grid`, estilos de insights/trend/widgets/recentes/empty states/month toolbar; foco visível; responsividade 320–1440px; respeitar densidade compacta; nada de overflow horizontal.
- [x] Executar `npm test`, `npm run lint`, `npm run build` no frontend.
- [x] Commit `feat: reformula dashboard com correções, insights e visualização financeira`.

### Task 8: Verificação completa em navegador e documentação curta

**Files:**
- Modify: `README.md` ou `docs/arquitetura-e-operacoes.md` (nota curta sobre recursos do Dashboard, se aplicável)

**Steps:**
- [x] Subir backend e frontend; validar em navegador:
  - Dashboard carrega dados reais, sem erros de console, sem overflow em ~484px e viewport largo (iframe 1400px).
  - `Ctrl+K` abre somente a paleta (não abre dropdown de mês); `N` abre nova movimentação; `H` mascara/restaura TODOS os valores do Dashboard; `?` abre ajuda; dentro de modal/input atalhos de letra não disparam.
  - Seletor de mês: abre com foco no mês selecionado, setas/Home/End navegam, Escape fecha e devolve foco; ‹ › mudam mês e refletem em Movimentações/Orçamentos; “Mês atual” volta; selo de histórico aparece.
  - Drill-down: legenda do gráfico → Movimentações filtradas (Despesas + categoria + mês); “Ver receitas/despesas” → filtros corretos; “Ver todas” → mês atual; limpar filtros funciona.
  - Contas recorrentes: mês atual mostra rótulos relativos; mês passado mostra “Não paga/Atrasado”; mês futuro “Agendada”.
  - Widgets: meta real e investimento “Inter” aparecem; estados vazios/ícones; insights coerentes; recentes filtradas pelo mês.
  - Demais páginas (Investimentos, Movimentações, Orçamentos, Metas, Categorias, Contas recorrentes, Configurações) abrem sem erro; PWA continua ok.
- [x] Rodar `npm test` frontend e backend, lint e build finais.
- [x] Parar servidores das portas 3001/5173; conferir portas livres e `git status` limpo.
- [x] Atualizar ledger e registrar relatório final com evidências; sem push.
