import { useEffect, useState } from 'react'
import { NxBrandLogo } from '../../components/common/NxBrandLogo'
import { Button } from '../../components/common/Button'
import { useSession } from '../../context/sessionState.js'
import { apiClient } from '../../services/api/apiClient.js'
import { GlowCard } from '../../components/ui/spotlight-card'
import VaneFooterSection from '../../components/originkit/footer-05'
import {
  ArrowUp,
  ArrowUpRight,
  Calculator,
  CalendarClock,
  ChevronDown,
  Lock,
  Mail,
  Search,
  Shield,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import './landing.css'
import '../../App.css'

export function LandingPage() {
  const { authenticated } = useSession()
  const [openFaq, setOpenFaq] = useState(0)
  const [headerVisible, setHeaderVisible] = useState(true)
  const [showBackToTop, setShowBackToTop] = useState(false)
  const [demoView, setDemoView] = useState('summary')
  const [checkoutPlan, setCheckoutPlan] = useState('')
  const [checkoutMessage, setCheckoutMessage] = useState(() => (
    new URLSearchParams(window.location.search).get('checkout') === 'unavailable'
      ? 'Não foi possível abrir o checkout. Tente novamente em instantes.'
      : ''
  ))

  const choosePlan = async (plan) => {
    setCheckoutMessage('')
    if (!authenticated) {
      const returnTo = `/app?checkoutPlan=${encodeURIComponent(plan)}`
      window.location.assign(`/entrar?mode=register&returnTo=${encodeURIComponent(returnTo)}`)
      return
    }

    setCheckoutPlan(plan)
    try {
      const { checkoutUrl } = await apiClient.post('/billing/subscription', { plan, provider: 'stripe' })
      if (!checkoutUrl) throw new Error('O Stripe não retornou o endereço do checkout.')
      window.location.assign(checkoutUrl)
    } catch (error) {
      setCheckoutMessage(error?.message || 'Não foi possível abrir o checkout. Tente novamente.')
    } finally {
      setCheckoutPlan('')
    }
  }

  useEffect(() => {
    let previousY = window.scrollY
    const handleScroll = () => {
      const currentY = window.scrollY
      setShowBackToTop(currentY > 400)

      if (currentY <= 80) setHeaderVisible(true)
      else if (Math.abs(currentY - previousY) >= 6) setHeaderVisible(currentY < previousY)

      previousY = currentY
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion || !('IntersectionObserver' in window)) return undefined

    const targets = document.querySelectorAll(
      '.landing > section:not(.landing-features):not(.landing-trust), .landing-pricing .pricing-card, .feature-row, .trust-intro, .trust-row, .faq-row'
    )
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        entry.target.classList.add('scroll-revealed')
        observer.unobserve(entry.target)
      })
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' })

    targets.forEach((target) => {
      target.classList.add('scroll-reveal')
      observer.observe(target)
    })

    return () => observer.disconnect()
  }, [])

  const features = [
    {
      icon: Calculator,
      title: 'Seus valores sempre claros',
      text: 'Consulte saldos, despesas e metas com valores organizados em reais para entender melhor sua situação financeira.',
      detail: 'Valores em reais',
    },
    {
      icon: CalendarClock,
      title: 'Orçamentos e contas recorrentes',
      text: 'Defina tetos mensais por categoria e acompanhe vencimentos futuros antes que virem atraso.',
      detail: 'Alertas de vencimento',
    },
    {
      icon: TrendingUp,
      title: 'Metas e carteira de investimentos',
      text: 'Acompanhe reserva de emergência, objetivos de médio prazo e evolução da carteira em um só lugar.',
      detail: 'Cotações e índices de comparação',
    },
    {
      icon: Search,
      title: 'Busca instantânea',
      text: 'Encontre rapidamente lançamentos, categorias e metas para consultar os detalhes que procura.',
      detail: 'Lançamentos, categorias e metas',
    },
  ]

  const trustItems = [
    {
      icon: Lock,
      title: 'Acesso à conta',
      text: 'Entre com e-mail e senha. O acesso pelo Google aparece quando o provedor estiver configurado.',
    },
    {
      icon: Wallet,
      title: 'Dados por conta',
      text: 'Receitas, despesas, orçamentos, contas recorrentes e metas ficam no seu perfil.',
    },
    {
      icon: Shield,
      title: 'Exportação e privacidade',
      text: 'Baixe uma cópia dos seus dados nas configurações e consulte a política de privacidade.',
    },
  ]

  const tiers = [
    {
      key: 'basico',
      name: 'Básico',
      badge: 'Mensal',
      price: 'R$ 69,90',
      period: '/ mês',
      description: 'Para organizar sua rotina financeira pessoal com controle mensal essencial.',
      limits: [
        { text: 'Até 150 lançamentos por mês', included: true },
        { text: 'Até 15 categorias personalizadas', included: true },
        { text: 'Até 5 metas financeiras ativas', included: true },
        { text: 'Orçamentos mensais e backup em JSON', included: true },
        { text: 'Sem carteira de investimentos e cotações', included: false },
      ],
      cta: 'Criar conta',
    },
    {
      key: 'profissional',
      name: 'Profissional',
      badge: 'Mais completo',
      price: 'R$ 99,90',
      period: '/ mês',
      description: 'Controle completo sem limites mensais, com investimentos e automações.',
      limits: [
        { text: 'Todos os recursos do plano Básico', included: true },
        { text: 'Lançamentos, categorias e metas ilimitados', included: true },
        { text: 'Carteira de investimentos, cotações e comparação de resultados', included: true },
      ],
      cta: 'Criar conta',
      highlighted: true,
    },
    {
      key: 'vitalicio',
      name: 'Vitalício',
      badge: 'Pagamento único',
      price: 'R$ 299,90',
      period: '',
      description: 'Acesso definitivo a todos os recursos sem mensalidade nem cobrança recorrente.',
      limits: [
        { text: 'Todos os recursos do plano Profissional', included: true },
        { text: 'Lançamentos, categorias e metas ilimitados', included: true },
        { text: 'Acesso sem mensalidade (pagamento único)', included: true },
      ],
      cta: 'Criar conta',
    },
  ]

  const faqs = [
    {
      q: 'O que posso organizar no NX FINANCE?',
      a: 'Você pode registrar receitas e despesas, acompanhar orçamentos e contas recorrentes e organizar metas e investimentos no mesmo lugar.',
    },
    {
      q: 'Preciso instalar algum programa?',
      a: 'Não. Você acessa o NX FINANCE diretamente pelo navegador, no computador ou no celular.',
    },
    {
      q: 'Posso definir um limite de gastos por categoria?',
      a: 'Sim. Crie orçamentos mensais por categoria e acompanhe seus gastos para saber quanto ainda resta no período.',
    },
    {
      q: 'Consigo acompanhar contas recorrentes e parcelamentos?',
      a: 'Sim. Cadastre contas recorrentes ou compras parceladas com data final para visualizar os próximos vencimentos e gastos futuros.',
    },
    {
      q: 'Posso acompanhar minhas metas e investimentos?',
      a: 'Sim. Acompanhe o progresso das suas metas e, nos planos Profissional e Vitalício, consulte sua carteira de investimentos no mesmo aplicativo.',
    },
    {
      q: 'Posso exportar meu histórico financeiro?',
      a: 'Sim. Você pode exportar relatórios em Excel (.xlsx) e baixar um backup completo da sua conta em JSON nas configurações.',
    },
  ]

  const sampleTransactions = [
    { title: 'Salário mensal', category: 'Receita', date: '05 dez', amount: '+R$ 8.400,00', positive: true },
    { title: 'Aluguel e condomínio', category: 'Moradia', date: '08 dez', amount: '-R$ 2.350,00', positive: false },
    { title: 'Tesouro Selic 2029', category: 'Investimento', date: '10 dez', amount: '-R$ 1.200,00', neutral: true },
    { title: 'Supermercado Zona Sul', category: 'Alimentação', date: '14 dez', amount: '-R$ 486,90', positive: false },
  ]

  return (
    <div className="landing">
      {/* Header */}
      <header className={`landing-header ${headerVisible ? '' : 'is-hidden'}`}>
        <div className="landing-container">
          <div className="landing-header-inner">
            <NxBrandLogo size={30} className="header-logo" />
            <nav className="landing-nav" aria-label="Navegação principal">
              <a href="#recursos" className="nav-link">Recursos</a>
              <a href="#como-funciona" className="nav-link">Como funciona</a>
              <a href="#seguranca" className="nav-link">Segurança</a>
              <a href="#planos" className="nav-link">Planos</a>
              <a href="#perguntas" className="nav-link">Dúvidas</a>
            </nav>
            <div className="landing-actions">
              <a href="/entrar" className="nav-link nav-link-ghost">Entrar</a>
              <Button variant="primary" onClick={() => (window.location.href = '/entrar?mode=register')} className="nav-btn-primary">
                Começar agora
              </Button>
            </div>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="landing-hero">
        <div className="landing-container">
          <div className="hero-grid">
            <div className="hero-content">
              <h1 className="hero-title">
                Suas finanças <span className="text-highlight">em reais</span>, sem arredondamentos nem planilhas quebradas.
              </h1>
              <p className="hero-subtitle">
                Organize lançamentos, orçamentos mensais, contas recorrentes, metas e investimentos em um único painel escuro e rápido no navegador.
              </p>
              <div className="hero-ctas">
                <Button variant="primary" onClick={() => (window.location.href = '/entrar?mode=register')} className="hero-btn-primary">
                  Criar conta
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => document.getElementById('recursos')?.scrollIntoView({
                    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
                  })}
                  className="hero-btn-secondary"
                >
                  Ver como funciona
                </Button>
              </div>
            </div>

            <div className="hero-preview" role="region" aria-label="Demonstração interativa do painel NX FINANCE">
              <div className="app-frame">
                <div className="app-frame-topbar">
                  <div className="app-frame-title">
                    <span className="app-frame-dot" aria-hidden="true" />
                    <span>Demonstração do painel</span>
                  </div>
                  <span className="demo-data-note">Dados ilustrativos</span>
                </div>

                <div className="demo-tabs" role="group" aria-label="Escolher tela da demonstração">
                  {[
                    { id: 'summary', label: 'Resumo' },
                    { id: 'transactions', label: 'Lançamentos' },
                    { id: 'budgets', label: 'Orçamentos' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={demoView === tab.id}
                      onClick={() => setDemoView(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="demo-panel" aria-live="polite" aria-atomic="true">
                  {demoView === 'summary' && (
                    <>
                      <div className="app-frame-summary">
                        <div className="app-frame-balance">
                          <span className="app-frame-label">Saldo disponível</span>
                          <strong className="app-frame-balance-value">R$ 14.820,45</strong>
                        </div>
                        <div className="app-frame-metrics">
                          <div>
                            <span className="app-frame-label">Receitas</span>
                            <span className="app-frame-metric-pos">+R$ 8.400,00</span>
                          </div>
                          <div>
                            <span className="app-frame-label">Despesas</span>
                            <span className="app-frame-metric-neg">-R$ 2.836,90</span>
                          </div>
                        </div>
                      </div>
                      <div className="app-frame-budget">
                        <div className="app-frame-budget-head">
                          <span>Orçamento · Alimentação</span>
                          <span className="app-frame-tabular">R$ 952,00 / R$ 1.400,00</span>
                        </div>
                        <div className="app-frame-progress" role="meter" aria-label="Orçamento de alimentação utilizado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={68}>
                          <div className="app-frame-progress-fill" style={{ width: '68%' }} />
                        </div>
                      </div>
                    </>
                  )}

                  {demoView === 'transactions' && (
                    <div className="app-frame-ledger" role="list" aria-label="Exemplos de lançamentos">
                      {sampleTransactions.map((tx) => (
                        <div key={tx.title} className="app-frame-row" role="listitem">
                          <div className="app-frame-row-main">
                            <span className="app-frame-row-title">{tx.title}</span>
                            <span className="app-frame-row-meta">{tx.category} · {tx.date}</span>
                          </div>
                          <span className={`app-frame-row-amount ${tx.positive ? 'is-pos' : tx.neutral ? 'is-neutral' : 'is-neg'}`}>
                            {tx.amount}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {demoView === 'budgets' && (
                    <div className="demo-budget-list">
                      {[
                        { name: 'Alimentação', value: 'R$ 952,00 / R$ 1.400,00', width: '68%' },
                        { name: 'Transporte', value: 'R$ 320,00 / R$ 500,00', width: '64%' },
                        { name: 'Lazer', value: 'R$ 180,00 / R$ 350,00', width: '51%' },
                      ].map((budget) => (
                        <div key={budget.name} className="app-frame-budget">
                          <div className="app-frame-budget-head">
                            <span>{budget.name}</span>
                            <span className="app-frame-tabular">{budget.value}</span>
                          </div>
                          <div className="app-frame-progress" role="meter" aria-label={`Orçamento de ${budget.name} utilizado`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number.parseInt(budget.width, 10)}>
                            <div className="app-frame-progress-fill" style={{ width: budget.width }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Recursos */}
      <section id="recursos" className="landing-section landing-features">
        <div className="landing-container">
          <div className="editorial-split">
            <div className="editorial-lead">
              <span className="section-kicker">Recursos principais</span>
              <h2 className="section-title features-heading">Feito para a <span className="text-highlight">rotina financeira</span> no Brasil</h2>
              <p className="section-subtitle">
                Cada tela foi desenhada para responder rápido quanto você tem, o que vence nos próximos dias e quanto já reservou para suas metas.
              </p>

              <div className="ledger-callout">
                <div className="ledger-callout-head">
                  <span className="ledger-callout-label">
                    <span className="ledger-callout-dot" aria-hidden="true" />
                    Próximo vencimento
                  </span>
                  <span className="ledger-callout-badge">em 3 dias</span>
                </div>
                <div className="ledger-callout-row">
                  <div className="ledger-callout-title-group">
                    <span className="ledger-callout-icon" aria-hidden="true">
                      <CalendarClock size={16} strokeWidth={2} />
                    </span>
                    <div>
                      <strong>Internet Fibra</strong>
                      <span className="ledger-callout-meta">Conta recorrente · Mensal</span>
                    </div>
                  </div>
                  <span className="ledger-callout-amount app-frame-tabular">R$ 119,90</span>
                </div>
                <div className="ledger-callout-meter" aria-hidden="true">
                  <span className="ledger-callout-meter-fill" style={{ width: '78%' }} />
                </div>
              </div>
            </div>

            <div className="feature-grid">
              {features.map((f, i) => {
                const Icon = f.icon
                return (
                  <article key={i} className="feature-row">
                    <div className="feature-row-top">
                      <div className="feature-icon" aria-hidden="true">
                        <Icon size={18} strokeWidth={2} />
                      </div>
                      <span className="feature-index" aria-hidden="true">0{i + 1}</span>
                    </div>
                    <h3 className="feature-title">{f.title}</h3>
                    <p className="feature-text">{f.text}</p>
                    <div className="feature-row-foot">
                      <span className="feature-detail">{f.detail}</span>
                    </div>
                  </article>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Confiança / Segurança */}
      <section id="seguranca" className="landing-trust">
        <div className="landing-container">
          <div className="trust-layout">
            <div className="trust-intro">
              <span className="trust-kicker">Segurança e privacidade</span>
              <h2 className="section-title trust-heading">Segurança <span className="text-highlight">sem letras miúdas</span></h2>
              <p className="section-subtitle trust-subheading">
                Seus dados financeiros ficam na sua conta. Consulte e exporte seu histórico quando precisar.
              </p>
              <div className="trust-badges">
                <span className="trust-badge">Conta pessoal</span>
                <span className="trust-badge">Privacidade</span>
                <span className="trust-badge">Exportação de dados</span>
              </div>
            </div>
            <div className="trust-list">
              {trustItems.map((item, i) => (
                <div key={i} className="trust-row">
                  <div className="trust-icon" aria-hidden="true">
                    <item.icon size={18} strokeWidth={2} />
                  </div>
                  <div className="trust-row-body">
                    <h3 className="trust-title">{item.title}</h3>
                    <p className="trust-text">{item.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Planos */}
      <section id="planos" className="landing-section landing-pricing">
        <div className="landing-container">
          <div className="section-head">
            <h2 className="section-title">Planos e <span className="text-highlight">preços</span></h2>
            <p className="section-subtitle">Escolha o plano que cabe na sua rotina e cresça com o NX FINANCE.</p>
          </div>

          <div className="pricing-grid">
            {tiers.map((tier, i) => (
              <GlowCard
                key={i}
                customSize
                glowColor={tier.highlighted ? 'blue' : 'nx'}
                className={`pricing-card ${tier.highlighted ? 'pricing-card-featured' : ''}`}
              >
                {tier.badge && (
                  <span className={`pricing-badge ${tier.highlighted ? 'pricing-badge-highlighted' : ''}`}>
                    {tier.badge}
                  </span>
                )}
                <h3 className="pricing-name">{tier.name}</h3>
                <div className="pricing-price">
                  <span className="pricing-price-value">{tier.price}</span>
                  <span className="pricing-price-period">{tier.period}</span>
                </div>
                <p className="pricing-desc">{tier.description}</p>
                <ul className="pricing-limits">
                  {tier.limits.map((limit, j) => (
                    <li key={j} className={`pricing-limit ${limit.included ? '' : 'pricing-limit-excluded'}`}>
                      <span className={limit.included ? 'pricing-limit-check' : 'pricing-limit-cross'} aria-hidden="true">
                        {limit.included ? '✓' : '—'}
                      </span>
                      {limit.text}
                    </li>
                  ))}
                </ul>
                <Button
                  variant={tier.highlighted ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => choosePlan(tier.key)}
                  disabled={Boolean(checkoutPlan)}
                  className="pricing-cta"
                >
                  {checkoutPlan === tier.key ? 'Abrindo checkout…' : tier.cta}
                </Button>
              </GlowCard>
            ))}
          </div>
          <p className="pricing-note">
            O pagamento é processado com segurança pela Stripe. O acesso ao plano é liberado após a confirmação do pagamento.
          </p>
          {checkoutMessage && <p className="pricing-note" role="alert">{checkoutMessage}</p>}
        </div>
      </section>

      {/* FAQ */}
      <section id="perguntas" className="landing-section landing-faq">
        <div className="landing-container">
          <div className="faq-layout">
            <div className="faq-intro">
              <span className="section-kicker">Tire suas dúvidas</span>
              <h2 className="section-title faq-heading">Perguntas <span className="text-highlight">frequentes</span></h2>
            <p className="section-subtitle">Respostas diretas sobre conta, planos, privacidade e dados.</p>

              <a href="mailto:suporte@nxfinance.com.br" className="faq-support-card">
                <span className="faq-support-icon" aria-hidden="true">
                  <Mail size={18} strokeWidth={2} />
                </span>
                <span className="faq-support-body">
                  <strong>Ainda tem alguma dúvida?</strong>
                  <span>suporte@nxfinance.com.br</span>
                </span>
                <ArrowUpRight size={16} className="faq-support-arrow" aria-hidden="true" />
              </a>
            </div>
            <div className="faq-accordion">
              {faqs.map((faq, i) => {
                const isOpen = openFaq === i
                return (
                  <div key={i} className={`faq-row ${isOpen ? 'is-open' : ''}`}>
                    <button
                      type="button"
                      className="faq-trigger"
                      aria-expanded={isOpen}
                      aria-controls={`faq-panel-${i}`}
                      id={`faq-trigger-${i}`}
                      onClick={() => setOpenFaq(isOpen ? -1 : i)}
                    >
                      <span className="faq-trigger-main">
                        <span className="faq-index" aria-hidden="true">0{i + 1}</span>
                        <span className="faq-question">{faq.q}</span>
                      </span>
                      <span className="faq-chevron-wrap" aria-hidden="true">
                        <ChevronDown size={16} className="faq-chevron" />
                      </span>
                    </button>
                    <div
                      id={`faq-panel-${i}`}
                      role="region"
                      aria-labelledby={`faq-trigger-${i}`}
                      aria-hidden={!isOpen}
                      inert={!isOpen}
                      className="faq-answer-wrap"
                    >
                      <div className="faq-answer-inner">
                        <p className="faq-answer">{faq.a}</p>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Rodapé */}
      <VaneFooterSection />
      {showBackToTop && (
        <button
          type="button"
          className="landing-back-to-top"
          aria-label="Voltar ao topo da página"
          title="Voltar ao topo"
          onClick={() => window.scrollTo({
            top: 0,
            behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
          })}
        >
          <ArrowUp size={20} strokeWidth={2} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

export default LandingPage
