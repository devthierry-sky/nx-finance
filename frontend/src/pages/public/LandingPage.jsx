import { useState } from 'react'
import { NxBrandLogo } from '../../components/common/NxBrandLogo'
import { Button } from '../../components/common/Button'
import {
  ArrowRight,
  BarChart3,
  CheckCircle,
  Shield,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import './landing.css'
import '../../App.css'

export function LandingPage() {
  const [waitlistEmail, setWaitlistEmail] = useState('')
  const [waitlistStatus, setWaitlistStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle')

  const handleWaitlist = async (e) => {
    e.preventDefault()
    if (!waitlistEmail || !waitlistEmail.includes('@')) {
      setWaitlistStatus('error')
      return
    }
    setWaitlistStatus('submitting')
    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: waitlistEmail }),
      })
      if (res.ok) {
        setWaitlistStatus('success')
        setWaitlistEmail('')
      } else {
        setWaitlistStatus('error')
      }
    } catch {
      setWaitlistStatus('error')
    }
  }

  const features = [
    {
      icon: BarChart3,
      title: 'Precisão real em centavos',
      text: 'Cálculos financeiros exatos em BRL, sem arredondamentos inesperados. Saldo, orçamentos e metas sempre conferem.',
    },
    {
      icon: TrendingUp,
      title: 'Orçamentos e contas recorrentes',
      text: 'Acompanhe limites mensais por categoria e preveja vencimentos com o status temporal de cada conta.',
    },
    {
      icon: CheckCircle,
      title: 'Metas e investimentos',
      text: 'Visão consolidada de objetivos financeiros e desempenho da carteira, com cotações de mercado.',
    },
    {
      icon: Shield,
      title: 'Privacidade e LGPD',
      text: 'Seus dados são seus. Exportação e exclusão sob seu controle, isolamento por conta e autenticação segura via OIDC.',
    },
  ]

  const tiers = [
    {
      name: 'Essencial',
      badge: 'Gratuito',
      price: 'R$ 0',
      period: '/ mês',
      description: 'Para começar a organizar suas finanças sem custo.',
      limits: [
        'Movimentações por mês (limite configurável)',
        'Categorias, metas e contas',
        'Exportação de dados',
        'Suporte por e-mail',
      ],
      cta: 'Começar grátis',
      highlighted: false,
    },
    {
      name: 'Pro',
      badge: 'Mais completo',
      price: 'A definir',
      period: 'no lançamento',
      description: 'Para quem quer controle total e recursos avançados.',
      limits: [
        'Movimentações ilimitadas',
        'Cotações e benchmarks ampliados',
        'Backups programados',
        'Relatórios avançados',
        'Suporte prioritário',
      ],
      cta: 'Avisar no lançamento',
      highlighted: true,
    },
    {
      name: 'Família',
      badge: 'Em breve',
      price: 'A definir',
      period: '',
      description: 'Múltiplos perfis com visão consolidada (futuro).',
      limits: [
        'Múltiplos usuários isolados',
        'Visão consolidada da família',
        'Permissões por perfil',
      ],
      cta: 'Entrar na lista',
      highlighted: false,
    },
  ]

  const faqs = [
    {
      q: 'O NX FINANCE é gratuito?',
      a: 'Sim. O plano Essencial é gratuito e continua assim. O plano Pro terá recursos avançados com preços definidos no lançamento.',
    },
    {
      q: 'Posso importar meus dados do Monevo?',
      a: 'Sim. Se você usava a versão local do Monevo, pode importar seu histórico com backup prévio e reconciliação segura.',
    },
    {
      q: 'Meus dados estão seguros?',
      a: 'Sim. Autenticação via OIDC, isolamento por conta, dados em PostgreSQL e backups cifrados. Nada é vendido a terceiros.',
    },
    {
      q: 'Funciona no celular?',
      a: 'Sim. É uma PWA instalável, com tema escuro e atalhos de teclado (Ctrl+K para busca global).',
    },
  ]

  return (
    <div className="landing">
      {/* Header */}
      <header className="landing-header">
        <div className="landing-container">
          <div className="landing-header-inner">
            <NxBrandLogo size={30} showBadge={false} className="header-logo" />
            <nav className="landing-nav" aria-label="Navegação principal">
              <a href="#recursos" className="nav-link">Recursos</a>
              <a href="#seguranca" className="nav-link">Segurança</a>
              <a href="#planos" className="nav-link">Planos</a>
              <a href="#perguntas" className="nav-link">Perguntas</a>
            </nav>
            <div className="landing-actions">
              <a href="/entrar" className="nav-link nav-link-ghost">Entrar</a>
              <Button variant="primary" className="nav-btn-primary">Começar agora</Button>
            </div>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="landing-hero">
        <div className="landing-container">
          <div className="hero-grid">
            <div className="hero-content">
              <p className="hero-eyebrow">Finanças pessoais em BRL · Precisão em centavos</p>
              <h1 className="hero-title">Controle financeiro completo, <span className="hero-title-accent">claro</span> e feito para o Brasil.</h1>
              <p className="hero-subtitle">
                Organize movimentações, orçamentos mensais, metas, contas recorrentes e investimentos em um único painel rápido, escuro e instalável no celular.
              </p>
              <div className="hero-ctas">
                <Button variant="primary" onClick={() => window.scrollTo({ top: 0 })} className="hero-btn-primary">
                  Criar conta grátis
                </Button>
                <Button variant="secondary" onClick={() => (window.location.href = '/entrar')} className="hero-btn-secondary">
                  Já tenho conta
                </Button>
              </div>
              <p className="hero-fine">
                Sem cartão para começar · Seus dados sob seu controle (LGPD) · Pré-visualização com dados sintéticos
              </p>
            </div>
            <div className="hero-preview">
              <div className="preview-card">
                <div className="preview-bar">Dashboard · Dez/2026</div>
                <div className="preview-grid">
                  <div className="preview-stat">
                    <span className="preview-label">Saldo do mês</span>
                    <span className="preview-value">-R$ 1.602,38</span>
                  </div>
                  <div className="preview-stat">
                    <span className="preview-label">Receitas</span>
                    <span className="preview-value">R$ 810,50</span>
                  </div>
                  <div className="preview-stat">
                    <span className="preview-label">Despesas</span>
                    <span className="preview-value">R$ 2.412,88</span>
                  </div>
                  <div className="preview-stat">
                    <span className="preview-label">Investido</span>
                    <span className="preview-value">R$ 164,15</span>
                  </div>
                </div>
                <div className="preview-hint">Exemplo ilustrativo com dados sintéticos.</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Recursos */}
      <section id="recursos" className="landing-section landing-features">
        <div className="landing-container">
          <div className="section-head">
            <h2 className="section-title">Tudo o que suas finanças precisam</h2>
            <p className="section-subtitle">Recursos pensados para o dia a dia financeiro no Brasil.</p>
          </div>
          <div className="features-grid">
            {features.map((f, i) => (
              <div key={i} className="feature-card">
                <div className="feature-icon" aria-hidden="true">
                  <f.icon size={22} strokeWidth={2} />
                </div>
                <h3 className="feature-title">{f.title}</h3>
                <p className="feature-text">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Confiança / Segurança */}
      <section id="seguranca" className="landing-trust">
        <div className="landing-container">
          <div className="section-head">
            <h2 className="section-title">Segurança e confiança</h2>
            <p className="section-subtitle">Construído para proteger o que é seu.</p>
          </div>
          <div className="trust-grid">
            <div className="trust-item">
              <div className="trust-icon" aria-hidden="true">
                <Shield size={24} strokeWidth={2} />
              </div>
              <h3 className="trust-title">Autenticação segura</h3>
              <p className="trust-text">Login via provedor OIDC (Auth0, Clerk ou Cognito). Sua senha nunca fica conosco.</p>
            </div>
            <div className="trust-item">
              <div className="trust-icon" aria-hidden="true">
                <Wallet size={24} strokeWidth={2} />
              </div>
              <h3 className="trust-title">Isolamento por conta</h3>
              <p className="trust-text">Cada usuário acessa apenas seus próprios dados financeiros. Nunca misturamos contas.</p>
            </div>
            <div className="trust-item">
              <div className="trust-icon" aria-hidden="true">
                <CheckCircle size={24} strokeWidth={2} />
              </div>
              <h3 className="trust-title">Conformidade LGPD</h3>
              <p className="trust-text">Exportação, correção e exclusão dos seus dados sob seu controle, conforme a LGPD.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Planos */}
      <section id="planos" className="landing-section landing-pricing">
        <div className="landing-container">
          <div className="section-head">
            <h2 className="section-title">Planos e preços</h2>
            <p className="section-subtitle">Escolha o plano que cabe no seu bolso. Valores definidos no lançamento.</p>
          </div>
          <div className="pricing-grid">
            {tiers.map((tier, i) => (
              <div key={i} className={`pricing-card ${tier.highlighted ? 'pricing-card-highlighted' : ''}`}>
                {tier.badge && (
                  <span className={`pricing-badge ${tier.highlighted ? 'pricing-badge-highlighted' : ''}`}>{tier.badge}</span>
                )}
                <h3 className="pricing-name">{tier.name}</h3>
                <div className="pricing-price">
                  <span className="pricing-price-value">{tier.price}</span>
                  <span className="pricing-price-period">{tier.period}</span>
                </div>
                <p className="pricing-desc">{tier.description}</p>
                <ul className="pricing-limits">
                  {tier.limits.map((limit, j) => (
                    <li key={j} className="pricing-limit">
                      <span className="pricing-limit-check" aria-hidden="true">✓</span>
                      {limit}
                    </li>
                  ))}
                </ul>
                <Button variant={tier.highlighted ? 'primary' : 'secondary'} onClick={() => window.scrollTo({ top: 0 })} className="pricing-cta" disabled={tier.badge === 'Em breve'}>
                  {tier.cta}
                </Button>
              </div>
            ))}
          </div>
          <p className="pricing-note">
            Preços sujeitos a alteração até o lançamento oficial. Assinaturas recorrentes via PIX/cartão com webhooks idempotentes.
          </p>
        </div>
      </section>

      {/* Waitlist */}
      <section className="landing-waitlist">
        <div className="landing-container">
          <div className="waitlist-card">
            <div className="waitlist-head">
              <h2 className="waitlist-title">Quer entrar na lista de espera?</h2>
              <p className="waitlist-subtitle">Seja avisado quando o NX FINANCE abrir para novos usuários.</p>
            </div>
            <form onSubmit={handleWaitlist} className="waitlist-form">
              <div className="waitlist-input-group">
                <input
                  type="email"
                  placeholder="seu@email.com"
                  value={waitlistEmail}
                  onChange={(e) => setWaitlistEmail(e.target.value)}
                  required
                  disabled={waitlistStatus === 'submitting'}
                  aria-label="E-mail"
                />
                <Button variant="primary" type="submit" disabled={waitlistStatus === 'submitting'} className="waitlist-btn">
                  {waitlistStatus === 'submitting' ? 'Inscrevendo…' : 'Inscrever-se'}
                </Button>
              </div>
              {waitlistStatus === 'success' && (
                <p className="waitlist-success" role="status" aria-live="polite">
                  <span aria-hidden="true">✓</span> Você está na lista! Avisaremos quando estiver disponível.
                </p>
              )}
              {waitlistStatus === 'error' && (
                <p className="waitlist-error" role="alert" aria-live="assertive">
                  Não foi possível inscrever. Tente novamente.
                </p>
              )}
              <p className="waitlist-fine">
                Ao se inscrever, você concorda com nossa{' '}
                <a href="/privacidade">Política de Privacidade</a>.
              </p>
            </form>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="perguntas" className="landing-section">
        <div className="landing-container">
          <div className="section-head">
            <h2 className="section-title">Perguntas frequentes</h2>
            <p className="section-subtitle">Respostas rápidas para começar com clareza.</p>
          </div>
          <div className="faq-grid">
            {faqs.map((faq, i) => (
              <div key={i} className="faq-item">
                <h3 className="faq-question">{faq.q}</h3>
                <p className="faq-answer">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Rodapé */}
      <footer className="landing-footer">
        <div className="landing-container">
          <div className="footer-grid">
            <div className="footer-brand">
              <NxBrandLogo size={26} showBadge={false} />
              <p className="footer-desc">Controle financeiro pessoal, claro e feito para o Brasil.</p>
            </div>
            <div className="footer-col">
              <h4 className="footer-title">Produto</h4>
              <ul className="footer-list">
                <li><a href="#recursos">Recursos</a></li>
                <li><a href="#planos">Planos</a></li>
                <li><a href="#">Instalar app (PWA)</a></li>
                <li><a href="#">Migrar do Monevo</a></li>
              </ul>
            </div>
            <div className="footer-col">
              <h4 className="footer-title">Legal &amp; Privacidade</h4>
              <ul className="footer-list">
                <li><a href="/termos">Termos de Uso</a></li>
                <li><a href="/privacidade">Política de Privacidade</a></li>
                <li><a href="/lgpd">Direitos LGPD</a></li>
                <li><a href="#">Segurança</a></li>
              </ul>
            </div>
            <div className="footer-col">
              <h4 className="footer-title">Suporte</h4>
              <ul className="footer-list">
                <li><a href="mailto:suporte@nxfinance.com.br">suporte@nxfinance.com.br</a></li>
              </ul>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© 2026 NX FINANCE</span>
            <span>Razão social / CNPJ: a definir antes do lançamento</span>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default LandingPage
