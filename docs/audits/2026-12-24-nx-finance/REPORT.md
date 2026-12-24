# Auditoria de prontidão — NX FINANCE 360°

Data: 24/12/2026 · Branch: `audit/nx-finance-readiness` · Revisão estática e verificações locais.

## Resumo executivo

**Veredito: não liberar como SaaS multiusuário nem expor a API atual a clientes externos.** O repositório descreve e implementa principalmente um produto financeiro local, sem identidade ou isolamento de proprietário no modelo/API. Exportação, restauração e reset são globais. O servidor parte de loopback, o que reduz exposição por padrão, mas não substitui autenticação/isolamento para uma implantação remota. A experiência local tem cobertura funcional relevante; há lacunas acessíveis em tabelas móveis, tabs, ordenação e foco.

A conclusão mais importante é de sequência: estabilizar e decidir produto; construir identidade, autorização e tenancy com testes de isolamento; só então tratar migração de dados, cobrança e lançamento. Landing/waitlist estática pode ser validada antes da cobrança, desde que não exponha a API financeira.

### Prontidão (0–5)

| Eixo | Nota | Leitura |
|---|---:|---|
| Produto | 2 | Aplicação local utilizável; público e promessa SaaS não definidos. |
| UI/UX | 3 | Fluxos financeiros existem; responsividade perde campos/ações em tabelas. |
| Acessibilidade | 2 | Há skip link, foco visível e modal comum; seis correções verificáveis pendentes. |
| Arquitetura | 2 | Separação frontend/backend e serviços existentes; sem tenancy e com listas completas. |
| Segurança | 1 | Sem autenticação/autorização de usuário; operações administrativas usam header fixo. |
| Privacidade/LGPD | 2 | Exportação/reset existem; direitos, retenção de cópias e processos operacionais não demonstrados. |
| Multi-tenancy | 0 | Nenhum ownership por usuário/tenant nos modelos examinados. |
| Billing | 0 | Sem assinatura, entitlement ou processamento de cobrança no código pesquisado. |
| Operação/CI | 2 | Testes, lint e build do frontend passam; sem workflow `.github` encontrado e sem prova de staging/observabilidade. |
| Marca | 1 | Identificadores Monevo espalhados; mapa de migração precisa preservar compatibilidade de dados/PWA. |

Notas são avaliação desta auditoria, não certificação. Uma nota baixa indica bloqueio de lançamento ou decisão ausente, não defeito em cada fluxo local.

## Dez achados prioritários

| ID | Severidade | Achado | Impacto |
|---|---|---|---|
| SEC-01 | Crítica | API e dados sem autenticação/ownership | Exposição remota pode permitir acesso cruzado; bloqueia SaaS. |
| TEN-01 | Crítica | Modelos sem usuário/tenant | Não há limite confiável entre clientes. |
| SEC-02 | Alta | Header administrativo literal e proteção remota configurável | Import/reset/export não provam identidade nem papel. |
| DATA-01 | Alta | Operações de manutenção globais | Ações de um cliente poderiam afetar todos se reaproveitadas. |
| UX-01 | Alta | Tabelas escondem colunas/ações até 1023px | Valor e operações deixam de aparecer em telas móveis. |
| OPS-01 | Alta | Backups JSON sem cifragem implementada pelo serviço | Cópias contêm dados financeiros; ACL/destino do host não verificados. |
| PRIV-01 | Alta | Governança de dados/solicitações não demonstrada | Difícil operar direitos, retenção e descarte em SaaS. |
| A11Y-01 | Alta | Tabs usam semântica ARIA sem navegação completa | Teclado/leitor de tela pode não seguir o padrão anunciado. |
| A11Y-02 | Média | Ordenação de transações em `<th>` clicável | Ordenação não é controle de teclado e não anuncia estado. |
| PERF-01 | Alta | Listas sem paginação e rate limit em memória por IP | Escala, abuso e múltiplas instâncias ficam frágeis. |

Achados detalhados e evidência por caminho/linha estão em `FINDINGS.csv`; histórias e critérios estão em `BACKLOG.md`.

## Plano por fases

1. **Fase 0 — estabilização (P0):** corrigir bugs críticos; manter testes frontend; estabelecer CI, ambiente/configuração e decisão de roteamento. Não conectar testes backend a banco não isolado. Esforço: M.
2. **Fase 1 — fundação SaaS segura (P0):** autenticação, tenant/ownership obrigatório, autorização em toda consulta e mutação, migrações, testes negativos de isolamento, rate limits por identidade, segredos no servidor, staging, backups/restauração por tenant e revisão de segurança. **Bloqueia exposição pública da API financeira.** Esforço: G.
3. **Fase 2 — marca e sistema visual (P1):** identidade NX FINANCE, tokens/componentes, responsividade/acessibilidade e migração compatível de chaves locais, nome PWA, headers, env e docs. Manter aliases/migração para dados preexistentes. Esforço: G.
4. **Fase 3 — aquisição e receita (P1):** landing, proposta/planos, waitlist, cadastro/login/onboarding, e-mail e páginas legais; billing recorrente depois de decidir gateway, inadimplência, cancelamento e retenção. Landing sem API pode preceder cobrança. Esforço: G.
5. **Fase 4 — migração e operação (P1):** preview/backup/import idempotente por proprietário, suporte a direitos, retenção de backups, observabilidade, resposta a incidentes e rollout gradual. Esforço: G.

## Decisões de produto em aberto

- Começar com conta individual ou workspace familiar?
- Manual-first ou Open Finance no primeiro plano pago?
- Freemium, trial ou cobrança desde o início? Quais limites representam valor?
- Asaas ou Mercado Pago, considerando meios, custos contratados, webhooks e conciliação?
- Após cancelamento, por quanto tempo manter exportação e cópias?
- Quem atende solicitações de titulares e incidentes?

Assumimos nesta proposta um SaaS manual-first, com contas individuais inicialmente e landing/waitlist antes do billing; são hipóteses para validação, não decisões da pessoa. Não foram inventados preços.

## Escopo, método e verificação

Leitura estática de frontend, backend, Prisma, scripts de pacote, docs e configuração de exemplo. Revisões independentes de Sprout, Fig e Wren foram cruzadas com as referências de código; os bots não modificaram o repositório nem acessaram o PostgreSQL.

- Frontend: testes **117 passaram, 0 falharam**; lint concluiu com avisos; build de produção concluiu.
- `npm audit --omit=dev`: frontend 0 vulnerabilidades; backend reportou 4 achados HIGH transitivos (cadeias Prisma/config, `effect` e `mysql2`). Isso não prova que cada caminho esteja alcançável no runtime. Não foi executado `npm audit fix`.
- Backend tests foram omitidos: o helper usa Prisma/DATABASE_URL e cria/remove registros; não foi possível comprovar banco de auditoria isolado. Não se leu `.env` nem se acessou PostgreSQL.
- Não foram instaladas dependências, alterados código/migrations/schema ou iniciados servidores. Porta 5174 estava ocupada por processo preexistente PID 23084 na conferência final; não foi encerrado. 3001 e 5173 não tinham listener.
- Sem validação dinâmica em navegador/leitor de tela, teste de penetração, configuração de produção, ACL/criptografia do host, análise jurídica, preços negociados ou operação real.
- Sem `.github`/pipeline CI identificado no escopo pesquisado; sem diretório E2E/Playwright encontrado.

Pesquisa externa consultada em 24/12/2026: ANPD sobre direitos/papéis e comunicação de incidentes; documentação oficial de assinaturas recorrentes Asaas e Mercado Pago; site Organizze para referência de categoria. Concorrência e documentação não determinam posicionamento, preço ou aconselhamento jurídico. Fontes: [ANPD — titulares](https://www.gov.br/anpd/pt-br/assuntos/titular-de-dados), [ANPD — incidentes](https://www.gov.br/anpd/pt-br/anpd/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis), [Asaas — assinaturas](https://docs.asaas.com/docs/assinaturas-recorr%C3%AAncia), [Mercado Pago — assinaturas](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/overview), [Organizze](https://www.organizze.com.br/).

### Skills e métodos

Aplicados: revisão estática de segurança, acessibilidade, arquitetura, operação e design de roadmap; evidência por arquivo/linha e critérios de aceite. Não foram usados BMAD/PM/Architect, `/office-hours`, `grill-with-docs` ou Exa neste turno; a profundidade de descoberta de produto é limitada. Recomendações externas foram verificadas por páginas oficiais; não houve pesquisa de preços contratados.

## Aprovação

Fase 0 e Fase 1 são recomendadas para planejamento e implementação futura, mas **não estão implementadas nem aprovadas como lançamento**. Resultado atual: auditoria e backlog documental apenas. Para seguir a SaaS pública, trate SEC-01/TEN-01/SEC-02/DATA-01 como bloqueadores e decida o modelo individual/familiar e manual/Open Finance antes da migração.
