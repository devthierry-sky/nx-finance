# Resend: email de verificação e redefinição de senha

O backend já envia confirmação de endereço e redefinição de senha pela API REST do Resend. Para habilitar o envio:

1. No painel Resend, adicione o domínio que será usado no campo `from` e publique no DNS os registros SPF/DKIM mostrados pelo painel. Aguarde o status do domínio ficar verificado.
2. Crie uma API key com permissão **Sending access**, limitada ao domínio verificado. O backend só chama o endpoint de envio de e-mail.
3. Configure as variáveis no ambiente do backend:

   ```dotenv
   RESEND_API_KEY=re_...
   RESEND_FROM_EMAIL="NX Finance <contas@seudominio.com.br>"
   APP_ORIGIN=http://localhost:5173
   REQUIRE_VERIFIED_EMAIL=false
   ```

   Use no `RESEND_FROM_EMAIL` um endereço do domínio verificado. `APP_ORIGIN` deve ser a origem exata do frontend, sem caminho.
4. Reinicie o backend e teste “Reenviar confirmação” ou o fluxo de redefinição de senha com uma conta autorizada pelo modo atual da sua conta Resend.
5. Só depois de verificar recebimento e links, habilite `REQUIRE_VERIFIED_EMAIL=true` se quiser bloquear login de contas ainda não verificadas.

Guarde `RESEND_API_KEY` apenas no ambiente do backend ou em um gerenciador de segredos. Não use uma variável `VITE_*` e não a envie ao navegador. Não a coloque no Git nem em mensagens. Se uma chave for exposta, revogue-a no painel e crie outra.

Referências oficiais: [permissões de API keys](https://resend.com/docs/dashboard/api-keys/permissions), [adicionar e verificar domínio](https://resend.com/docs/dashboard/domains/introduction) e [enviar e-mail](https://resend.com/docs/api-reference/emails/send-email).
