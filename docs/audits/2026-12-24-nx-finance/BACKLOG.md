# Backlog de implementação — NX FINANCE 360°

Sizing por um dev sênior: P ≤ 1 dia; M 2–5 dias; G > 5 dias. Estimativas não incluem aprovação de produto, suporte jurídico, negociação com fornecedores nem imprevistos de migração.

## Fase 0 — estabilização

### E0.1 — Corrigir comportamento móvel e acessibilidade

- **S0.1 (UX-01, A11Y-01/02):** substituir ocultação global de colunas por cartões/rolagem acessível e concluir padrão de tabs e ordenação. **Aceite:** 360px mantém todos os valores e ações; teclado opera tabs e ordena cabeçalhos com `aria-sort`; axe/manual sem bloqueador nos fluxos afetados. **Testes:** unitários de interação, snapshots responsivos e teclado/leitor de tela. **Arquivos prováveis:** `frontend/src/App.css`, `Transactions.jsx`, `Categories.jsx`, `investments/Investments.jsx`. **Esforço:** M.
- **S0.2 (A11Y-03):** conter/restaurar foco do menu móvel e Command Palette, revisar contraste dos tokens terciários. **Aceite:** foco vai/retorna ao acionador, Tab não escapa de diálogo modal e texto normal ≥4.5:1 em fundos usados. **Testes:** teclado, contraste automatizado e leitor de tela. **Arquivos:** `MainLayout.jsx`, `Sidebar.jsx`, `CommandPalette.jsx`, `design-tokens.css`. **Esforço:** M.

### E0.2 — Reprodutibilidade

- **S0.3 (OPS-02):** CI de instalação limpa, lint, testes e build frontend; definir estratégia de testes backend isolados. **Aceite:** workflow executa em PR; testes backend usam banco efêmero descartável e verificam URL antes de mutações. **Testes:** workflow e prova de que configuração de produção é recusada. **Arquivos:** `.github/workflows/*`, configs de teste e package scripts. **Esforço:** M.
- **S0.4 (DEP-01):** revisar dependências transitivas HIGH e política de upgrade Prisma. **Aceite:** versões corrigidas ou exceções com alcance, owner e vencimento; build/testes verdes. **Testes:** auditoria de dependências e regressão. **Arquivos:** `backend/package*.json`. **Esforço:** M.

## Fase 1 — segurança SaaS (bloqueia API pública)

### E1.1 — Identidade, autorização e tenancy

- **S1.1 (SEC-01):** identidade/sessão e autorização por recurso. **Aceite:** toda rota de dados requer identidade; testes anônimos retornam 401/403; papel e tenant vêm de sessão validada no servidor. **Testes:** integração por rota. **Arquivos:** `backend/src/app.js`, middleware, routes, config. **Esforço:** G.
- **S1.2 (TEN-01):** ownership/workspace obrigatório e migração com estratégia explícita para dados existentes. **Aceite:** constraint e consultas sempre escopadas; usuário A não lê/escreve/registra relação de B; backfill validado antes de tornar obrigatório. **Testes:** matriz cross-tenant negativa. **Arquivos:** `backend/prisma/schema.prisma`, migrations e services. **Esforço:** G.
- **S1.3 (DATA-01):** dividir manutenção global em export/import/reset por owner; ações globais só para papel administrativo autenticado e auditado. **Aceite:** usuário só afeta seus dados; operação privilegiada exige papel, confirmação e registro. **Testes:** acesso por papel/tenant. **Arquivos:** `maintenanceService.js`, controller, `security.js`, backup service. **Esforço:** G.

### E1.2 — Defesa e operação

- **S1.4 (SEC-02):** remover header administrativo fixo do frontend e impor autenticação/role; proteger CORS, segredos e ambiente remoto. **Aceite:** sem credencial/role não há manutenção; override remoto não abre endpoint sem identidade; nenhum segredo no bundle. **Testes:** integração e inspeção de bundle. **Arquivos:** `middleware/security.js`, `backupService.js`, config/env e brapi provider. **Esforço:** M.
- **S1.5 (PERF-01):** paginação/filtros e rate limit distribuído por identidade; cotas específicas para cotações/benchmarks. **Aceite:** limites máximos documentados e aplicados em todas as páginas/ordens; métricas de 429 e teste com múltiplas instâncias. **Arquivos:** transaction/market routes/services e middleware. **Esforço:** G.
- **S1.6 (OPS-01/PRIV-01):** backup cifrado, ACL, retenção e restauração por tenant; processo de exportação/eliminação e incidente. **Aceite:** chaves fora dos dados, restore testado, expiração inclusive nas cópias, owner e evidência operacional. **Testes:** restore e eliminação com fixtures. **Arquivos:** `backupSchedulerService.js`, manutenção e documentação operacional. **Esforço:** G.

## Fase 2 — marca e design system

- **S2.1 (BRAND-01):** definir identidade, logo, tokens e componentes NX FINANCE. **Aceite:** inventário de telas atualizado e contraste/foco verificados. **Testes:** regressão visual e acessibilidade. **Arquivos:** `frontend/src/styles/design-tokens.css`, componentes/layout, assets. **Esforço:** G.
- **S2.2 (BRAND-02):** migrar marca pública/PWA/headers/docs e manter alias de armazenamento legado. **Aceite:** instalação existente conserva dados e preferências; service worker/cache migra; APIs sem quebra. **Testes:** upgrade de perfil legado e build. **Arquivos:** `frontend/index.html`, manifest, `public/sw.js`, backup/preferences, `backend/src/server.js`, README/docs/env examples. **Esforço:** G.

## Fase 3 — aquisição e monetização

- **S3.1 (PROD-01):** decidir público, promessa, Open Finance, trial e limites; validar com entrevistas/teste. **Aceite:** decisão escrita com métricas e critérios de revisão. **Testes:** pesquisa com usuários, não teste de código. **Arquivos:** brief de produto. **Esforço:** M.
- **S3.2 (ACQ-01):** landing, waitlist, cadastro/login/onboarding e conteúdo legal aprovado. **Aceite:** caminho de ativação medido; waitlist não expõe API financeira; consentimentos registrados. **Testes:** E2E signup e abandono; revisão jurídica. **Arquivos:** `frontend/src` e backend de identidade. **Esforço:** G.
- **S3.3 (BILL-01):** integração recorrente, webhooks idempotentes, entitlement e reconciliação. **Aceite:** cenários pagos, falhos, retry, cancelamento e disputa reconciliados; gateway escolhido com custo/termos. **Testes:** sandbox do provedor e replay de webhook. **Arquivos:** novos billing services/routes/schema e frontend de planos. **Esforço:** G.

## Fase 4 — migração e lançamento controlado

- **S4.1 (MIG-01):** importar dados legados ao tenant autenticado com prévia, backup e idempotência. **Aceite:** reconciliação de contagens/relações; cópia local só removida por ação explícita; retentativa sem duplicar. **Testes:** fixtures variadas e falha parcial. **Arquivos:** `frontend/src/services/backupService.js`, backend maintenance/import. **Esforço:** G.
- **S4.2 (OPS-03):** observabilidade, suporte e rollout com rollback. **Aceite:** alertas, SLOs, runbooks, restauração e rollback ensaiados antes de ampliar tráfego. **Testes:** exercício de incidente e staging. **Arquivos:** deploy/CI/docs/telemetria. **Esforço:** G.

## Ordem e dependências

`E0.1/E0.2/E0.2` podem ocorrer em paralelo; E0.2 (CI) deve preceder mudanças grandes. E1.1 precede S1.3/S1.5/S1.6 e migração. S3.1 precede S3.2/S3.3; S1.1–S1.6 precedem qualquer cliente com dados financeiros. S2.2 e S4.1 precisam de plano de compatibilidade. S4.2 encerra rollout gradual. Não fixar preço antes de validação e custos reais.
