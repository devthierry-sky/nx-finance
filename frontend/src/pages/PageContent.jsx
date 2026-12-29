import { lazy, Suspense } from 'react'
import Dashboard from './Dashboard'
import { LoadingState } from '../components/common/AsyncState'

// Páginas internas carregadas sob demanda para reduzir o chunk inicial.
// O Dashboard fica eager porque é a primeira tela após o login.
const Transactions = lazy(() => import('./Transactions'))
const Budgets = lazy(() => import('./budgets/Budgets'))
const Goals = lazy(() => import('./goals/Goals'))
const Investments = lazy(() => import('./investments/Investments'))
const Categories = lazy(() => import('./categories/Categories'))
const Settings = lazy(() => import('./settings/Settings'))
const RecurringBills = lazy(() => import('./recurring-bills/RecurringBillsPage'))
const FutureBillsPage = lazy(() => import('./FutureBillsPage'))
const CreditCardInvoicesPage = lazy(() => import('./CreditCardInvoicesPage'))

function PageContent({ activePage, onNavigate }) {
  let page
  switch (activePage) {
    case 'transactions':
      page = <Transactions onNavigate={onNavigate} />
      break
    case 'budgets':
      page = <Budgets onNavigate={onNavigate} />
      break
    case 'goals':
      page = <Goals />
      break
    case 'investments':
      page = <Investments onNavigate={onNavigate} />
      break
    case 'categories':
      page = <Categories />
      break
    case 'recurring-bills':
      page = <RecurringBills />
      break
    case 'future-bills':
      page = <FutureBillsPage onNavigate={onNavigate} />
      break
    case 'credit-card-invoices':
      page = <CreditCardInvoicesPage onNavigate={onNavigate} />
      break
    case 'settings':
      page = <Settings />
      break
    case 'dashboard':
    default:
      page = <Dashboard onNavigate={onNavigate} />
  }

  return (
    <Suspense fallback={<LoadingState label="Carregando página…" centered />}>
      {page}
    </Suspense>
  )
}

export default PageContent
