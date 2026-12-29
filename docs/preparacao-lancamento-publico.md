# Preparação para hospedagem e lançamento público

**Estado revisado em 28/12/2026:** código local validado; ainda não publicado. Este documento não configura DNS, hospedagem, Stripe, credenciais de produção ou dados reais.

## O que está pronto no código

- Frontend React/Vite e API Express/Prisma separados, com build de produção e migrações versionadas.
- Sessões por cookie HttpOnly, validação CSRF, escopo por usuário, rate limits e headers de segurança.
- API com `/api/live` para liveness e `/api/health` para banco/prontidão.
- CI com testes do frontend, backend unitário, integração PostgreSQL e Playwright.
- Os backups automáticos usam AES-256-GCM quando `BACKUP_ENCRYPTION_KEY` está configurada; há espelhamento S3 compatível opcional para arquivos de backup do banco.
- A API agora recusa subir em produção sem `APP_ORIGIN` HTTPS e sem essa origem exata em `CORS_ORIGINS`.

## Bloqueios antes de aceitar público

### P0 — dados, privacidade e operação

1. **Armazenamento de comprovantes.** O código agora cifra e inclui os arquivos nos backups diários e no espelhamento S3/R2. Antes do lançamento, o operador ainda precisa configurar `RECEIPT_STORAGE_DIR` em volume persistente/privado e habilitar/verificar o espelhamento ou snapshots do volume no host.
2. **Restauração.** O restore local foi executado em `monevo_test` com um comprovante, e o SHA-256 do arquivo restaurado coincidiu com o original. Antes do lançamento, ainda falta ensaiar o fluxo com a cópia remota do provedor escolhido e documentar como voltar à versão anterior. Nunca apontar a ferramenta de restore de teste para produção.
3. **Termos, privacidade e suporte.** Revisar com responsável jurídico os textos públicos, retenção, operadores/subprocessadores, base legal, pagamentos e exclusão. O contato público informado é `Suporte@nxsystems.com`, mas a verificação DNS de 28/12/2026 encontrou Null MX e SPF `-all` em `nxsystems.com`; o endereço não está pronto para receber/enviar e-mail. Configurar uma caixa real com o provedor escolhido e publicar os registros MX, SPF, DKIM e DMARC corretos antes de anunciar esse contato. Depois, testar envio e recebimento. Definir também a identidade/responsabilidade do encarregado de dados.
4. **Segredos.** Configurar em cofre do host: `DATABASE_URL`, `APP_ORIGIN`, `CORS_ORIGINS`, `BACKUP_ENCRYPTION_KEY`, `TOTP_ENCRYPTION_KEY`, `OIDC_STATE_SECRET` quando Google estiver habilitado e credenciais de e-mail. Gerar chaves independentes, manter cópia segura e validar procedimento de rotação/recuperação.
5. **Migrações e banco.** Criar banco de produção separado, configurar TLS conforme o provedor, fazer backup inicial, aplicar `npm run db:migrate` durante janela controlada e verificar `/api/health` antes de liberar tráfego.

### P1 — experiência pública e suporte

1. **Oferta comercial.** Decidir se o plano Básico é gratuito, preços, teste, cancelamento e reembolso. O checkout Stripe e o fluxo de webhooks seguem sem homologação, intencionalmente fora deste preparo.
2. **E-mail.** Verificar o domínio do Resend e homologar confirmação de conta e recuperação de senha. Ativar `REQUIRE_VERIFIED_EMAIL=true` somente depois do teste ponta a ponta.
3. **Autenticação Google.** Se disponível no lançamento, cadastrar origens e callback HTTPS no console OIDC e homologar login, erro do provedor, logout e retorno ao app.
4. **Teste autenticado.** Repetir no ambiente de homologação: cadastro/login, sessão renovada, logout de todas as sessões, CRUD de despesas, ciclos/faturas, anexos, backup/exportação, exclusão de conta e isolamento entre duas contas.
5. **Monitoramento.** Adicionar alertas externos de disponibilidade, erros, latência, falhas de backup/e-mail e espaço em disco. Logs atuais não substituem rastreamento de erros do frontend nem alertas operacionais.
6. **Agendadores.** O serviço roda backups, recorrências e tarefas de mercado dentro do processo. Começar com uma única réplica de API ou extrair os jobs para worker/cron com lock distribuído antes de escalar horizontalmente.
7. **Reversão.** Documentar versão anterior, como reimplantar, como confirmar health e como lidar com migrações incompatíveis. Não existe rollback automático de migração destrutiva.

### P2 — divulgação e governança

- Criar domínio final, DNS, HTTPS, política de cache do frontend e `VITE_API_URL` do build de produção.
- Adicionar `robots.txt`/sitemap com o domínio final e confirmar metadados/preview social da landing page.
- Ampliar E2E para fluxos autenticados de cartões e anexos; o E2E atual foca landing e cadastro.
- Publicar política de incidentes e documentação pública da API, se integrações externas forem oferecidas; testar o canal `Suporte@nxsystems.com` após habilitar o serviço de e-mail do domínio.
- Definir licença, processo de contribuição e changelog antes de abrir o código a contribuições públicas.

## Verificações locais desta revisão

- Testes do frontend, backend unitário, lint, build, validação do Prisma e E2E Playwright passaram; os 2 E2E cobrem landing/acessibilidade e cadastro em banco de teste.
- O lint termina com avisos de variáveis/importações JSX não reconhecidas em `TransactionFormModal.jsx`; limpar ou suprimir de forma justificada antes de exigir lint sem avisos.
- `npm audit --audit-level=high`: 0 vulnerabilidades reportadas em todas as dependências do frontend e backend.
- O restore real com um comprovante foi executado em `monevo_test` e o SHA-256 do arquivo restaurado coincidiu com o original. O teste criou e removeu usuário/dados temporários.
- Nenhum endpoint de produção, domínio, DNS, Stripe, hospedagem ou credencial foi alterado.

