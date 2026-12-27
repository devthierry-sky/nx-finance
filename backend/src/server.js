import 'dotenv/config'
import app from './app.js'
import { startAutomaticQuoteRefresh } from './services/marketData/marketDataService.js'
import { startAutomaticBackup } from './services/backupSchedulerService.js'
import { assertAuthConfig } from './middleware/auth.js'

assertAuthConfig(process.env)

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL não foi definida no arquivo .env')
}

const PORT = process.env.PORT || 3001
// Por padrão a API fica acessível apenas no próprio computador.
// Use HOST=0.0.0.0 somente se precisar expor na rede (e leia os riscos no README).
const HOST = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1')

app.listen(PORT, HOST, () => {
  console.log(`NX FINANCE API running at http://${HOST}:${PORT}`)

  const automatic = startAutomaticQuoteRefresh()
  if (automatic.started) {
    console.log(`Atualização automática de cotações a cada ${Math.round(automatic.intervalMs / 60000)} min`)
  } else {
    console.log(`Atualização automática de cotações desativada: ${automatic.reason}`)
  }

  const backup = startAutomaticBackup()
  if (backup.started) {
    console.log(`Backup automático (${backup.scope === 'all-users' ? 'todos os usuários' : 'por usuário'}) a cada ${Math.round(backup.intervalMs / 3600000)} h`)
  } else {
    console.log(`Backup automático desativado: ${backup.reason}`)
  }
})
