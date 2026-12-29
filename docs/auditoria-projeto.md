# Auditoria técnica do Monevo

**Data:** 27/12/2026  
**Escopo:** revisão do repositório, das alterações recentes de faturas/anexos, autenticação, auditoria, testes, build e documentação.

## Resumo executivo

O projeto tem uma base funcional completa para finanças pessoais, com frontend React/Vite, API Express, PostgreSQL/Prisma, autenticação por sessão, controle de acesso por usuário, testes automatizados e CI. Nesta revisão, as migrações de faturas e anexos já estavam aplicadas no banco local. Os testes unitários do frontend e backend, lint, build de produção e validação do schema Prisma passaram.

A validação manual com uma sessão autenticada no navegador ainda não foi concluída: a extensão do navegador estava conectada, mas não expôs nenhuma aba. Portanto, não afirmo que a navegação autenticada, a gravação do estado pago ou o ciclo completo de upload/download foram exercitados na conta do usuário.

## O que está implementado

- Faturas por cartão com períodos de fechamento/vencimento, detalhamento de compras, estados aberta/fechada/paga e ação para marcar/desmarcar pagamento. API em `backend/src/services/creditCardInvoiceService.js`; tela em `frontend/src/pages/CreditCardInvoicesPage.jsx`.
- Anexos privados em movimentações: JPEG, PNG, WebP e PDF, validação por assinatura do arquivo, limite de 8 MB por item, limite de 12 itens por movimentação e 250 MB por usuário. Os dois últimos limites agora são aplicados no serviço de upload.
- Exclusão de arquivos de anexo quando a movimentação ou os dados da conta são apagados, incluindo reset e substituição de dados importados.
- Exportação PDF de movimentações e faturas; exportação/backup de dados inclui o estado pago das faturas.
- Ferramenta de restauração de backup protegida para banco isolado com sufixo `_test`, confirmação explícita e verificação contra o banco ativo.
- Service worker atualiza o shell e evita armazenar respostas financeiras da API. O modo offline não permite consultar ou alterar os dados financeiros.
- Logout de todas as sessões, registro de eventos de auditoria e atraso progressivo para falhas de autenticação.
- CI com lint, testes, build, integração PostgreSQL e testes E2E; `.githooks` configurado no clone local.

## Pendências e problemas por prioridade

### P1 — fechar antes de produção ou de guardar dados importantes

1. **Backup remoto dos anexos ainda não foi homologado.** O backup diário agora inclui os bytes dos comprovantes em sidecar comprimido e cifrado com AES-256-GCM; quando S3/R2 está configurado, o sidecar é enviado junto do snapshot. O restore local de um comprovante foi validado em banco `_test`. Ainda falta configurar volume persistente/privado e credenciais, retenção e alertas do destino remoto, além de testar a recuperação a partir dele.
2. **Faturas não são snapshots imutáveis.** O estado pago é persistido, mas período, compras e total são calculados de novo a partir das movimentações. Editar/excluir uma movimentação antiga pode alterar o total exibido numa fatura já marcada como paga. Se for necessário histórico contábil estável, persistir linhas/total do fechamento e oferecer reconciliação explícita.
3. **Teste autenticado no navegador pendente.** A API respondeu sem sessão como esperado (401); isso não comprova o uso pela conta. Falta verificar: entrar, abrir faturas, marcar/desmarcar paga, anexar/baixar/apagar arquivo e conferir isolamento entre usuários.
4. **Restauração remota e rollback operacional pendentes.** O comando `npm run backup:restore-test` já restaurou um backup real com comprovante em `monevo_test`, com hash do arquivo conferido. Ainda falta ensaiar a recuperação de uma cópia S3/R2 depois de configurar o provedor e documentar o retorno à versão anterior. Não executar contra o banco de produção.
5. **Stripe e hospedagem fora deste escopo.** Nenhuma configuração ou validação de cobrança/publicação foi realizada; a implantação será feita por outra pessoa, conforme combinado.

### P2 — qualidade, escala e operação

1. **Testes E2E não cobrem faturas nem anexos.** `frontend/e2e/smoke.spec.js` cobre fluxos públicos; criar casos autenticados de fatura, upload/download, exclusão e estados de erro.
2. **Offline limitado ao shell.** O app abre recursos estáticos sem rede, mas dados, anexos e gravações dependem da API online. Sincronização offline ainda exige estratégia explícita para privacidade, conflitos e criptografia local.
3. **Uploads concorrentes podem ultrapassar quotas por uma margem.** O servidor verifica contagem e bytes antes de gravar, mas duas requisições simultâneas da mesma conta podem observar o mesmo saldo. Para quotas rígidas em produção, serializar a reserva por usuário ou usar armazenamento com quota atômica.
4. **Backups remotos e restauração operacional precisam de ensaio.** Definir credenciais, retenção, monitoramento, alerta de falha e procedimento de recuperação, sem testar sobre o banco de produção.
5. **Não há documentação OpenAPI/Swagger.** A API existe e é organizada por rotas, mas clientes externos não têm contrato navegável/versionado.
6. **Ambiente local sem Docker/Compose ou seed documentado.** O desenvolvimento depende da instalação local de Node/PostgreSQL e configuração manual. O clone já tem hooks ativos; essa lacuna não se aplica a `.githooks`.
7. **Paginação não é uniforme.** Movimentações têm suporte a paginação, mas coleções de várias áreas ainda podem crescer sem um contrato uniforme de limite/página.
8. **Acessibilidade e navegador móvel precisam de regressão contínua.** Há componentes acessíveis e axe no fluxo E2E, mas os novos fluxos de anexo/fatura ainda precisam ser cobertos em viewport pequeno, teclado e leitor de tela.

### P3 — evolução do produto e governança

- Internacionalização e conversão de moeda não existem; a experiência atual é pt-BR/BRL.
- O repositório não tem `LICENSE`, `CONTRIBUTING.md`, `CHANGELOG.md` nem `SECURITY.md` próprios. Criar esses arquivos apenas quando as regras de distribuição e contribuição forem decididas.
- Não há fluxo de anexos no aplicativo móvel nativo (o projeto é web/PWA).

## Verificações executadas

| Verificação | Resultado |
|---|---|
| Frontend: `npm run test` | 133 testes passaram |
| Backend: `npm run test:unit` | 50 testes passaram |
| Lint: `npm run lint` | passou |
| Build: `npm run build` | passou |
| Prisma: `npx prisma validate` | passou |
| `git diff --check` | sem erro de whitespace; avisos de linhas vazias finais em dois arquivos existentes |
| Migrações | o usuário confirmou aplicação das duas migrações de fatura/anexo |
| Sessão autenticada no navegador | não verificada; nenhuma aba foi exposta pelo navegador conectado |
| E2E / restauração com dados reais | não executados nesta validação local |

## Referências principais

- `backend/src/services/creditCardInvoiceService.js`
- `backend/src/services/transactionAttachmentService.js`
- `backend/src/controllers/transactionAttachmentController.js`
- `backend/scripts/restore-backup-test.js`
- `backend/prisma/migrations/20261227210000_credit_card_invoices/`
- `backend/prisma/migrations/20261227220000_transaction_attachments/`
- `frontend/src/pages/CreditCardInvoicesPage.jsx`
- `frontend/src/components/transactions/TransactionAttachmentsModal.jsx`
- `frontend/public/sw.js`
- `.github/workflows/ci.yml`

