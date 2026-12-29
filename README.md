# NX FINANCE

<p align="center">
  <strong>Suas finanças em reais, sem arredondamentos nem planilhas quebradas.</strong>
</p>

<p align="center">
  Gerenciador financeiro pessoal para organizar lançamentos, orçamentos mensais,
  contas recorrentes, metas e investimentos em um único painel no navegador.
</p>

<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/react/react-original.svg" width="45" alt="React" />
  &nbsp;&nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/javascript/javascript-original.svg" width="45" alt="JavaScript" />
  &nbsp;&nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/vitejs/vitejs-original.svg" width="45" alt="Vite" />
  &nbsp;&nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/nodejs/nodejs-original.svg" width="45" alt="Node.js" />
  &nbsp;&nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/express/express-original.svg" width="45" alt="Express" />
  &nbsp;&nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/postgresql/postgresql-original.svg" width="45" alt="PostgreSQL" />
  &nbsp;&nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/prisma/prisma-original.svg" width="45" alt="Prisma" />
</p>

<p align="center">
  <sub>React · JavaScript · Vite · Node.js · Express · PostgreSQL · Prisma</sub>
</p>

---

## Sobre o projeto

O **NX FINANCE** é uma aplicação web de gerenciamento financeiro pessoal que centraliza receitas, despesas, contas recorrentes, orçamentos, metas e investimentos em um único ambiente, com valores calculados em centavos para não haver resíduo de ponto flutuante.

O PostgreSQL é a fonte autoritativa dos dados financeiros. Cada usuário tem seus dados isolados no servidor, com autenticação por sessão, planos com limites de uso e backup/restauração operados pela API.

## Funcionalidades

### Dashboard
- Indicadores de receitas, despesas, saldo e investimentos, comparados ao mês anterior.
- Insights acionáveis do mês (orçamentos em risco, contas recorrentes, variação por categoria, taxa de poupança).
- Orçamentos ordenados por risco, distribuição de despesas por categoria, tendência dos últimos 6 meses e movimentações recentes.
- Drill-down para Movimentações já filtradas por tipo, categoria e mês.
- Seleção de período por teclado e ocultação de todos os valores com o atalho `H`.

### Movimentações
- Cadastro e gerenciamento de receitas, despesas e investimentos.
- Pesquisa por descrição, observações e categoria; filtros por tipo, categoria, período e valor; ordenação.
- Parcelamento mensal com datas geradas até o fim do período.
- Comprovantes privados em JPEG, PNG, WebP ou PDF, até 8 MB por arquivo; exclusões de movimentação removem os arquivos associados.
- Exportação de relatórios em PDF e Excel (indicadores, tabela, resumo por categoria e gráficos nativos).

### Cartões e faturas
- Ciclos agrupados pelo fechamento de cada cartão, com lista de compras, vencimento e estado aberta/fechada/paga.
- Pagamentos de fatura persistidos no servidor, incluídos nos backups JSON e exportação individual da fatura em PDF.

### Contas recorrentes e despesas futuras
- Frequências variadas, valores fixos ou variáveis por ocorrência e controle de pagamento (pagar/desmarcar sem duplicar).
- Projeção de despesas agendadas e contas pendentes agrupadas por mês.

### Investimentos
- Três áreas: Resumo, Carteira e Movimentações.
- Ações, FIIs, ETFs, BDRs, stocks, REITs, criptomoedas e renda fixa.
- Compras, vendas, aportes, resgates, proventos e posição inicial, com replay de operações e preço médio.
- Cotações automáticas via brapi e CDI/benchmarks via Banco Central quando configurados.

### Orçamentos e metas
- Limites mensais por categoria com percentual de uso e alertas por faixa de risco.
- Metas financeiras com progresso e contribuições.

### Categorias
- Categorias personalizadas por tipo (receita/despesa), com ícone e cor.
- Exclusão com reatribuição dos vínculos, preservando o histórico.

### Contas, autenticação e planos
- Cadastro e login com e-mail e senha; login com Google (OIDC) quando o provedor está configurado no servidor.
- Sessões com cookie `HttpOnly` e proteção CSRF nas mutações; dados isolados por usuário.
- Planos **Básico**, **Profissional** e **Vitalício**, com limites de lançamentos mensais, categorias e metas; a carteira de investimentos é restrita aos planos pagos.
- Migração explícita e idempotente da cópia legada em `localStorage`, sem apagar o original antes da reconciliação.

### Backup, importação e configurações
- Exportar, importar (mesclagem idempotente), restaurar com confirmação digitada e reset explícito — tudo no servidor, auditado por usuário.
- Backups automáticos cifrados incluem um sidecar comprimido com os bytes dos comprovantes; o restore de teste valida metadados/arquivos e grava em diretório isolado. O export JSON manual continua sem os bytes dos anexos.
- Preferências de interface (limite mensal padrão, tema claro/escuro, densidade, fonte e ocultação de valores) persistidas no servidor.

### Recursos adicionais
- Landing page pública, páginas legais e lista de espera.
- PWA instalável com cache do shell estático; dados financeiros e sincronização offline exigem conexão.
- Atalhos de teclado, estados vazios, confirmações e feedbacks, interface responsiva.

## Tecnologias

| Camada | Tecnologias |
|---|---|
| Front-end | React, Vite, JavaScript, CSS, Lucide React |
| Back-end | Node.js, Express, Prisma ORM, Zod |
| Banco de dados | PostgreSQL |
| Integrações | brapi.dev (cotações), Banco Central do Brasil/SGS (CDI e benchmarks), Stripe (checkout em produção) |
| Qualidade | Node test runner, Oxlint |

## Arquitetura

```text
nx-finance/
├── frontend/            # React + Vite (landing, login e painel)
│   └── src/
│       ├── components/
│       ├── context/
│       ├── hooks/
│       ├── pages/
│       └── services/
├── backend/             # API REST (Express + Prisma)
│   ├── prisma/          # schema e migrations
│   └── src/
│       ├── controllers/
│       ├── middleware/
│       ├── routes/
│       └── services/
├── docs/                # documentação técnica
└── scripts/             # scripts utilitários (dev)
```

- **Front-end:** interface, interação e visualização; consome a API REST com credenciais de sessão.
- **Back-end:** API, regras de negócio (escopo por usuário, planos, recorrências, ledger de investimentos) e acesso ao banco.
- **`localStorage`:** apenas preferências/backup local legado até a migração ser concluída — nunca é a fonte dos dados financeiros.

As rotas administrativas (`/api/maintenance`) exigem o header `X-Monevo-Admin: true`, origem loopback e sessão válida do usuário. A documentação técnica completa está em [`docs/arquitetura-e-operacoes.md`](docs/arquitetura-e-operacoes.md); o módulo de investimentos, em [`docs/investimentos.md`](docs/investimentos.md).

## Como executar

### Pré-requisitos

- Node.js (validado com Node 24) e npm
- PostgreSQL em execução

### 1. Clonar e instalar

```bash
git clone <URL_DO_REPOSITORIO>
cd nx-finance
npm run install:all
```

### 2. Configurar o ambiente

Copie os exemplos:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

No `backend/.env`, o essencial:

- `DATABASE_URL` (obrigatório)
- `AUTH_MODE=required` (padrão; exige sessão) — ou `legacy_local` **somente em desenvolvimento**, com `LEGACY_LOCAL_USER_ID` de um usuário existente no banco
- Opcionais: `PORT`/`HOST`, `APP_ORIGIN`, `BRAPI_TOKEN`, `MARKET_AUTO_REFRESH_ENABLED` (padrão `false`, para não consumir cota em segundo plano), `MARKET_REFRESH_INTERVAL_MS`, `CORS_ORIGINS`, variáveis OIDC (`OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`) para Google, `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` para checkout, `MAINTENANCE_ALLOW_REMOTE`/`MAINTENANCE_ADMIN_TOKEN`

No `frontend/.env`, apenas `VITE_API_URL` (padrão já é `http://localhost:3001/api`).

### 3. Preparar o banco

```bash
npm run db:migrate
```

Se o Prisma Client ainda não tiver sido gerado no seu ambiente, rode antes `npm --prefix backend run db:generate`.

### 4. Iniciar

```bash
npm run dev
```

Backend e frontend sobem juntos (`http://127.0.0.1:3001` e `http://localhost:5173`), com encerramento simultâneo no `Ctrl+C`. Alternativa manual: `npm run dev` dentro de `backend/` e de `frontend/`, em dois terminais.

Crie sua conta na tela de login e, se houver dados legados no navegador, conclua a migração pelo assistente em Configurações.

## Testes e qualidade

Na raiz:

```bash
npm test        # frontend + backend
npm run lint    # Oxlint no frontend
npm run build   # build de produção do frontend
```

No backend, `npm run test:unit` roda apenas os testes sem banco. A suíte completa de integração exige um PostgreSQL de teste: o `DATABASE_URL` deve apontar para um banco terminado em `_test` (ou `ALLOW_TEST_DB_MUTATION=1` explícito) — a suíte se recusa a rodar contra o banco principal sem isso. Apenas registros descartáveis são criados e removidos; fluxos destrutivos (`replace`/`reset`) são testados dentro de transações revertidas.

E2E com Playwright + axe (landing sem violações sérias de acessibilidade e cadastro pela UI até o painel), a partir de `frontend/` — requer o Chromium do Playwright (`npx playwright install chromium`) e usa o banco `*_test`:

```bash
npm run e2e
```

Hook de pré-commit (lint + build do frontend e testes unitários do backend) em `.githooks/`; ative uma vez por clone com `git config core.hooksPath .githooks`.

Smoke test opcional frontend → backend (requer a API em execução), a partir de `frontend/`. Com `AUTH_MODE=required`, informe um cookie de sessão válido em `MONEVO_SESSION_COOKIE`:

```bash
node tests/integration/backend-smoke.mjs
```

### Análise de segurança com Strix

O Strix executa testes de penetração com agentes de IA. Instale o CLI conforme o [guia oficial](https://github.com/usestrix/strix#-quick-start), mantenha o Docker em execução e configure `STRIX_LLM` e `LLM_API_KEY` no ambiente. Depois, execute:

```bash
npm run security:scan
```

O comando faz uma varredura rápida nos diretórios `backend/` e `frontend/`. Os relatórios ficam em `strix_runs/`, ignorado pelo Git. Para testar uma aplicação implantada, use apenas uma instância sua, autorizada e isolada, sem dados reais de produção.

## Status

**Estado: homologação pré-lançamento.** Consulte [`docs/preparacao-lancamento-publico.md`](docs/preparacao-lancamento-publico.md) antes de expor a aplicação a usuários externos.

Autenticação multiusuário, isolamento de dados por usuário, planos com limites, recorrências, investimentos com ledger próprio, backup/importação/reset no servidor e suítes automatizadas de frontend e backend estão implementados e testados. Por padrão a API escuta apenas em `127.0.0.1`.

---

<p align="center">
  <strong>Desenvolvido por Thierry Barreto</strong><br>
  <sub>Estudante de Análise e Desenvolvimento de Sistemas · Desenvolvedor Full Stack em formação</sub>
</p>

<p align="center">
  <sub>NX FINANCE — Suas finanças em reais, sem arredondamentos nem planilhas quebradas.</sub>
</p>
