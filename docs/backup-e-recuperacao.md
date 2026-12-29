# Backup e recuperação

## Backup automático

O backend cria backups cifrados por usuário em `backend/backups/<userId>`. Configure `BACKUP_ENCRYPTION_KEY` como 32 bytes em hexadecimal (64 caracteres) e guarde uma cópia fora do servidor, em um gerenciador de segredos. Sem essa chave, os arquivos não podem ser recuperados.

O espelhamento para S3, R2 ou MinIO é opcional. Configure `BACKUP_S3_BUCKET`, `BACKUP_S3_REGION`, `BACKUP_S3_ENDPOINT` quando necessário e credenciais `BACKUP_S3_ACCESS_KEY_ID` / `BACKUP_S3_SECRET_ACCESS_KEY` com permissão mínima para gravar e listar os objetos do bucket. Mantenha o bucket privado e habilite versionamento/retention conforme a política da equipe. Nunca coloque valores reais no repositório.

Os anexos ficam em `backend/uploads/receipts` por padrão. Em hospedagem, configure `RECEIPT_STORAGE_DIR` para um volume persistente e privado. Cada backup automático diário agora cria também `monevo-attachments-AAAA-MM-DD.json.gz.enc`, comprimido e cifrado com AES-256-GCM usando a mesma `BACKUP_ENCRYPTION_KEY`. O sidecar guarda os bytes dos comprovantes e a chave de objeto; o snapshot JSON guarda os metadados. Quando o espelhamento S3/R2 está configurado, os dois arquivos cifrados são enviados ao bucket.

O export JSON manual do usuário continua sem os bytes dos comprovantes. Backups automáticos são a cópia recuperável completa. Mantenha o volume de upload persistente para servir os arquivos em operação normal e habilite S3/R2 e/ou snapshots do volume para redundância fora do servidor. A perda da `BACKUP_ENCRYPTION_KEY` impede recuperar tanto o banco quanto os comprovantes.

## Restauração manual na aplicação

1. Copie o `.json.enc` para uma máquina controlada e configure a mesma `BACKUP_ENCRYPTION_KEY`.
2. No diretório `backend`, execute `npm run backup:decrypt -- <backup.json.enc> <restore.json>`.
3. Entre com a conta correta e importe o JSON em **Configurações → Dados**. Use substituição apenas quando quiser substituir os dados atuais dessa conta.
4. Apague o JSON decifrado depois de confirmar a importação.

## Ensaio isolado de restauração

O comando `npm run backup:restore-test -- <backup.json.enc> --confirm-restore` restaura por substituição uma cópia cifrada em um banco separado. Antes, configure no `backend/.env`:

```dotenv
RESTORE_TEST_DATABASE_URL=postgresql://usuario:senha@localhost:5432/monevo_test
RESTORE_TEST_USER_ID=<id de um usuário previamente criado no banco de teste>
RESTORE_TEST_RECEIPT_STORAGE_DIR=./restore-test-uploads
```

O comando recusa URLs cujo nome do banco não termine em `_test`, recusa o mesmo host/porta/nome do `DATABASE_URL`, exige o sinal explícito `--confirm-restore`, valida o snapshot antes da transação e não imprime a URL nem o conteúdo financeiro. A migração do schema precisa estar aplicada no banco de teste. O comando não cria contas, não altera produção e não configura credenciais S3.

O restore localiza o sidecar pela data do snapshot, valida a correspondência entre metadados e bytes, verifica tamanho e assinatura JPEG/PNG/WebP/PDF e grava os arquivos em `RESTORE_TEST_RECEIPT_STORAGE_DIR` (padrão `backend/restore-test-uploads`). Não aponte essa pasta ao diretório de uploads em uso. A configuração e a autenticação de S3/R2 dependem das credenciais do operador e precisam ser exercitadas no ambiente correspondente.

## Uso offline

O PWA instala o shell estático e consegue abrir a interface sem rede. Respostas da API nunca são colocadas no cache do service worker. A movimentação e os demais dados financeiros continuam exigindo conexão; o app informa isso ao ficar offline. Sincronização de alterações financeiras offline não está habilitada para evitar gravar operações com conflito sem uma resolução explícita.

## Rotina sugerida

- Fazer um ensaio de restauração após alterações no formato do backup ou no schema.
- Conferir o relatório de registros restaurados e avisos, além do health status de backups.
- Não considerar backup válido até que a restauração tenha sido verificada.
