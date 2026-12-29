// Passos do tutorial interativo. `target` é um seletor CSS dos elementos com
// data-tour (ou nomes de campo estáveis); `action: 'click'` exige que a pessoa
// clique no elemento destacado para avançar — é assim que ele ensina na prática
// sem salvar nenhum dado de teste no app. Textos curtos de propósito: uma
// ideia por etapa.
//
// Pular uma etapa de ação (`Pular etapa`) precisa deixar a tela como a etapa
// seguinte espera: `skipTo` salta por cima das etapas de dentro do modal que
// nunca foi aberto; `skipClick` clica de verdade no Cancelar para fechar o
// modal que a etapa anterior abriu. Sem isso, o modal fica aberto por baixo
// do popover do tour.
export const TOUR_STEPS = [
  {
    id: 'welcome',
    placement: 'center',
    title: 'Bem-vindo ao NX Finance',
    text: 'Um tour rápido, na prática. Você pode pular qualquer etapa.',
    primaryLabel: 'Começar o tour'
  },
  {
    id: 'menu',
    page: 'dashboard',
    target: '[data-tour="sidebar-menu"]',
    placement: 'right',
    title: 'O mapa do app',
    text: 'Dashboard, Movimentações, Categorias e Faturas. Tudo começa aqui.'
  },
  {
    id: 'new-transaction',
    page: 'transactions',
    target: '[data-tour="new-transaction"]',
    placement: 'bottom',
    action: 'click',
    skipTo: 'transaction-filter',
    title: 'Lance uma movimentação',
    text: 'Clique em “Nova movimentação”.'
  },
  {
    id: 'transaction-form',
    target: 'input[name="description"]',
    placement: 'bottom',
    title: 'O formulário',
    text: 'Descrição, data, valor e categoria.'
  },
  {
    id: 'transaction-card',
    target: '[data-tour="transaction-card"]',
    placement: 'top',
    title: 'Foi no cartão?',
    text: 'Comprou no crédito? Escolha o cartão: a compra entra na fatura dele. No Pix ou dinheiro, deixe em “Não”.'
  },
  {
    id: 'transaction-cancel',
    target: '[data-tour="transaction-cancel"]',
    placement: 'top',
    action: 'click',
    skipClick: '[data-tour="transaction-cancel"]',
    title: 'Feche sem salvar',
    text: 'Clique em Cancelar. Lançamento real é preencher e salvar.'
  },
  {
    id: 'transaction-filter',
    page: 'transactions',
    target: '[data-tour="transaction-card-filter"]',
    placement: 'bottom',
    title: 'Vincule depois, se precisar',
    text: 'Filtre pelo cartão ou use o seletor ao lado de cada despesa.'
  },
  {
    id: 'new-category',
    page: 'categories',
    target: '[data-tour="new-category"]',
    placement: 'bottom',
    action: 'click',
    skipTo: 'invoices',
    title: 'Crie uma categoria',
    text: 'Toda movimentação precisa de uma. Clique em “Nova categoria”.'
  },
  {
    id: 'category-form',
    target: '[name="category-name"]',
    placement: 'bottom',
    title: 'Nome curto e claro',
    text: '“Mercado”, “Transporte”, “Salário”… nome, tipo e ícone.'
  },
  {
    id: 'category-cancel',
    target: '[data-tour="category-cancel"]',
    placement: 'top',
    action: 'click',
    skipClick: '[data-tour="category-cancel"]',
    title: 'Feche por enquanto',
    text: 'Clique em Cancelar.'
  },
  {
    id: 'invoices',
    page: 'credit-card-invoices',
    target: '[data-tour="invoice-new-purchase"]',
    placement: 'bottom',
    title: 'Suas faturas',
    text: 'Compras no cartão se agrupam aqui pelo fechamento. Ao quitar, marque como paga.'
  },
  {
    id: 'finish',
    placement: 'center',
    title: 'Pronto!',
    text: 'Categoria → movimentação → fatura. Reabra o tour pelo botão na barra lateral quando quiser.'
  }
]
