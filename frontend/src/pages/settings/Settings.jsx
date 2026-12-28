

import { useCallback, useEffect, useRef, useState } from 'react'
import { User } from 'lucide-react'
import { getProfileAvatar, resizeAvatarFile, setProfileAvatar } from '../../utils/profileAvatar.js'
import {
  buildBackup,
  clearLegacyData,
  hasLegacyData,
  importBackup,
  migrateLocalData,
  previewBackupImport,
  previewLocalMigration,
  readMigrationStatus,
  resetServerData
} from '../../services/backupService'
import { readPreferences, savePreferences, applyUiPreferences } from '../../services/preferences'
import { apiClient } from '../../services/api/apiClient.js'
import CreditCardInvoices from '../../components/settings/CreditCardInvoices'
import { useSession } from '../../context/sessionState.js'
import {
  Button,
  Input,
  Select,
  Modal,
  Card,
  CardContent,
  useFeedback
} from '../../components/common'
import '../../App.css'

const ENTITY_LABELS = {
  categories: 'Categorias',
  investments: 'Investimentos',
  recurringBills: 'Contas recorrentes',
  recurringBillOccurrences: 'Ocorrências recorrentes',
  transactions: 'Movimentações',
  budgets: 'Orçamentos',
  goals: 'Metas',
  investmentTransactions: 'Operações de investimento',
  investmentIncomes: 'Proventos',
  investmentPriceHistory: 'Histórico de preços',
  investmentBenchmarkHistory: 'Indicadores de mercado',
  investmentAllocationTargets: 'Alocação ideal'
}

function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function EntityCounts({ counts }) {
  return (
    <ul className="migration-counts" style={{ margin: 0, paddingLeft: '20px', lineHeight: 1.8 }}>
      {Object.entries(ENTITY_LABELS).map(([entity, label]) => (
        <li key={entity}>
          {label}: <strong>{counts?.[entity] ?? 0}</strong>
        </li>
      ))}
    </ul>
  )
}

function ProfileAvatarField({ userId, onSaved, onError }) {
  const fileInputRef = useRef(null)
  const [avatarUrl, setAvatarUrl] = useState(() => getProfileAvatar(userId))
  const [busy, setBusy] = useState(false)

  const handleFileChange = async event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      onError('Selecione um arquivo de imagem válido.')
      return
    }
    setBusy(true)
    try {
      const dataUrl = await resizeAvatarFile(file, 256)
      setProfileAvatar(userId, dataUrl)
      setAvatarUrl(dataUrl)
      onSaved()
    } catch (error) {
      onError(error.message || 'Não foi possível atualizar a foto.')
    } finally {
      setBusy(false)
    }
  }

  const handleRemove = () => {
    setProfileAvatar(userId, '')
    setAvatarUrl('')
    onSaved()
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
      <div
        style={{
          width: 64,
          height: 64,
          borderRadius: '50%',
          border: '1px solid var(--color-border-subtle, rgba(255,255,255,0.12))',
          background: 'var(--color-bg-tertiary, rgba(255,255,255,0.06))',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          flexShrink: 0
        }}
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt="Foto do perfil" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <User size={28} strokeWidth={1.75} />
        )}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          style={{ display: 'none' }}
        />
        <Button variant="secondary" loading={busy} onClick={() => fileInputRef.current?.click()}>
          {avatarUrl ? 'Trocar foto' : 'Escolher foto'}
        </Button>
        {avatarUrl && (
          <Button variant="ghost" onClick={handleRemove}>
            Remover foto
          </Button>
        )}
      </div>
    </div>
  )
}

function IssueList({ issues = [] }) {
  if (issues.length === 0) return null

  return (
    <div style={{ marginTop: '12px' }}>
      {issues.map((issue, index) => (
        <p
          key={`${issue.entity}-${issue.id ?? 'geral'}-${index}`}
          className={issue.level === 'error' ? 'form-error' : 'form-hint'}
          role={issue.level === 'error' ? 'alert' : 'status'}
        >
          [{ENTITY_LABELS[issue.entity] || issue.entity}]
          {issue.id ? ` ${issue.id}:` : ''} {issue.message}
        </p>
      ))}
    </div>
  )
}

function ImportReport({ report }) {
  if (!report) return null

  return (
    <div style={{ marginTop: '16px' }}>
      <h4 style={{ marginBottom: '8px' }}>Resultado no servidor</h4>
      <ul style={{ margin: 0, paddingLeft: '20px', lineHeight: 1.8 }}>
        {Object.entries(ENTITY_LABELS).map(([entity, label]) => {
          const item = report[entity]
          if (!item) return null
          const parts = [
            item.created ? `${item.created} criado(s)` : null,
            item.reused ? `${item.reused} reutilizado(s)` : null,
            item.skipped ? `${item.skipped} já existente(s)` : null
          ].filter(Boolean)
          return <li key={entity}>{label}: {parts.join(', ') || 'sem registros'}</li>
        })}
      </ul>
      {Array.isArray(report.warnings) && report.warnings.length > 0 && (
        <details style={{ marginTop: '12px' }}>
          <summary>{report.warnings.length} aviso(s)</summary>
          {report.warnings.map((warning, index) => (
            <p key={index} className="form-hint">{warning}</p>
          ))}
        </details>
      )}
    </div>
  )
}

function ReconciliationReport({ reconciliation }) {
  if (!reconciliation) return null

  return (
    <div style={{ marginTop: '16px' }}>
      <h4 style={{ marginBottom: '8px' }}>Reconciliação com o servidor</h4>
      <ul style={{ margin: 0, paddingLeft: '20px', lineHeight: 1.8 }}>
        {Object.entries(reconciliation).map(([entity, item]) => (
          <li key={entity} style={{ color: item.missing.length ? 'var(--color-warning)' : undefined }}>
            {ENTITY_LABELS[entity] || entity}: {item.found}/{item.local} encontrados
            {item.missing.length > 0 ? ` (${item.missing.length} não localizado(s))` : ''}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Settings() {
  const { confirm, notify } = useFeedback()
  const { user, logout, session: currentSession } = useSession()
  const [initialPreferences] = useState(() => readPreferences())
  const [monthlyLimit, setMonthlyLimit] = useState(() => Number(initialPreferences.monthlyLimit) || 2000)
  const [density, setDensity] = useState(() => initialPreferences.density === 'compact' ? 'compact' : 'comfortable')
  const [fontSize, setFontSize] = useState(() => ['small', 'medium', 'large'].includes(initialPreferences.fontSize) ? initialPreferences.fontSize : 'medium')
  const [theme, setTheme] = useState(() => initialPreferences.theme === 'light' ? 'light' : 'dark')
  const [savedUiSettings, setSavedUiSettings] = useState(() => ({
    monthlyLimit: Number(initialPreferences.monthlyLimit) || 2000,
    density: initialPreferences.density === 'compact' ? 'compact' : 'comfortable',
    fontSize: ['small', 'medium', 'large'].includes(initialPreferences.fontSize) ? initialPreferences.fontSize : 'medium',
    theme: initialPreferences.theme === 'light' ? 'light' : 'dark'
  }))
  const [isDataModalOpen, setIsDataModalOpen] = useState(false)
  const [exportData, setExportData] = useState('')
  const [isExporting, setIsExporting] = useState(false)
  const [isResetting, setIsResetting] = useState(false)

  const [migrationPreview, setMigrationPreview] = useState(null)
  const [migrationReport, setMigrationReport] = useState(null)
  const [migrationStatus, setMigrationStatus] = useState(() => readMigrationStatus())
  const [isMigrating, setIsMigrating] = useState(false)
  const [isMigrationModalOpen, setIsMigrationModalOpen] = useState(false)

  const [pendingImport, setPendingImport] = useState(null)
  const [importMode, setImportMode] = useState('merge')
  const [importConfirmation, setImportConfirmation] = useState('')
  const [importError, setImportError] = useState('')
  const [importReport, setImportReport] = useState(null)
  const [isImporting, setIsImporting] = useState(false)
  const [subscription, setSubscription] = useState(null)
  const [billingLoading, setBillingLoading] = useState(true)
  const [billingAction, setBillingAction] = useState(false)
  const [emailAction, setEmailAction] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [accountSessions, setAccountSessions] = useState([])
  const [auditEvents, setAuditEvents] = useState([])
  const [creditCards, setCreditCards] = useState([])
  const [creditCardInvoices, setCreditCardInvoices] = useState([])
  const [cardDraft, setCardDraft] = useState({ name: '', brand: '', lastFour: '', creditLimit: '', closingDay: '1', dueDay: '10' })
  const [accountToolsLoading, setAccountToolsLoading] = useState(true)
  const [savingCard, setSavingCard] = useState(false)
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(Boolean(user?.twoFactorEnabled))
  const [totpEnrollment, setTotpEnrollment] = useState(null)
  const [totpCode, setTotpCode] = useState('')
  const [totpRecoveryCodes, setTotpRecoveryCodes] = useState([])
  const [totpBusy, setTotpBusy] = useState(false)

  const startTwoFactor = async () => {
    setTotpBusy(true)
    try {
      setTotpEnrollment(await apiClient.post('/auth/totp/setup', {}))
      setTotpCode('')
    } catch (error) { notify(error?.message || 'Não foi possível ativar a proteção por código.', { tone: 'error' }) }
    finally { setTotpBusy(false) }
  }

  const confirmTwoFactor = async () => {
    setTotpBusy(true)
    try {
      const result = await apiClient.post('/auth/totp/confirm', { code: totpCode })
      setTwoFactorEnabled(true)
      setTotpEnrollment(null)
      setTotpCode('')
      setTotpRecoveryCodes(result.recoveryCodes || [])
      notify('Proteção extra ativada. No próximo acesso, use um novo código do aplicativo autenticador.')
    } catch (error) { notify(error?.message || 'Código inválido. Confira o aplicativo autenticador.', { tone: 'error' }) }
    finally { setTotpBusy(false) }
  }

  const disableTwoFactor = async () => {
    setTotpBusy(true)
    try {
      await apiClient.post('/auth/totp/disable', { code: totpCode })
      setTwoFactorEnabled(false)
      setTotpCode('')
      notify('Verificação em duas etapas desativada.')
    } catch (error) { notify(error?.message || 'Código inválido.', { tone: 'error' }) }
    finally { setTotpBusy(false) }
  }

  const reloadAccountTools = useCallback(async () => {
    try {
      const [sessions, cards, events, invoices] = await Promise.all([
        apiClient.get('/auth/sessions'),
        apiClient.get('/credit-cards'),
        apiClient.get('/audit-events'),
        apiClient.get('/credit-cards/invoices')
      ])
      setAccountSessions(Array.isArray(sessions) ? sessions : [])
      setCreditCards(Array.isArray(cards) ? cards : [])
      setAuditEvents(Array.isArray(events) ? events : [])
      setCreditCardInvoices(Array.isArray(invoices) ? invoices : [])
    } catch (error) {
      notify(error?.message || 'Não foi possível carregar cartões e sessões.', { tone: 'error' })
    } finally { setAccountToolsLoading(false) }
  }, [notify])

  useEffect(() => {
    const timer = window.setTimeout(() => { void reloadAccountTools() }, 0)
    return () => window.clearTimeout(timer)
  }, [reloadAccountTools])

  const saveCreditCard = async event => {
    event.preventDefault()
    setSavingCard(true)
    try {
      const card = await apiClient.post('/credit-cards', {
        ...cardDraft,
        lastFour: cardDraft.lastFour || null,
        creditLimit: cardDraft.creditLimit === '' ? null : Number(cardDraft.creditLimit),
        closingDay: Number(cardDraft.closingDay), dueDay: Number(cardDraft.dueDay)
      })
      setCreditCards(current => [...current, card])
      void reloadAccountTools()
      setCardDraft({ name: '', brand: '', lastFour: '', creditLimit: '', closingDay: '1', dueDay: '10' })
      notify('Cartão cadastrado.')
    } catch (error) { notify(error?.message || 'Não foi possível cadastrar o cartão.', { tone: 'error' }) }
    finally { setSavingCard(false) }
  }

  const removeCreditCard = async id => {
    try {
      await apiClient.delete(`/credit-cards/${id}`)
      setCreditCards(current => current.filter(card => card.id !== id))
    } catch (error) { notify(error?.message || 'Não foi possível remover o cartão.', { tone: 'error' }) }
  }

  const toggleInvoicePaid = async invoice => {
    const paid = invoice.status !== 'paid'
    try {
      await apiClient.patch(`/credit-cards/invoices/${invoice.creditCardId}/${invoice.periodEnd}/payment`, { paid })
      const [invoices, events] = await Promise.all([apiClient.get('/credit-cards/invoices'), apiClient.get('/audit-events')])
      setCreditCardInvoices(Array.isArray(invoices) ? invoices : [])
      setAuditEvents(Array.isArray(events) ? events : [])
      notify(paid ? 'Fatura marcada como paga.' : 'Fatura voltou para pendente.')
    } catch (error) { notify(error?.message || 'Não foi possível atualizar a fatura.', { tone: 'error' }) }
  }

  const revokeAccountSession = async id => {
    try {
      await apiClient.delete(`/auth/sessions/${id}`)
      setAccountSessions(current => current.filter(session => session.id !== id))
      notify('Sessão encerrada.')
    } catch (error) { notify(error?.message || 'Não foi possível encerrar a sessão.', { tone: 'error' }) }
  }

  const revokeAllAccountSessions = async () => {
    const confirmed = await confirm({
      title: 'Sair de todas as sessões?',
      message: 'Sua sessão neste dispositivo também será encerrada. Você precisará entrar novamente.',
      confirmLabel: 'Sair de todas'
    })
    if (!confirmed) return
    try {
      await apiClient.delete('/auth/sessions')
      await logout()
    } catch (error) { notify(error?.message || 'Não foi possível encerrar as sessões.', { tone: 'error' }) }
  }

  useEffect(() => {
    let active = true
    apiClient.get('/billing/subscription')
      .then(result => { if (active) setSubscription(result.subscription || null) })
      .catch(() => { if (active) setSubscription(null) })
      .finally(() => { if (active) setBillingLoading(false) })
    return () => { active = false }
  }, [])

  const requestEmailConfirmation = async () => {
    setEmailAction(true)
    try {
      await apiClient.post('/auth/verification/request', { email: user?.email })
      notify('Se o e-mail ainda não estiver confirmado, enviaremos um link de confirmação.')
    } catch (error) {
      notify(error?.message || 'Não foi possível enviar o link de confirmação.', { tone: 'error' })
    } finally {
      setEmailAction(false)
    }
  }

  const handleCancelSubscription = async () => {
    const confirmed = await confirm({
      title: 'Cancelar a renovação do plano?',
      message: 'O plano continuará disponível até o fim do período já pago. Depois disso, a conta volta aos limites do Básico.',
      confirmText: 'Cancelar renovação',
      cancelText: 'Manter plano',
      variant: 'danger'
    })
    if (!confirmed) return
    setBillingAction(true)
    try {
      const result = await apiClient.post('/billing/subscription/cancel')
      setSubscription(current => current ? { ...current, cancelAtPeriodEnd: result.cancelAtPeriodEnd } : current)
      notify('A renovação foi cancelada. O acesso pago continua até o fim do período atual.')
    } catch (error) {
      notify(error?.message || 'Não foi possível cancelar a renovação.', { tone: 'error' })
    } finally {
      setBillingAction(false)
    }
  }

  const handleDeleteAccount = async () => {
    const confirmed = await confirm({
      title: 'Excluir sua conta e os dados financeiros?',
      message: 'Sua conta e seus dados financeiros serão removidos. Se você tem um plano pago, a cobrança recorrente será encerrada. Cópias de segurança já armazenadas podem continuar disponíveis até o prazo de exclusão definido.',
      warning: 'Esta ação é permanente. Exporte um backup antes de continuar.',
      confirmText: 'Excluir conta permanentemente',
      cancelText: 'Manter conta',
      variant: 'danger'
    })
    if (!confirmed) return
    setDeletingAccount(true)
    try {
      await apiClient.delete('/auth/account', { body: { confirmation: deleteConfirmation } })
      await logout()
      window.location.replace('/')
    } catch (error) {
      notify(error?.message || 'Não foi possível excluir a conta.', { tone: 'error' })
    } finally {
      setDeletingAccount(false)
    }
  }

  const loadSettings = () => {
    const settings = readPreferences()
    setMonthlyLimit(Number(settings.monthlyLimit) || 2000)
    setDensity(settings.density === 'compact' ? 'compact' : 'comfortable')
    setFontSize(['small', 'medium', 'large'].includes(settings.fontSize) ? settings.fontSize : 'medium')
    setTheme(settings.theme === 'light' ? 'light' : 'dark')
  }

  useEffect(() => {
    applyUiPreferences({ density, fontSize, theme })
  }, [density, fontSize, theme])

  const saveSettings = () => {
    const settings = { monthlyLimit, density, fontSize, theme }
    savePreferences(settings)
    applyUiPreferences(settings)
    setSavedUiSettings(settings)
    notify('Configurações salvas com sucesso.')
  }

  const undoSettings = () => {
    setMonthlyLimit(savedUiSettings.monthlyLimit)
    setDensity(savedUiSettings.density)
    setFontSize(savedUiSettings.fontSize)
    setTheme(savedUiSettings.theme)
    applyUiPreferences(savedUiSettings)
  }

  const currentUiSettings = { monthlyLimit, density, fontSize, theme }
  const hasUnsavedUiSettings = Object.keys(currentUiSettings).some(
    key => currentUiSettings[key] !== savedUiSettings[key]
  )

  const handleExportData = async () => {
    setIsExporting(true)
    try {
      const allData = await buildBackup()
      setExportData(JSON.stringify(allData, null, 2))
      setIsDataModalOpen(true)
    } catch (error) {
      notify(error?.message || 'Não foi possível exportar os dados.', { tone: 'error' })
    } finally {
      setIsExporting(false)
    }
  }

  const handleDownloadExport = () => {
    const blob = new Blob([exportData], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `nx-finance-backup-${new Date().toISOString().split('T')[0]}.json`
    a.click()
    URL.revokeObjectURL(url)
    try { localStorage.setItem('nx_last_backup_at', new Date().toISOString()) } catch { /* ignore */ }
  }

  const handleImportFile = (event) => {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return

    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const { backup, preview } = previewBackupImport(e.target.result)
        setPendingImport({ backup, preview, fileName: file.name })
        setImportMode('merge')
        setImportConfirmation('')
        setImportError('')
        setImportReport(null)
      } catch (error) {
        notify(error?.message || 'Arquivo de backup inválido.', { tone: 'error' })
      }
    }
    reader.readAsText(file)
  }

  const handleDownloadCurrentBackup = async () => {
    try {
      const current = await buildBackup()
      downloadJson(current, `monevo-backup-antes-de-restaurar-${new Date().toISOString().slice(0, 10)}.json`)
      notify('Backup atual baixado.')
    } catch (error) {
      notify(error?.message || 'Não foi possível baixar o backup atual.', { tone: 'error' })
    }
  }

  const handleConfirmImport = async () => {
    if (!pendingImport) return

    if (importMode === 'replace' && importConfirmation !== 'SUBSTITUIR') {
      setImportError('Digite SUBSTITUIR para confirmar a restauração.')
      return
    }

    setIsImporting(true)
    setImportError('')

    try {
      const result = await importBackup(pendingImport.backup, {
        mode: importMode,
        confirmation: importConfirmation
      })

      if (!result.imported) {
        setImportError('O backup contém erros de validação. Corrija-os antes de importar.')
        return
      }

      setImportReport(result)
      loadSettings()
      notify(
        importMode === 'replace'
          ? 'Backup restaurado no servidor.'
          : 'Backup mesclado ao servidor.'
      )
    } catch (error) {
      setImportError(error?.message || 'Não foi possível importar o backup.')
    } finally {
      setIsImporting(false)
    }
  }

  const handleResetData = async () => {
    const confirmed = await confirm({
      title: 'Apagar todos os seus dados?',
      message: 'Isso apagará todas as suas movimentações, contas, orçamentos, metas e investimentos. Sua conta continuará ativa, mas os dados financeiros não poderão ser recuperados.',
      warning: 'Esta ação é irreversível. Faça um backup antes. A cópia antiga que existir neste navegador será preservada como segurança.',
      confirmText: 'Apagar todos os dados',
      cancelText: 'Cancelar',
      variant: 'danger'
    })

    if (!confirmed) return

    setIsResetting(true)
    try {
      await resetServerData()
      notify('Todos os seus dados financeiros foram apagados.', {
        tone: 'info',
        duration: 5000
      })
    } catch (error) {
      notify(error?.message || 'Não foi possível apagar os dados.', { tone: 'error' })
    } finally {
      setIsResetting(false)
    }
  }

  const handleOpenMigration = () => {
    setMigrationPreview(previewLocalMigration())
    setMigrationReport(null)
    setIsMigrationModalOpen(true)
  }

  const handleMigrate = async () => {
    if (migrationPreview?.hasErrors || isMigrating) return

    const confirmed = await confirm({
      title: 'Adicionar estes dados à sua conta?',
      message: 'Os dados encontrados neste navegador serão adicionados à sua conta. Se você repetir esta etapa, os mesmos registros não serão duplicados.',
      warning: 'A cópia local NÃO será apagada. Você poderá removê-la depois, após conferir a reconciliação.',
      confirmText: 'Migrar dados',
      variant: 'primary'
    })

    if (!confirmed) return

    setIsMigrating(true)
    try {
      const result = await migrateLocalData()
      setMigrationReport(result)
      setMigrationStatus(readMigrationStatus())
      notify(
        result.imported
          ? 'Migração concluída. Confira a reconciliação.'
          : result.empty
            ? 'Não há dados locais para migrar.'
            : 'A migração não foi executada: corrija os erros indicados.',
        { tone: result.imported ? 'success' : 'info' }
      )
    } catch (error) {
      notify(error?.message || 'Não foi possível migrar os dados locais.', { tone: 'error' })
    } finally {
      setIsMigrating(false)
    }
  }

  const handleClearLegacyData = async () => {
    const confirmed = await confirm({
      title: 'Remover a cópia local?',
      message: 'A cópia financeira guardada neste navegador será removida. Os dados já adicionados à sua conta não serão afetados.',
      warning: 'Faça isso apenas depois de conferir que a migração foi reconciliada. Esta ação não pode ser desfeita.',
      confirmText: 'Remover cópia local',
      variant: 'danger'
    })

    if (!confirmed) return

    clearLegacyData()
    setMigrationStatus(null)
    setMigrationPreview(null)
    notify('A cópia deste navegador foi removida. Os dados da sua conta continuam disponíveis.', { tone: 'info' })
  }

  const legacyDataExists = hasLegacyData()

  return (
    <div className="page-container settings-page">
      <header className="page-header">
        <div className="page-header-content">
          <h1 className="page-header-title">Configurações</h1>
          <p className="page-header-subtitle">Gerencie sua conta, plano, preferências e dados do NX Finance</p>
        </div>
      </header>

      <section className="section" id="settings-account">
        <Card className="settings-card settings-account-card">
          <div className="card-header"><h3 className="card-title">Conta e plano</h3></div>
          <CardContent>
            {user?.email && <p style={{ marginTop: 0 }}>E-mail: <strong>{user.email}</strong></p>}
            <div style={{ marginBottom: 16 }}>
              <p className="form-hint" style={{ marginTop: 0, marginBottom: 8 }}>Foto de perfil (exibida no menu lateral):</p>
              <ProfileAvatarField userId={user?.id} onSaved={() => toast.success('Foto de perfil atualizada.')} onError={msg => toast.error(msg)} />
            </div>
            {user?.email && user.emailVerificationRequired && !user.emailVerified && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '16px' }}>
                <p className="form-hint" style={{ margin: 0 }}>Confirme seu e-mail para proteger a conta e contratar um plano.</p>
                <Button variant="secondary" onClick={requestEmailConfirmation} loading={emailAction}>Enviar confirmação</Button>
              </div>
            )}
            {billingLoading ? <p className="form-hint">Carregando plano…</p> : (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
                <div>
                  <p style={{ margin: '0 0 6px' }}><strong>Plano:</strong> {subscription?.plan === 'profissional' ? 'Profissional' : subscription?.plan === 'vitalicio' ? 'Vitalício' : 'Básico'}</p>
                  <p className="form-hint" style={{ margin: 0 }}>
                    {!subscription ? 'Sem assinatura paga ativa.' : subscription.cancelAtPeriodEnd
                      ? `Renovação cancelada; acesso até ${new Date(subscription.currentPeriodEnd).toLocaleDateString('pt-BR')}.`
                      : subscription.status === 'past_due' ? 'Pagamento pendente. Atualize a cobrança para manter o plano.'
                        : subscription.interval === 'lifetime' ? 'Acesso vitalício.'
                          : `Próxima renovação em ${new Date(subscription.currentPeriodEnd).toLocaleDateString('pt-BR')}.`}
                  </p>
                </div>
                {subscription && ['active', 'past_due'].includes(subscription.status) && subscription.interval !== 'lifetime' && !subscription.cancelAtPeriodEnd && (
                  <Button variant="ghost" onClick={handleCancelSubscription} loading={billingAction}>Cancelar renovação</Button>
                )}
                {!subscription && <Button variant="secondary" onClick={() => window.location.assign('/planos')}>Ver planos</Button>}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="section" id="settings-cards">
        <Card className="settings-card">
          <div className="card-header"><h3 className="card-title">Cartões de crédito</h3></div>
          <CardContent>
            <p className="form-hint" style={{ marginTop: 0 }}>Cadastre fechamento e vencimento para organizar seus cartões. Não informe o número completo nem o CVV.</p>
            <form onSubmit={saveCreditCard} className="credit-card-form">
              <Input label="Nome" required value={cardDraft.name} onChange={e => setCardDraft({ ...cardDraft, name: e.target.value })} placeholder="Ex.: Nubank" />
              <Input label="Bandeira" value={cardDraft.brand} onChange={e => setCardDraft({ ...cardDraft, brand: e.target.value })} placeholder="Visa" />
              <Input label="Últimos 4 dígitos" inputMode="numeric" maxLength={4} value={cardDraft.lastFour} onChange={e => setCardDraft({ ...cardDraft, lastFour: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
              <Input label="Limite (R$)" type="number" min="0" step="0.01" value={cardDraft.creditLimit} onChange={e => setCardDraft({ ...cardDraft, creditLimit: e.target.value })} />
              <Input label="Fecha no dia" type="number" min="1" max="31" required value={cardDraft.closingDay} onChange={e => setCardDraft({ ...cardDraft, closingDay: e.target.value })} />
              <Input label="Vence no dia" type="number" min="1" max="31" required value={cardDraft.dueDay} onChange={e => setCardDraft({ ...cardDraft, dueDay: e.target.value })} />
              <Button variant="primary" type="submit" loading={savingCard}>Adicionar cartão</Button>
            </form>
            {accountToolsLoading ? <p className="form-hint">Carregando…</p> : creditCards.length === 0 ? <p className="form-hint">Nenhum cartão cadastrado.</p> : (
              <div className="settings-list">
                {creditCards.map(card => <div key={card.id} className="settings-list-row">
                  <span><strong>{card.name}</strong>{card.lastFour ? ` •••• ${card.lastFour}` : ''} — fecha dia {card.closingDay}, vence dia {card.dueDay}{card.creditLimit != null ? ` — limite R$ ${Number(card.creditLimit).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : ''}</span>
                  <Button variant="ghost" size="sm" onClick={() => removeCreditCard(card.id)}>Remover</Button>
                </div>)}
              </div>
            )}
            <CreditCardInvoices invoices={creditCardInvoices} loading={accountToolsLoading} onTogglePaid={toggleInvoicePaid} />
          </CardContent>
        </Card>
      </section>

      <section className="section" id="settings-sessions">
        <Card className="settings-card">
          <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}><h3 className="card-title">Sessões ativas</h3><Button variant="danger" size="sm" onClick={revokeAllAccountSessions} disabled={accountToolsLoading || accountSessions.length === 0}>Sair de todas</Button></div>
          <CardContent>
            <p className="form-hint" style={{ marginTop: 0 }}>Veja onde sua conta está conectada e encerre sessões individualmente ou em todos os dispositivos.</p>
            {accountToolsLoading ? <p className="form-hint">Carregando…</p> : accountSessions.map(session => <div key={session.id} className="settings-list-row">
              <span className="session-description"><strong>{session.id === currentSession?.id ? 'Este dispositivo' : 'Sessão ativa'}</strong><small>Criada em {new Date(session.createdAt).toLocaleString('pt-BR')} · expira em {new Date(session.expiresAt).toLocaleDateString('pt-BR')}</small></span>
              {session.id !== currentSession?.id && <Button variant="ghost" size="sm" onClick={() => revokeAccountSession(session.id)}>Encerrar</Button>}
            </div>)}
            {!accountToolsLoading && accountSessions.length === 0 && <p className="form-hint">Nenhuma sessão ativa encontrada.</p>}
          </CardContent>
        </Card>
      </section>

      <section className="section" id="settings-security-history">
        <Card className="settings-card">
          <div className="card-header"><h3 className="card-title">Histórico de segurança</h3></div>
          <CardContent>
            <p className="form-hint" style={{ marginTop: 0 }}>Entradas recentes de login, importação e exportação de dados, redefinição e exclusão da conta.</p>
            {accountToolsLoading ? <p className="form-hint">Carregando…</p> : auditEvents.length ? auditEvents.map(event => <div key={event.id} className="settings-list-row"><span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, width: '100%', flexWrap: 'wrap' }}><strong>{({ 'auth.password_login': 'Login com senha', 'auth.sessions_revoked_all': 'Todas as sessões encerradas', 'auth.registered': 'Conta criada', 'auth.oidc_login': 'Login com Google', 'auth.totp_enabled': 'Verificação em duas etapas ativada', 'auth.totp_disabled': 'Verificação em duas etapas desativada', 'transaction.created': 'Movimentação criada', 'transaction.updated': 'Movimentação editada', 'transaction.deleted': 'Movimentação excluída', 'category.created': 'Categoria criada', 'category.updated': 'Categoria editada', 'category.deleted': 'Categoria excluída', 'budget.created': 'Orçamento criado', 'budget.updated': 'Orçamento editado', 'budget.deleted': 'Orçamento excluído', 'goal.created': 'Meta criada', 'goal.updated': 'Meta editada', 'goal.deleted': 'Meta excluída', 'recurring_bill.created': 'Conta recorrente criada', 'recurring_bill.updated': 'Conta recorrente editada', 'recurring_bill.deleted': 'Conta recorrente excluída', 'credit_card.created': 'Cartão criado', 'credit_card.updated': 'Cartão editado', 'credit_card.deleted': 'Cartão excluído', 'credit_card_invoice.paid': 'Fatura paga', 'credit_card_invoice.reopened': 'Fatura voltou para pendente', 'investment.created': 'Investimento criado', 'investment.updated': 'Investimento editado', 'investment.deleted': 'Investimento excluído', 'investment_income.created': 'Provento criado', 'investment_income.updated': 'Provento editado', 'investment_income.deleted': 'Provento excluído', 'investment_transaction.created': 'Operação de investimento criada', 'investment_transaction.updated': 'Operação de investimento editada', 'investment_transaction.deleted': 'Operação de investimento excluída', 'investment_allocation.updated': 'Alocação de investimentos atualizada', 'recurring_bill.occurrence_paid': 'Conta recorrente marcada como paga', 'recurring_bill.occurrence_unpaid': 'Conta recorrente marcada como pendente', 'recurring_bill.occurrence_amount_updated': 'Valor de ocorrência atualizado', 'data.export': 'Exportação de dados', 'data.import': 'Importação de dados', 'data.reset': 'Dados redefinidos', 'account.delete_requested': 'Exclusão da conta solicitada' })[event.action] || event.action}</strong><small>{new Date(event.createdAt).toLocaleString('pt-BR')}</small></span></div>) : <p className="form-hint">Nenhum evento registrado ainda.</p>}
          </CardContent>
        </Card>
      </section>

      <section className="section" id="settings-security">
        <Card className="settings-card">
          <div className="card-header"><h3 className="card-title">Verificação em duas etapas</h3></div>
          <CardContent>
            <p className="form-hint" style={{ marginTop: 0 }}>Adicione uma confirmação pelo celular ao entrar na conta. Além da senha, você informa um código de um aplicativo autenticador, como Google Authenticator ou Microsoft Authenticator.</p>
            {!twoFactorEnabled && !totpEnrollment && <Button variant="secondary" onClick={startTwoFactor} loading={totpBusy}>Proteger conta com código do celular</Button>}
            {totpEnrollment && <div style={{ display: 'grid', gap: 12 }}>
              <p style={{ margin: 0 }}>No aplicativo autenticador, escolha adicionar uma conta e informe esta chave:</p>
              <code style={{ overflowWrap: 'anywhere', padding: 12, background: 'var(--color-bg-secondary)', borderRadius: 8 }}>{totpEnrollment.secret}</code>
              <p className="form-hint" style={{ margin: 0 }}>Depois, digite aqui o código de 6 números que aparece no aplicativo.</p>
              <Input label="Código do aplicativo" inputMode="numeric" autoComplete="one-time-code" value={totpCode} onChange={event => setTotpCode(event.target.value.replace(/\D/g, '').slice(0, 6))} />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Button variant="primary" onClick={confirmTwoFactor} loading={totpBusy} disabled={totpCode.length !== 6}>Confirmar e ativar</Button>
                <Button variant="ghost" onClick={() => { setTotpEnrollment(null); setTotpCode('') }}>Cancelar</Button>
              </div>
            </div>}
            {twoFactorEnabled && <div style={{ display: 'grid', gap: 12 }}>
              <p style={{ margin: 0, color: 'var(--color-success)' }}>Sua conta pede um código do aplicativo autenticador ao entrar. Para desativar, informe o código atual abaixo.</p>
              {totpRecoveryCodes.length > 0 && <div style={{ display: 'grid', gap: 8, padding: 12, border: '1px solid var(--color-warning)', borderRadius: 8 }}>
                <strong>Guarde estes códigos de emergência</strong>
                <p className="form-hint" style={{ margin: 0 }}>Use um deles se perder acesso ao aplicativo autenticador. Cada código funciona uma única vez e não será mostrado novamente.</p>
                <code style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: 6 }}>
                  {totpRecoveryCodes.map(code => <span key={code}>{code}</span>)}
                </code>
                <Button variant="secondary" onClick={() => setTotpRecoveryCodes([])}>Guardei os códigos</Button>
              </div>}
              <div style={{ display: 'flex', alignItems: 'end', gap: 12, flexWrap: 'wrap' }}>
                <Input label="Código do aplicativo" inputMode="numeric" autoComplete="one-time-code" value={totpCode} onChange={event => setTotpCode(event.target.value.replace(/\D/g, '').slice(0, 6))} />
                <Button variant="danger" onClick={disableTwoFactor} loading={totpBusy} disabled={totpCode.length !== 6}>Desativar proteção extra</Button>
              </div>
            </div>}
          </CardContent>
        </Card>
      </section>


      <section className="section" id="settings-appearance">
        <Card className="settings-card">
          <div className="card-header">
            <h3 className="card-title">Geral</h3>
          </div>
          <CardContent>
            <p className="form-hint" style={{ marginTop: 0 }}>
              Essas opções afetam apenas este navegador. O limite mensal será sugerido ao criar um orçamento.
            </p>
            <div className="settings-appearance-grid">
              <Input
                label="Limite mensal padrão (R$)"
                type="number"
                step="0.01"
                min="0"
                value={monthlyLimit}
                onChange={(e) => setMonthlyLimit(Number(e.target.value) || 0)}
                placeholder="Ex: 2000.00"
              />
              <Select
                label="Espaçamento da tela"
                value={density}
                onChange={(e) => setDensity(e.target.value)}
                options={[
                  { value: 'comfortable', label: 'Mais espaçado' },
                  { value: 'compact', label: 'Mais conteúdo na tela' }
                ]}
              />
              <Select
                label="Tamanho da fonte"
                value={fontSize}
                onChange={(e) => setFontSize(e.target.value)}
                options={[
                  { value: 'small', label: 'Pequena' },
                  { value: 'medium', label: 'Média' },
                  { value: 'large', label: 'Grande' }
                ]}
              />
              <Select
                label="Tema"
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
                options={[
                  { value: 'dark', label: 'Escuro' },
                  { value: 'light', label: 'Claro' }
                ]}
              />
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="section" id="settings-backup">
        <Card className="settings-card">
          <div className="card-header">
            <h3 className="card-title">Backup dos seus dados</h3>
          </div>
          <CardContent>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: '250px' }}>
                  <p style={{ color: 'var(--color-text-secondary)', marginBottom: '8px' }}>
                    Baixe uma cópia das suas movimentações, metas, investimentos e demais informações para guardar ou transferir.
                  </p>
                </div>
                <Button variant="secondary" onClick={handleExportData} loading={isExporting}>
                  Exportar dados
                </Button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap', paddingTop: '16px', borderTop: '1px solid var(--color-border-primary)' }}>
                <div style={{ flex: 1, minWidth: '250px' }}>
                  <p style={{ color: 'var(--color-text-secondary)', marginBottom: '8px' }}>
                  Recupere dados de um arquivo de backup. Você pode acrescentá-los aos dados atuais ou substituir tudo.
                  </p>
                </div>
                <div>
                  <Button
                    variant="secondary"
                    onClick={() => document.getElementById('import-file')?.click()}
                  >
                    Importar dados
                  </Button>
                  <input
                    type="file"
                    accept=".json"
                    onChange={handleImportFile}
                    style={{ display: 'none' }}
                    id="import-file"
                    aria-label="Selecionar arquivo de backup"
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="section" id="settings-migration">
        <Card className="settings-card">
          <div className="card-header">
            <h3 className="card-title">Importar dados deste navegador</h3>
          </div>
          <CardContent>
            {legacyDataExists ? (
              <>
                <p style={{ color: 'var(--color-text-secondary)', marginBottom: '12px' }}>
                  Encontramos dados financeiros salvos neste navegador. Você pode trazê-los para sua conta sem apagar esta cópia.
                </p>
                {migrationStatus?.migratedAt && (
                  <p className="form-hint">
                    Última migração: {new Date(migrationStatus.migratedAt).toLocaleString('pt-BR')}
                  </p>
                )}
                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  <Button variant="primary" onClick={handleOpenMigration}>
                    Revisar dados encontrados
                  </Button>
                  <Button variant="ghost" onClick={handleClearLegacyData}>
                    Remover cópia local
                  </Button>
                </div>
              </>
            ) : (
              <p style={{ color: 'var(--color-text-secondary)', margin: 0 }}>
                Não encontramos dados financeiros antigos neste navegador.
              </p>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="section" id="settings-danger">
        <Card className="settings-card" style={{ borderColor: 'var(--color-danger)' }}>
          <div className="card-header">
            <h3 className="card-title" style={{ color: 'var(--color-danger)' }}>Zona de perigo</h3>
          </div>
          <CardContent>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '250px' }}>
                <p style={{ color: 'var(--color-danger)', marginBottom: '4px', fontWeight: 600 }}>
                  Apagar todos os dados
                </p>
                <p className="form-hint" style={{ marginTop: 0 }}>
                  Apaga suas movimentações, orçamentos, metas, investimentos, categorias e contas. Sua conta permanece ativa. Esta ação não pode ser desfeita.
                </p>
              </div>
              <Button variant="danger" onClick={handleResetData} loading={isResetting}>
                Apagar tudo
              </Button>
            </div>
          </CardContent>
        </Card>
      </section>

      {hasUnsavedUiSettings && (
        <aside className="settings-pending-toast" role="status" aria-live="polite">
          <span>Você tem alterações nas preferências.</span>
          <div className="settings-pending-actions">
            <Button variant="ghost" size="sm" onClick={undoSettings}>Desfazer</Button>
            <Button variant="primary" size="sm" onClick={saveSettings}>Salvar</Button>
          </div>
        </aside>
      )}

      <section className="section" id="settings-delete-account">
        <Card className="settings-card settings-danger-card">
          <div className="card-header"><h3 className="card-title">Excluir conta</h3></div>
          <CardContent>
            <p className="form-hint" style={{ marginTop: 0 }}>Isso remove sua conta e seus dados financeiros. Se você tem um plano pago, a cobrança recorrente será encerrada. Cópias de segurança já armazenadas podem continuar disponíveis até o prazo de exclusão definido.</p>
            <div style={{ display: 'flex', alignItems: 'end', gap: '12px', flexWrap: 'wrap' }}>
              <Input label="Digite EXCLUIR CONTA para confirmar" value={deleteConfirmation} onChange={event => setDeleteConfirmation(event.target.value)} />
              <Button variant="danger" onClick={handleDeleteAccount} loading={deletingAccount} disabled={deleteConfirmation !== 'EXCLUIR CONTA'}>Excluir conta</Button>
            </div>
          </CardContent>
        </Card>
      </section>

      <Modal
        isOpen={isDataModalOpen}
        onClose={() => setIsDataModalOpen(false)}
        title="Exportar dados"
        size="lg"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <p style={{ color: 'var(--color-text-secondary)' }}>
            Esta é uma cópia legível dos seus dados. Você também pode baixar o arquivo para guardar.
          </p>
          <textarea
            value={exportData}
            readOnly
            rows={20}
            style={{
              width: '100%',
              padding: '16px',
              background: 'var(--color-bg-primary)',
              border: '1px solid var(--color-border-primary)',
              borderRadius: '8px',
              color: 'var(--color-text-primary)',
              fontFamily: 'var(--font-mono)',
              fontSize: '12px',
              lineHeight: '1.5'
            }}
          />
          <div className="card-footer">
            <Button variant="secondary" onClick={() => setIsDataModalOpen(false)}>
              Fechar
            </Button>
            <Button variant="primary" onClick={handleDownloadExport}>
              Baixar cópia dos dados
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(pendingImport)}
        onClose={() => { if (!isImporting) setPendingImport(null) }}
        title="Importar backup"
        size="md"
        closeOnOverlayClick={!isImporting}
      >
        {pendingImport && (
          <div>
            <p style={{ color: 'var(--color-text-secondary)' }}>
              Arquivo <strong>{pendingImport.fileName}</strong>
            </p>
            <EntityCounts counts={pendingImport.preview.counts} />
            <IssueList issues={pendingImport.preview.issues} />

            {!importReport ? (
              <>
                <Select
                  label="Modo de importação"
                  value={importMode}
                  onChange={(e) => setImportMode(e.target.value)}
                  options={[
                    { value: 'merge', label: 'Adicionar ao que já existe (recomendado)' },
                    { value: 'replace', label: 'Substituir todos os dados atuais' }
                  ]}
                />

                {importMode === 'replace' && (
                  <>
                    <p className="form-error" role="alert">
                      A restauração substitui todos os dados atuais do servidor. Baixe um backup antes.
                    </p>
                    <Input
                      label="Digite SUBSTITUIR para confirmar"
                      value={importConfirmation}
                      onChange={(e) => setImportConfirmation(e.target.value)}
                      placeholder="SUBSTITUIR"
                    />
                    <Button variant="secondary" onClick={handleDownloadCurrentBackup}>
                      Baixar backup atual
                    </Button>
                  </>
                )}

                {importError && <p className="form-error" role="alert">{importError}</p>}

                <div className="card-footer">
                  <Button
                    variant="secondary"
                    onClick={() => setPendingImport(null)}
                    disabled={isImporting}
                  >
                    Cancelar
                  </Button>
                  <Button
                    variant={importMode === 'replace' ? 'danger' : 'primary'}
                    onClick={handleConfirmImport}
                    loading={isImporting}
                    disabled={pendingImport.preview.hasErrors}
                  >
                    {importMode === 'replace' ? 'Restaurar backup' : 'Importar e mesclar'}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <ImportReport report={importReport.report} />
                <div className="card-footer">
                  <Button variant="primary" onClick={() => setPendingImport(null)}>
                    Concluir
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

      <Modal
        isOpen={isMigrationModalOpen}
        onClose={() => { if (!isMigrating) setIsMigrationModalOpen(false) }}
        title="Migrar dados locais"
        size="md"
        closeOnOverlayClick={!isMigrating}
      >
        {migrationPreview && (
          <div>
            <p style={{ color: 'var(--color-text-secondary)' }}>
              Registros encontrados neste navegador:
            </p>
            <EntityCounts counts={migrationPreview.counts} />
            <IssueList issues={migrationPreview.issues} />

            {migrationReport?.imported && (
              <>
                <ImportReport report={migrationReport.report} />
                <ReconciliationReport reconciliation={migrationReport.reconciliation} />
                {migrationReport.reconciliationError && (
                  <p className="form-error" role="alert">
                    Importação concluída, mas a reconciliação falhou: {migrationReport.reconciliationError}.
                    Você pode repetir a importação com segurança; os mesmos dados não serão adicionados duas vezes.
                  </p>
                )}
                <p className="form-hint">
                  A cópia local foi mantida. Remova-a apenas depois de conferir a reconciliação.
                </p>
              </>
            )}

            {migrationStatus?.migratedAt && !migrationReport && (
              <p className="form-hint">
                Última migração registrada: {new Date(migrationStatus.migratedAt).toLocaleString('pt-BR')}.
                Executar novamente não duplica dados.
              </p>
            )}

            <div className="card-footer">
              <Button
                variant="secondary"
                onClick={() => setIsMigrationModalOpen(false)}
                disabled={isMigrating}
              >
                Fechar
              </Button>
              <Button
                variant="primary"
                onClick={handleMigrate}
                loading={isMigrating}
                disabled={migrationPreview.hasErrors}
              >
                Migrar para o servidor
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

export default Settings
