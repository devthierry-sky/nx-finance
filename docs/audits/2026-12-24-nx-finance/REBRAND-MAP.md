# Mapa de rebranding — Monevo → NX FINANCE 360°

Inventário textual obtido por busca case-insensitive em README, docs, frontend e backend, ignorando `node_modules` e `dist`. Linhas referem-se ao estado examinado em 24/12/2026. Categorias agrupam ocorrências; linhas de documentos históricos ficam preservadas como registro. A contagem é de linhas com match, não de ocorrências individuais.

| Categoria / decisão | Arquivos e linhas | Ação e risco | Ordem |
|---|---|---|---|
| Identidade pública — renomear | `frontend/index.html:17`; `README.md:1,35,39,119,156,159,200,204,229,315,365`; `frontend/src/styles/design-tokens.css:2`; `frontend/src/components/layout/MainLayout.jsx:36,44,60-61`; `frontend/src/components/layout/Sidebar.jsx:74`; `frontend/src/pages/Transactions.jsx:52-53`; `frontend/src/pages/Dashboard.jsx:366`; `frontend/src/pages/settings/Settings.jsx:189,218,350`; `frontend/src/pages/investments/Investments.jsx:262-263`; `frontend/src/components/common/HelpModal.jsx:51`; `frontend/src/components/common/ErrorBoundary.jsx:43` | Atualizar título, textos e identidade visível. Rever screenshots, links e documentação. | Fase 2, após identidade aprovada |
| PWA/cache — migrar compatível | `frontend/public/manifest.webmanifest:2-3`; `frontend/public/sw.js:1,4` | Nome/short_name e cache keys; estratégia deve permitir atualização e invalidação do cache antigo sem apagar dados financeiros. | Fase 2; testar instalação atualizada |
| Chaves e armazenamento — manter alias/migrar | `frontend/src/context/ValueVisibilityContext.jsx:5`; `frontend/src/services/uiState.js:1`; `frontend/src/services/preferences.js:2-3`; `frontend/src/services/backupService.js:8-16,23`; `frontend/src/services/excelExport.js:100,379,850-851,860,863`; `frontend/src/pages/Transactions.jsx:52-53`; `frontend/src/pages/investments/Investments.jsx:262-263` | Prefixos/campos serializados e nomes de backup/export podem conter dado do usuário. Ler nomes antigos e novos durante migração; não renomear chave sem upgrade idempotente. | Fase 2/4, com fixture legado |
| API e logs operacionais — revisar/renomear com compatibilidade | `backend/src/server.js:12`; `backend/src/app.js:50,85`; `backend/src/middleware/security.js:17`; `backend/src/services/backupSchedulerService.js:39,53`; `frontend/src/services/backupService.js:8-23` | Headers, user-agent, nome de arquivo/pasta/log. Não mudar contrato silenciosamente; auditar destinos e ACL de backups. | Fase 1 segurança; Fase 2 nome |
| Configuração de ambiente — revisar | `frontend/.env.example:1`; `backend/.env.example:1,6` | Nomes VITE_BRAPI_API_KEY/BRAPI_TOKEN devem refletir uso real; nunca colocar segredo no bundle. Preferir compatibilidade temporária e documentar variável removida. | Fase 1; depois Fase 2 |
| Excel/exportação — renomear apresentação, preservar formatos | `frontend/src/services/excelExport.js:100,379,850-851,860,863`; `frontend/src/services/backupService.js:8-16,23` | Títulos/metadados de arquivo podem trocar; conteúdo/campos e importação antiga precisam manter compatibilidade. | Fase 2/4 |
| Docs ativas — atualizar | `docs/investimentos.md:1`; `docs/arquitetura-e-operacoes.md:1,18,31,71,88` | Atualizar nome do produto e referência operacional, preservando fatos históricos e migração. | Fase 2 |
| Documentação de projeto ativa — revisar contexto | `docs/superpowers/plans/2026-12-24-dashboard-improvements.md:105,109` | Manter registro de decisão/época; atualizar somente se plano continuar ativo. | Fase 2, triagem |
| Planos/specs históricos — manter | `docs/superpowers/specs/2026-12-15-categorias-exportacao-excel-design.md:1,10,18-19,25,51,102,236,321,333,412`; `docs/superpowers/plans/2026-12-15-categorias-exportacao-excel.md:21,25,98,111,147,156-159,167,176,180,185-199,231,301,341,380,395,443,511,577,651,713,752,757-759,846,897,916,933,937-939,943,947-949,1019,1070,1097,1103,1109-1110,1117,1128,1131,1161,1283` | Artefatos datados são trilha histórica. Não fazer replace em massa; adicionar nota de sucessão se útil. | Sem renomear |

## Regras da migração

1. Aprovar grafia, logo, domínio e marca antes de mexer nos identificadores públicos.
2. Fazer inventário de chaves LocalStorage, backups, exports e cache PWA; criar alias de leitura e migração repetível.
3. Não alterar dados reais nem substituir backups durante a rebrand. Validar com cópias/fixtures sintéticas.
4. Search adicional após mudança deve ignorar histórico deliberadamente preservado e documentar exceções.
5. Não incluir tokens ou credenciais em variáveis `VITE_*` nem em artefatos públicos.
