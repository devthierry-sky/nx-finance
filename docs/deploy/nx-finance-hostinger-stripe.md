# NX Finance: preparação para Stripe e Hostinger

Este documento acompanha a preparação do lançamento pago. Ele registra as decisões e os valores de ambiente necessários sem guardar credenciais.

## Estado do código

- O checkout cria sessões hospedadas da Stripe para os planos mensais e para o plano de pagamento único.
- A conta não recebe entitlement pago até a confirmação do Stripe.
- O webhook usa o corpo HTTP original e verifica a assinatura Stripe antes de processar eventos. O processamento de cobranças é idempotente por ID de pagamento.
- O frontend manda o visitante sem sessão para cadastro e, após a autenticação, continua para o checkout do plano escolhido.
- O checkout não será utilizável até configurar `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `APP_ORIGIN` e o endereço público da API.
- A tabela atual lista valores, mas a decisão sobre plano gratuito ainda está aberta. O comportamento atual concede os limites do Básico a contas sem assinatura; isso precisa ser alinhado com a oferta antes da abertura ao público.

## Escolha de hospedagem

O projeto precisa de Node.js e PostgreSQL. A Hostinger oferece dois caminhos:

| Caminho | Como funciona | Ponto de atenção |
| --- | --- | --- |
| Web/Cloud com Node.js | Deploy gerenciado de aplicações Vite e Express; o frontend e a API podem ser publicados como aplicações separadas. | PostgreSQL precisa ficar em um provedor externo. Tarefas recorrentes não devem depender de timers do processo; mover atualização de cotações para cron ou worker confiável. |
| VPS | Node.js e PostgreSQL podem rodar no mesmo servidor, com controle de rede e processos. | O operador fica responsável por atualizações, firewall, TLS, backups, monitoramento e recuperação do servidor. |

Para reduzir a administração do servidor, a opção inicial recomendada é Hostinger Web/Cloud para as aplicações e PostgreSQL gerenciado externo. Se a preferência for manter o banco na Hostinger, será necessário usar VPS e preparar operação e restauração do PostgreSQL antes de cadastrar clientes.

Documentação Hostinger consultada em 27/12/2026:

- [Opções de hospedagem Node.js](https://www.hostinger.com/support/node-js-hosting-options-at-hostinger/)
- [Limites de Node.js em Web e Cloud](https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/)
- [Bancos suportados por plano](https://www.hostinger.com/support/which-databases-and-data-tools-are-supported-at-hostinger/)
- [Deploy de aplicação Node.js](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/)

## Domínios e variáveis

O domínio final ainda precisa ser informado para montar as URLs de produção. O desenho previsto usa `app.<domínio>` para o frontend e `api.<domínio>` para o backend, com HTTPS em ambos.

### Backend

Configure no painel Hostinger ou no ambiente seguro do servidor:

```dotenv
NODE_ENV=production
AUTH_MODE=required
HOST=0.0.0.0
TRUST_PROXY=1
PORT=<porta fornecida pelo host>
APP_ORIGIN=https://app.<domínio>
API_ORIGIN=https://api.<domínio>
CORS_ORIGINS=https://app.<domínio>
OIDC_ISSUER=https://accounts.google.com
OIDC_CLIENT_ID=<client-id>
OIDC_CLIENT_SECRET=<client-secret>
OIDC_STATE_SECRET=<segredo-aleatório-com-pelo-menos-32-bytes>
TOTP_ENCRYPTION_KEY=<64-caracteres-hexadecimais-gerados-aleatoriamente>
BACKUP_ENCRYPTION_KEY=<64-caracteres-hexadecimais-gerados-aleatoriamente>
REQUIRE_VERIFIED_EMAIL=true
RESEND_API_KEY=<chave-de-envio-transacional>
RESEND_FROM_EMAIL="NX Finance <contas@<dominio-verificado>>"
DATABASE_URL=<URL PostgreSQL de produção com TLS conforme o provedor>
MARKET_AUTO_REFRESH_ENABLED=false
STRIPE_SECRET_KEY=<chave Stripe do modo de teste durante homologação>
STRIPE_WEBHOOK_SECRET=<segredo do endpoint de webhook de teste>
```

Em produção, o processo da API falha no boot se `APP_ORIGIN` não for uma origem HTTPS válida ou se não estiver incluída em `CORS_ORIGINS`. Use apenas origens exatas, sem curingas. Configure `VITE_API_URL` antes do build para apontar para a API pública.

Não usar `legacy_local`, não colocar segredo Stripe em variáveis `VITE_*` e não reutilizar credenciais de teste no modo live.
Mantenha `MARKET_AUTO_REFRESH_ENABLED=false` para não fazer polling global da brapi. A página não atualiza cotações ao abrir; o botão de atualização manual reutiliza o cache por ticker por 30 minutos. Cada ticker sem cache ainda consome uma chamada da API.
Gere `TOTP_ENCRYPTION_KEY` com `openssl rand -hex 32` e mantenha o mesmo valor entre reinicializações; a perda dessa chave impede a validação dos autenticadores já cadastrados. Aplique as migrações do Prisma com `npm run db:migrate` antes de iniciar a versão que usa cartões ou 2FA.
Gere `BACKUP_ENCRYPTION_KEY` separadamente com `openssl rand -hex 32`; backups automáticos não iniciam sem ela. `TRUST_PROXY=1` só é correto se houver exatamente um proxy confiável à frente da API; ajuste o número ou CIDRs ao caminho real do tráfego.
O servidor remove buckets de rate limit expirados diariamente e mantém eventos Stripe processados por 180 dias. Os backups automáticos são gravados cifrados como `.json.enc`; para restaurar localmente, execute `npm run backup:decrypt -- <backup.json.enc> <restore.json>` no backend, importe o JSON em Configurações e remova o arquivo temporário após a importação.

### Frontend

Defina `VITE_API_URL=https://api.<domínio>/api` no build do frontend. Variáveis `VITE_*` entram no bundle; somente a URL pública da API pertence ali.

O backend envia confirmação de e-mail e redefinição de senha pela API transacional do Resend. Verifique o domínio de envio antes de ativar `REQUIRE_VERIFIED_EMAIL=true`. A exclusão da conta encerra assinaturas recorrentes no Stripe e remove os dados do usuário; não inicia reembolso.

### Operacao e monitoramento

- Configure a verificacao externa de disponibilidade em `https://api.<dominio>/api/live` a cada minuto e alerte apos duas falhas consecutivas.
- Use `https://api.<dominio>/api/health` como verificacao de prontidao: testa o PostgreSQL e informa estado/ultima execucao dos backups, sem expor caminhos ou erros internos.
- A rotina do app cria snapshots JSON por usuario diariamente e aplica `BACKUP_RETENTION_DAYS` (padrao: 30). O disco do app nao substitui backup do PostgreSQL.
- Em Hostinger Web/Cloud, habilite snapshots gerenciados do PostgreSQL no provedor do banco e configure um espelho S3/R2/MinIO com `BACKUP_S3_BUCKET`, `BACKUP_S3_REGION`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_ACCESS_KEY_ID` e `BACKUP_S3_SECRET_ACCESS_KEY`.
- Configure criptografia padrao no bucket e uma regra de ciclo de vida. A exclusao da conta remove snapshots locais; copias ja enviadas ao bucket permanecem ate o prazo definido pelo bucket.
- Defina retencao de ao menos 30 dias no banco e no bucket; ensaie restauracao em banco separado antes de atualizar producao.
- Acompanhe logs da API e falhas de webhook; nao registre senhas, tokens de sessao, links de redefinicao ou segredos.

### Homologacao obrigatoria

Em ambiente isolado, aplique `npm run db:migrate` no backend e valide: cadastro nao verificado, confirmacao e expiracao do link, redefinicao de senha com revogacao de sessoes antigas, compra, reenvio do mesmo webhook, cancelamento, reembolso do Vitalicio, backup/restauracao e exclusao de conta. Use somente chaves Stripe de teste e um banco criado para homologacao.

### Stripe

Durante a homologação, configurar o endpoint:

```text
https://api.<domínio>/api/billing/webhook/stripe
```

Selecionar estes eventos:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `charge.refunded`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.paid`
- `invoice.payment_failed`

Depois de validar a compra, renovação, falha de pagamento e cancelamento no modo de teste, criar um endpoint separado em modo live e trocar as duas chaves secretas no ambiente de produção.

## Bloqueios antes de aceitar clientes pagantes

1. Definir se o plano Básico é pago ou gratuito, os valores finais, eventual período de teste e as regras de cancelamento/reembolso.
2. Configurar o domínio, DNS, TLS, frontend, API e PostgreSQL de produção.
3. Configurar e validar Stripe Checkout e webhooks no modo de teste, incluindo reenvio de eventos.
4. Verificar o domínio de envio no Resend e homologar confirmação de e-mail e redefinição de senha.
5. Validar isolamento de dados, cobranca, migracoes e builds no pipeline e em staging; rodar integracao somente com banco descartavel. O build do frontend e a validacao do schema Prisma passaram neste preparo.
6. Configurar backup cifrado do PostgreSQL fora do app, retenção, alertas e ensaio de restauração.
7. Confirmar termos, privacidade, suporte, dados do vendedor e politica de reembolso. A exclusao de conta ja esta disponivel em Configuracoes.
8. Revisar conteúdo público e documentação, que ainda conservam referências antigas ao Monevo.

## Critérios de homologação

- Conta recém-criada consegue iniciar checkout do plano escolhido e volta para o aplicativo após pagamento confirmado.
- Nenhum retorno de navegador, por si só, concede acesso pago; apenas estado confirmado pelo Stripe.
- Assinatura inválida, evento adulterado e checkout abandonado não ativam plano.
- Reenvio do mesmo evento não duplica pagamento nem altera o resultado.
- Pagamento recorrente falho, recuperação de cobrança, cancelamento no fim do período e pagamento único refletem o estado correto no aplicativo.
- Dados de um usuário não aparecem em conta diferente.
- Migrações aplicam em banco descartável, backup restaura em ambiente limpo e o deploy pode ser revertido.
