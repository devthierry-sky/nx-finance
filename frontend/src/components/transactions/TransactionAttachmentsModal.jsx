import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, Paperclip, Trash2, Upload } from 'lucide-react'
import { Button, Modal, useFeedback } from '../common'
import { apiClient } from '../../services/api/apiClient'
import { formatDate } from '../../utils/formatters'

export default function TransactionAttachmentsModal({ transaction, onClose }) {
  const { notify, confirm } = useFeedback()
  const [items, setItems] = useState(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef(null)

  const reload = useCallback(async () => {
    try {
      const result = await apiClient.get(`/transactions/${transaction.id}/attachments`)
      setItems(result.items || [])
    } catch (error) { setItems([]); notify(error.message, { tone: 'error' }) }
  }, [notify, transaction.id])

  // eslint-disable-next-line react/set-state-in-effect -- fetch external data on modal open
  useEffect(() => { void reload() }, [reload])

  const upload = async event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 8 * 1024 * 1024) return notify('O arquivo deve ter até 8 MB.', { tone: 'error' })
    setBusy(true)
    try {
      await apiClient.upload(`/transactions/${transaction.id}/attachments`, file, file.name)
      notify('Anexo salvo.', { tone: 'success' })
      await reload()
    } catch (error) { notify(error.message, { tone: 'error' }) }
    finally { setBusy(false) }
  }

  const download = async item => {
    try {
      const blob = await apiClient.getBlob(`/transactions/attachments/${item.id}`)
      const href = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = href
      link.download = item.originalName
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(href), 1000)
    } catch (error) { notify(error.message, { tone: 'error' }) }
  }

  const remove = async item => {
    const accepted = await confirm({ title: 'Excluir anexo?', message: `O arquivo “${item.originalName}” será removido.` })
    if (!accepted) return
    setBusy(true)
    try { await apiClient.delete(`/transactions/attachments/${item.id}`); await reload() }
    catch (error) { notify(error.message, { tone: 'error' }) }
    finally { setBusy(false) }
  }

  return <Modal isOpen onClose={onClose} title={`Anexos · ${transaction.description}`} size="md">
    <p className="form-hint">Imagens JPEG, PNG, WebP e PDF de até 8 MB. Os arquivos ficam privados na sua instalação.</p>
    <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" hidden onChange={upload} />
    <Button className="transaction-attachments-upload" variant="primary" onClick={() => fileRef.current?.click()} disabled={busy}>
      <Upload size={16} aria-hidden="true" /> Adicionar comprovante
    </Button>
    <div className="transaction-attachments-list" aria-live="polite">
      {items === null ? <p className="form-hint">Carregando anexos...</p> : items.length === 0 ? <p className="form-hint">Nenhum anexo nesta movimentação.</p> : items.map(item => <div className="transaction-attachment-row" key={item.id}>
        <span><Paperclip size={15} aria-hidden="true" /><span><strong>{item.originalName}</strong><small>{Math.ceil(item.byteSize / 1024)} KB · {formatDate(item.createdAt)}</small></span></span>
        <Button variant="ghost" size="sm" onClick={() => download(item)} aria-label={`Baixar ${item.originalName}`}><Download size={15} /></Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => remove(item)} aria-label={`Excluir ${item.originalName}`}><Trash2 size={15} /></Button>
      </div>) }
    </div>
  </Modal>
}
