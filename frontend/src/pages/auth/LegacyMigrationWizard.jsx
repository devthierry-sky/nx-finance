import { useState } from 'react'
import { NxBrandLogo } from '../../components/common/NxBrandLogo'
import { Button } from '../../components/common/Button'
import { useSession } from '../../context/sessionState.js'
import { apiClient } from '../../services/api/apiClient.js'
import './migration.css'
import '../../App.css'

const STEPS = [
  { id: 'backup', title: 'Backup obrigatório' },
  { id: 'preview', title: 'Prévia dos dados' },
  { id: 'confirm', title: 'Confirmação explícita' },
  { id: 'done', title: 'Reconciliação' }
]

const LEGACY_KEYS = [
  'monevo_categories',
  'monevo_investments',
  'monevo_recurring_bills',
  'monevo_transactions',
  'monevo_budgets',
  'monevo_goals',
  'monevo_settings',
  'monevo_hide_values'
]

function detectLegacyData() {
  if (typeof localStorage === 'undefined') return { found: false, keys: [], counts: {} }
  const found = []
  const counts = {}
  for (const key of LEGACY_KEYS) {
    try {
      const raw = localStorage.getItem(key)
      if (raw) {
        let parsed
        try { parsed = JSON.parse(raw) } catch { parsed = raw }
        const count = Array.isArray(parsed) ? parsed.length : (parsed && typeof parsed === 'object' ? Object.keys(parsed).length : 1)
        found.push(key)
        counts[key] = count
      }
    } catch {}
  }
  return { found: found.length > 0, keys: found, counts }
}

export function LegacyMigrationWizard({ onComplete }) {
  const { authenticated } = useSession()
  const [stepIndex, setStepIndex] = useState(0)
  const [legacy] = useState(() => authenticated ? detectLegacyData() : null)
  const [selected, setSelected] = useState({})
  const [strategy, setStrategy] = useState('merge')
  const [confirmed, setConfirmed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState(null)

  const current = STEPS[stepIndex]
  const totalLegacyCount = Object.values(legacy?.counts ?? {}).reduce((a, b) => a + b, 0)

  const finish = () => {
    // Marca onboarding como concluído/pulado para não cair em loop com /app
    try { localStorage.setItem('nx_legacy_migration_done', '1') } catch { /* ignora */ }
    if (onComplete) onComplete()
    else window.location.href = '/app'
  }

  const nextStep = () => {
    if (stepIndex < STEPS.length - 1) setStepIndex(stepIndex + 1)
    else finish()
  }

  const prevStep = () => {
    if (stepIndex > 0) setStepIndex(stepIndex - 1)
  }

  const handleBackup = async () => {
    if (!legacy?.found) {
      nextStep()
      return
    }
    const data = {}
    for (const key of legacy.keys) {
      try { data[key] = JSON.parse(localStorage.getItem(key) || '{}') } catch { data[key] = localStorage.getItem(key) }
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `monevo-backup-local-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    setSelected(Object.fromEntries(legacy.keys.map(k => [k, true])))
    nextStep()
  }

  const handleImport = async () => {
    setSubmitting(true)
    try {
      const payload = {}
      for (const key of Object.keys(selected)) {
        if (selected[key]) {
          try { payload[key] = JSON.parse(localStorage.getItem(key) || '{}') } catch { payload[key] = localStorage.getItem(key) }
        }
      }
      // A importação real usa o endpoint de maintenance do backend (protegido por auth)
      const res = await apiClient.post('/maintenance/import', { mode: 'merge', data: payload, strategy })
      setResult(res.data)
      nextStep()
    } catch (error) {
      setResult({ error: error.message || 'Erro na importação.' })
      setSubmitting(false)
    }
  }

  return (
    <div className="migration-wizard">
      <header className="migration-header">
        <div className="migration-container">
          <NxBrandLogo size={32} showBadge={true} badgeText="360°" />
          <h1 className="migration-title">Importar seus dados do Monevo</h1>
          <p className="migration-subtitle">Etapa {stepIndex + 1} de {STEPS.length} · {current.title}</p>
        </div>
      </header>

      <main className="migration-main">
        <div className="migration-container">
          <nav className="migration-stepper" aria-label="Etapas da importação">
            {STEPS.map((s, i) => (
              <div key={s.id} className={`migration-step ${i === stepIndex ? 'active' : ''} ${i < stepIndex ? 'done' : ''}`}>
                <span className="migration-step-number">{i + 1}</span>
                <span className="migration-step-title">{s.title}</span>
              </div>
            ))}
          </nav>

          {current.id === 'backup' && (
            <section className="migration-panel">
              <div className="migration-alert">
                <strong>Antes de importar, salve uma cópia de segurança local.</strong>
                Seus dados no navegador <strong>não serão apagados</strong> nesta etapa.
              </div>
              {legacy?.found ? (
                <>
                  <p className="migration-text">
                    Encontramos {legacy.keys.length} tipo(s) de dados locais ({totalLegacyCount} registro(s) no total).
                  </p>
                  <ul className="migration-list">
                    {legacy.keys.map((key) => (
                      <li key={key} className="migration-list-item">
                        <span className="migration-list-key">{key}</span>
                        <span className="migration-list-count">{legacy.counts[key]} registro(s)</span>
                      </li>
                    ))}
                  </ul>
                  <div className="migration-actions">
                    <Button variant="secondary" onClick={handleBackup} className="migration-btn-backup">
                      Baixar backup local (.json)
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <p className="migration-text">Não foram encontrados dados locais do Monevo neste navegador.</p>
                  <p className="migration-text">Você pode importar um arquivo de backup JSON legado ou continuar com a conta vazia.</p>
                  <div className="migration-actions">
                    <Button variant="outline" onClick={nextStep}>
                      Continuar com conta vazia
                    </Button>
                  </div>
                </>
              )}
              <div className="migration-actions" style={{ marginTop: 'var(--space-8)' }}>
                <Button variant="primary" onClick={handleBackup} disabled={submitting}>
                  {submitting ? 'Processando…' : 'Baixar backup e continuar'}
                </Button>
                <Button variant="secondary" onClick={finish} disabled={submitting}>
                  Pular por enquanto e ir ao painel
                </Button>
              </div>
            </section>
          )}

          {current.id === 'preview' && (
            <section className="migration-panel">
              <p className="migration-text">Revise os dados que serão importados para sua conta NX FINANCE.</p>
              <div className="migration-preview">
                {Object.entries(selected).map(([key, checked]) => (
                  <div key={key} className="migration-preview-item">
                    <label className="migration-preview-label">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => setSelected({ ...selected, [key]: e.target.checked })}
                      />
                      {key} ({legacy?.counts[key] ?? 0} registro(s))
                    </label>
                  </div>
                ))}
              </div>
              <div className="migration-strategy">
                <label className="migration-strategy-label">Estratégia de importação:</label>
                <div className="migration-strategy-options">
                  <label className="migration-strategy-option">
                    <input
                      type="radio"
                      name="strategy"
                      value="merge"
                      checked={strategy === 'merge'}
                      onChange={(e) => setStrategy(e.target.value)}
                    />
                    Importar apenas novos (recomendado) — não duplica em retentativa
                  </label>
                  <label className="migration-strategy-option">
                    <input
                      type="radio"
                      name="strategy"
                      value="replace"
                      checked={strategy === 'replace'}
                      onChange={(e) => setStrategy(e.target.value)}
                    />
                    Mesclar mantendo dados mais recentes
                  </label>
                </div>
              </div>
              <div className="migration-actions" style={{ marginTop: 'var(--space-8)' }}>
                <Button variant="secondary" onClick={prevStep}>Voltar</Button>
                <Button variant="primary" onClick={nextStep} disabled={!Object.values(selected).some(Boolean)}>
                  Continuar para confirmação
                </Button>
              </div>
            </section>
          )}

          {current.id === 'confirm' && (
            <section className="migration-panel migration-confirm">
              {result?.error && (
                <div className="migration-alert migration-alert-confirm" role="alert">
                  A importação não foi concluída: {result.error}
                </div>
              )}
              <div className="migration-alert migration-alert-confirm">
                <strong>Confirmação explícita requerida.</strong>
                Esta ação enviará os dados selecionados para sua conta NX FINANCE. Sua cópia local <strong>não será apagada</strong> nesta etapa.
              </div>
              <div className="migration-confirm-summary">
                <p className="migration-text">Origem: Navegador local ({totalLegacyCount} registro(s))</p>
                <p className="migration-text">Destino: Sua conta NX FINANCE ({authenticated ? 'autenticada' : 'não autenticada'})</p>
                <p className="migration-text">Estratégia: {strategy === 'merge' ? 'Importar apenas novos' : 'Mesclar mantendo dados mais recentes'}</p>
              </div>
              <div className="migration-checkbox">
                <label className="migration-checkbox-label">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  Li o resumo e confirmo a importação destes dados para minha conta NX FINANCE. Entendo que a cópia local permanecerá no navegador até que eu escolha removê-la.
                </label>
              </div>
              <div className="migration-actions" style={{ marginTop: 'var(--space-8)' }}>
                <Button variant="secondary" onClick={prevStep}>Voltar</Button>
                <Button variant="primary" onClick={handleImport} disabled={!confirmed || submitting}>
                  {submitting ? 'Importando…' : 'Importar dados'}
                </Button>
              </div>
            </section>
          )}

          {current.id === 'done' && (
            <section className="migration-panel migration-done">
              <div className="migration-alert migration-alert-success">
                <strong>Importação concluída.</strong>
              </div>
              {result && (
                <div className="migration-result">
                  <p className="migration-text">Registros processados com sucesso.</p>
                  <pre className="migration-result-json">{JSON.stringify(result, null, 2)}</pre>
                </div>
              )}
              <div className="migration-actions">
                <p className="migration-text">
                  Sua cópia local permanece no navegador. Você pode removê-la nas Configurações quando estiver confortável.
                </p>
                <Button variant="primary" onClick={finish}>
                  Ir para o Dashboard
                </Button>
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  )
}

export default LegacyMigrationWizard
