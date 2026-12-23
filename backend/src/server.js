import 'dotenv/config'
import app from './app.js'
import { startAutomaticQuoteRefresh } from './services/marketData/marketDataService.js'
import { startAutomaticBackup } from './services/backupSchedulerService.js'

const PORT = process.env.PORT || 3001
// Por padrão a API fica acessível apenas no próprio computador.
// Use HOST=0.0.0.0 somente se precisar expor na rede (e leia os riscos no README).
const HOST = process.env.HOST || '127.0.0.1'

app.listen(PORT, HOST, () => {
  console.log(`Monevo API running at http://${HOST}:${PORT}`)

  const automatic = startAutomaticQuoteRefresh()
  if (automatic.started) {
    console.log(`Atualização automática de cotações a cada ${Math.round(automatic.intervalMs / 60000)} min`)
  } else {
    console.log(`Atualização automática de cotações desativada: ${automatic.reason}`)
  }

  const backup = startAutomaticBackup()
  if (backup.started) {
    console.log(`Backup automático a cada ${Math.round(backup.intervalMs / 3600000)} h`)
  } else {
    console.log(`Backup automático desativado: ${backup.reason}`)
  }
})
