import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getFutureMonthsForecast } from '../src/services/futureBills.js'

test('getFutureMonthsForecast agrupa despesas agendadas e contas recorrentes pendentes por mês', () => {
  const categories = [
    { id: 'c1', name: 'Cartão', color: '#3b82f6' },
    { id: 'c2', name: 'Moradia', color: '#f85149' }
  ]
  const transactions = [
    { id: 't1', type: 'expense', description: 'Auto escola (1/3)', amount: 85, date: '2026-12-03', categoryId: 'c1' },
    { id: 't2', type: 'expense', description: 'Auto escola (2/3)', amount: 85, date: '2027-01-03', categoryId: 'c1' },
    { id: 't3', type: 'income', description: 'Salário', amount: 3000, date: '2027-01-05', categoryId: 'c1' }
  ]
  const recurringBills = [
    {
      id: 'b1',
      description: 'Internet',
      amount: 100,
      amountMode: 'fixed',
      categoryId: 'c2',
      dueDay: 10,
      frequency: 'monthly',
      startDate: '2026-12-10',
      paidOccurrences: []
    }
  ]

  const forecast = getFutureMonthsForecast(transactions, recurringBills, categories, '2026-12', 3)

  assert.deepEqual(forecast.map(m => m.month), ['2026-12', '2027-01', '2027-02'])
  assert.equal(forecast[0].total, 185)
  assert.equal(forecast[0].items.length, 2)
  assert.equal(forecast[0].items[0].date, '2026-12-10')
  assert.equal(forecast[0].items[1].date, '2026-12-03')
  assert.equal(forecast[1].total, 185)
  assert.equal(forecast[2].total, 100)
  assert.equal(forecast[2].items[0].categoryName, 'Moradia')
})

test('fatura compras do cartão no mês de vencimento usando fechamento e vencimento', () => {
  const transactions = [
    { id: 'card-1', type: 'expense', description: 'Compra antes do fechamento', amount: 90, date: '2027-01-26', creditCardId: 'cc-1' },
    { id: 'card-2', type: 'expense', description: 'Compra antes do fechamento', amount: 40, date: '2027-02-20', creditCardId: 'cc-1' }
  ]
  const cards = [{ id: 'cc-1', name: 'Visa', closingDay: 27, dueDay: 5 }]
  const forecast = getFutureMonthsForecast(transactions, [], [], '2027-01', 3, cards)

  assert.equal(forecast[0].scheduledTotal, 0)
  assert.equal(forecast[1].scheduledTotal, 90)
  assert.equal(forecast[1].items[0].date, '2027-02-05')
  assert.equal(forecast[2].scheduledTotal, 40)
  assert.equal(forecast[2].items[0].date, '2027-03-05')
})

test('conta recorrente no cartão entra na fatura mês/mês na projeção', () => {
  const cards = [{ id: 'cc-1', name: 'Neon', closingDay: 1, dueDay: 5 }]
  const recurringBills = [{
    id: 'b-card',
    description: 'Canva',
    amount: 40,
    amountMode: 'fixed',
    categoryId: null,
    creditCardId: 'cc-1',
    dueDay: 18,
    frequency: 'monthly',
    startDate: '2026-12-18',
    paidOccurrences: []
  }]
  const forecast = getFutureMonthsForecast([], recurringBills, [], '2026-12', 3, cards)

  // Vencimento em 18/12 cai na fatura que fecha em 01/01 e vence em 05/01:
  // dezembro não recebe nada; janeiro recebe a fatura nov...dez/jan (dez/jan).
  assert.equal(forecast[0].total, 0)
  const invoiceItem = forecast[1].items.find(item => item.source === 'credit-card')
  assert.ok(invoiceItem)
  assert.equal(invoiceItem.amount, 40)
  assert.equal(invoiceItem.date, '2027-01-05')
  assert.equal(invoiceItem.periodLabel, 'dez/jan')
  assert.equal(invoiceItem.description, 'Canva')
  assert.equal(invoiceItem.categoryName, 'Cartão Neon')
  assert.equal(invoiceItem.purchaseLabel, 'dez')
  assert.equal(forecast[1].items.some(item => item.source === 'recurring'), false)
})

test('compra no cartão aparece na fatura futura com a descrição lançada, o cartão embaixo e o mês da compra ao lado', () => {
  const cards = [{ id: 'cc-1', name: 'Neon', closingDay: 1, dueDay: 5 }]
  const transactions = [
    { id: 'p1', type: 'expense', description: 'Celular (1/3)', amount: 300, date: '2027-01-10', creditCardId: 'cc-1' },
    { id: 'p2', type: 'expense', description: 'Celular (2/3)', amount: 300, date: '2027-02-10', creditCardId: 'cc-1' },
    { id: 'p3', type: 'expense', description: 'Celular (3/3)', amount: 300, date: '2027-03-10', creditCardId: 'cc-1' },
    { id: 'p4', type: 'expense', description: 'Mercado', amount: 50, date: '2027-03-15', creditCardId: 'cc-1' }
  ]
  const forecast = getFutureMonthsForecast(transactions, [], [], '2027-01', 4, cards)

  // Parcela aparece no mês da própria parcela (pula o mês da compra e
  // termina no mês final); compra avulsa continua no vencimento da fatura.
  const jan = forecast[0].items.find(item => item.source === 'credit-card')
  assert.equal(jan.description, 'Celular (1/3)')
  assert.equal(jan.date, '2027-01-10')
  assert.equal(jan.purchaseLabel, 'jan → mar')
  assert.equal(jan.categoryName, 'Cartão Neon')
  assert.equal(jan.periodLabel, 'jan/fev')

  const feb = forecast[1].items.find(item => item.source === 'credit-card')
  assert.equal(feb.description, 'Celular (2/3)')
  assert.equal(feb.date, '2027-02-10')
  assert.equal(feb.purchaseLabel, 'jan → mar')

  const mar = forecast[2].items.filter(item => item.source === 'credit-card')
  assert.equal(mar.length, 1)
  assert.equal(mar[0].description, 'Celular (3/3)')
  assert.equal(mar[0].purchaseLabel, 'jan → mar')

  const apr = forecast[3].items.filter(item => item.source === 'credit-card')
  assert.equal(apr.length, 1)
  assert.equal(apr[0].description, 'Mercado')
  assert.equal(apr[0].date, '2027-04-05')
  assert.equal(apr[0].purchaseLabel, 'mar')
  assert.equal(forecast[3].scheduledTotal, 50)
})

test('fatura de cartão paga sai das contas futuras do mês de vencimento', () => {
  const cards = [{ id: 'cc-1', name: 'Inter', closingDay: 1, dueDay: 7 }]
  const transactions = [
    { id: 'p1', type: 'expense', description: 'Compras no Inter', amount: 783.47, date: '2026-12-15', creditCardId: 'cc-1' },
    { id: 'p2', type: 'expense', description: 'Saúde', amount: 58.34, date: '2026-12-20', creditCardId: 'cc-1' }
  ]
  // Compras de dezembro caem na fatura que fecha 01/01 e vence 07/01.
  const semPagar = getFutureMonthsForecast(transactions, [], [], '2026-12', 2, cards)
  assert.equal(semPagar[1].total, 841.81)

  const pago = getFutureMonthsForecast(transactions, [], [], '2026-12', 2, cards, new Set(['cc-1:2027-01-01']))
  assert.equal(pago[1].total, 0)
  assert.equal(pago[1].items.filter(item => item.source === 'credit-card').length, 0)
})

test('pagamento parcial é abatido da previsão e não aparece em duplicidade no mês pago', () => {
  const cards = [{ id: 'cc-1', name: 'Inter', closingDay: 1, dueDay: 7 }]
  const transactions = [
    { id: 'p1', type: 'expense', description: 'Compras no Inter', amount: 783.47, date: '2026-12-15', creditCardId: 'cc-1' },
    { id: 'p2', type: 'expense', description: 'Remédio', amount: 58.34, date: '2026-12-20', creditCardId: 'cc-1' },
    { id: 'pay1', type: 'expense', description: 'Pagamento parcial fatura Inter (2027-01-01)', amount: 31.31, date: '2026-12-30', creditCardId: null }
  ]
  const forecast = getFutureMonthsForecast(transactions, [], [], '2026-12', 2, cards)

  assert.equal(forecast[0].total, 0)
  assert.equal(forecast[1].total, 810.5)
  assert.equal(forecast[1].items.find(item => item.id === 'partial-payment-cc-1|2027-01-01').amount, -31.31)
})

test('selo da parcela usa a numeração (jun → mai) mesmo sem a série inteira na janela', () => {
  const cards = [{ id: 'cc-1', name: 'Picpay Ingrid', closingDay: 7, dueDay: 10 }]
  const transactions = [
    { id: 'p11', type: 'expense', description: 'Fogão / Ingrid (11/12)', amount: 98.22, date: '2027-04-09', creditCardId: 'cc-1' }
  ]
  const forecast = getFutureMonthsForecast(transactions, [], [], '2027-04', 2, cards)
  const item = forecast[0].items.find(i => i.source === 'credit-card')
  assert.ok(item)
  assert.equal(item.date, '2027-04-09')
  assert.equal(item.purchaseLabel, 'jun → mai')
  assert.equal(item.transactionId, 'p11')
})

test('parcelas duplicadas idênticas contam uma única vez na previsão', () => {
  const cards = [{ id: 'cc-1', name: 'Picpay Ingrid', closingDay: 7, dueDay: 10 }]
  const tx = { type: 'expense', description: 'Fogão / Ingrid (11/12)', amount: 98.22, date: '2027-04-09', creditCardId: 'cc-1' }
  const transactions = [{ ...tx, id: 'a' }, { ...tx, id: 'b' }]
  const forecast = getFutureMonthsForecast(transactions, [], [], '2027-04', 2, cards)
  assert.equal(forecast[0].total, 98.22)
  assert.equal(forecast[0].items.filter(i => i.source === 'credit-card').length, 1)
})

test('ocorrência de recorrente no cartão já coberta por movimentação não conta em dobro', () => {
  const cards = [{ id: 'cc-1', name: 'Neon', closingDay: 1, dueDay: 5 }]
  const recurringBills = [{
    id: 'b-card', description: 'Canva', amount: 40, amountMode: 'fixed', categoryId: null,
    creditCardId: 'cc-1', dueDay: 18, frequency: 'monthly', startDate: '2026-12-18', paidOccurrences: []
  }]
  const transactions = [
    { id: 'tx-canva', type: 'expense', description: 'Canva', amount: 40, date: '2026-12-18', creditCardId: 'cc-1' }
  ]
  const forecast = getFutureMonthsForecast(transactions, recurringBills, [], '2026-12', 2, cards)
  assert.equal(forecast[1].total, 40)
  assert.equal(forecast[1].items.filter(i => i.source === 'credit-card').length, 1)
  assert.equal(forecast[1].items[0].transactionId, 'tx-canva')
})

test('keeps scheduled income visible when there are no forecast expenses', () => {
  const forecast = getFutureMonthsForecast([
    { id: 'income-1', type: 'income', description: 'Salary', amount: 3200, date: '2027-01-05' }
  ], [], [], '2027-01', 1)

  assert.equal(forecast[0].total, 0)
  assert.equal(forecast[0].incomeTotal, 3200)
  assert.equal(forecast[0].projectedBalance, 3200)
  assert.equal(forecast[0].items.length, 1)
  assert.equal(forecast[0].items[0].source, 'income')
})
