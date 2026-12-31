import { useMemo, useState } from 'react'
import { Button, Modal } from '../common'
import { detectInvoiceBank, parseBankInvoiceText } from '../../services/bankInvoicePresets'
import { formatCurrency } from '../../utils/formatters'

function CreditCardStatementImportModal({ isOpen, onClose, cards = [], onImport, importing = false }) {
  const [text, setText] = useState('')
  const [cardId, setCardId] = useState(cards[0]?.id || '')
  const [year, setYear] = useState(() => String(new Date().getFullYear()))
  const detectedBank = useMemo(() => detectInvoiceBank(text), [text])
  const parsed = useMemo(() => /^\d{4}$/.test(year)
    ? parseBankInvoiceText(text, { year: Number(year) })
    : { bank: detectedBank, items: [] }, [text, year, detectedBank])

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Importar compras de uma fatura" size="lg">
      <div style={{ display: 'grid', gap: '14px' }}>
        <p className="form-hint" style={{ margin: 0 }}>
          Cole o texto copiado do PDF da fatura. As compras serão lançadas no cartão selecionado; revise a lista antes de importar.
        </p>
        <label style={{ display: 'grid', gap: '6px' }}>
          <span className="form-label">Texto da fatura</span>
          <textarea
            className="form-textarea"
            rows={9}
            value={text}
            onChange={event => setText(event.target.value)}
            placeholder={'Ex.: NUBANK\n15 DEZ MERCADO R$ 58,34\n16/12/2026 FARMÁCIA R$ 42,00'}
          />
        </label>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'end' }}>
          <label style={{ display: 'grid', gap: '6px', flex: '1 1 240px' }}>
            <span className="form-label">Cartão</span>
            <select className="form-select" value={cardId} onChange={event => setCardId(event.target.value)}>
              {cards.map(card => <option key={card.id} value={card.id}>{card.name}</option>)}
            </select>
          </label>
          <label style={{ display: 'grid', gap: '6px', width: '130px' }}>
            <span className="form-label">Ano das datas</span>
            <input className="form-input" type="number" min="2000" max="2100" value={year} onChange={event => setYear(event.target.value)} />
          </label>
          <span className="form-hint" style={{ marginBottom: '10px' }}>Banco detectado: <strong>{detectedBank.name}</strong></span>
        </div>
        <div style={{ maxHeight: '260px', overflowY: 'auto', border: '1px solid var(--color-border-primary)', borderRadius: '10px' }}>
          {parsed.items.length ? parsed.items.map((item, index) => (
            <div key={`${item.date}-${item.description}-${index}`} style={{ display: 'grid', gridTemplateColumns: '92px minmax(0, 1fr) auto', gap: '10px', alignItems: 'center', padding: '10px 12px', borderBottom: index === parsed.items.length - 1 ? 0 : '1px solid var(--color-border-primary)' }}>
              <span className="form-hint" style={{ margin: 0 }}>{item.date}</span>
              <span style={{ overflowWrap: 'anywhere' }}>{item.description}</span>
              <strong>{formatCurrency(item.amount)}</strong>
            </div>
          )) : <p className="form-hint" style={{ padding: '12px', margin: 0 }}>Nenhuma compra reconhecida. Confira o texto e o formato das linhas.</p>}
        </div>
        <div className="card-footer">
          <Button variant="secondary" onClick={onClose} disabled={importing}>Cancelar</Button>
          <Button
            variant="primary"
            loading={importing}
            disabled={!cardId || parsed.items.length === 0}
            onClick={() => onImport({ cardId, bank: detectedBank.name, items: parsed.items })}
          >
            Importar {parsed.items.length} compras
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export default CreditCardStatementImportModal
