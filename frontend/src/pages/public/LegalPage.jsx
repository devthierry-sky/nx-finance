import { ArrowLeft } from 'lucide-react'
import { NxBrandLogo } from '../../components/common/NxBrandLogo'
import { Button } from '../../components/common/Button'
import './legal.css'
import '../../App.css'

const CONTENT = {
  termos: {
    title: 'Termos de Uso',
    lastUpdated: 'Última atualização: 27/12/2026',
    sections: [
      {
        title: '1. Aceitação dos termos',
        paragraphs: [
          'Ao acessar ou usar o NX FINANCE, você concorda com estes Termos de Uso. Se não concordar, não use o aplicativo.'
        ]
      },
      {
        title: '2. Uso do aplicativo',
        paragraphs: [
          'O NX FINANCE é uma ferramenta de organização financeira pessoal. Você é responsável por manter a confidencialidade de suas credenciais de acesso e por todas as atividades que ocorram sob sua conta.'
        ]
      },
      {
        title: '3. Dados financeiros',
        paragraphs: [
          'Seus dados financeiros são armazenados em nosso banco de dados PostgreSQL e são de sua exclusiva propriedade. Não compartilhamos seus dados com terceiros, exceto quando necessário para operar o serviço (ex.: provedor de autenticação OIDC, provedor de cotações de mercado).'
        ]
      },
      {
        title: '4. Assinaturas e pagamentos',
        paragraphs: [
          'Planos pagos são processados pela Stripe, provedora de pagamento terceira. O NX FINANCE não armazena dados de cartão de crédito. O cancelamento pode ser solicitado a qualquer momento.'
        ]
      },
      {
        title: '5. Limitação de responsabilidade',
        paragraphs: [
          'O NX FINANCE é fornecido "como está", sem garantias de qualquer tipo. Não nos responsabilizamos por prejuízos decorrentes do uso do aplicativo ou de decisões financeiras baseadas nas informações exibidas.'
        ]
      },
      {
        title: '6. Modificações',
        paragraphs: [
          'Podemos atualizar estes termos a qualquer momento. A versão mais recente estará sempre disponível nesta página.'
        ]
      },
      {
        title: '7. Contato',
        paragraphs: [
          'Para dúvidas sobre estes termos, entre em contato pelo e-mail disponível na página de suporte.'
        ]
      }
    ]
  },
  privacidade: {
    title: 'Política de Privacidade',
    lastUpdated: 'Última atualização: 27/12/2026',
    sections: [
      {
        title: '1. Dados que coletamos',
        paragraphs: [
          'Coletamos o e-mail e a senha (armazenada apenas como hash) que você fornece ao se cadastrar — ou os dados básicos do provedor de login quando aplicável — e os dados financeiros que você insere no aplicativo (movimentações, orçamentos, metas, investimentos, contas recorrentes).'
        ]
      },
      {
        title: '2. Como usamos seus dados',
        paragraphs: [
          'Usamos seus dados para operar o aplicativo, exibir suas informações financeiras e comunicar atualizações importantes do serviço. Não usamos seus dados financeiros para publicidade.'
        ]
      },
      {
        title: '3. Compartilhamento de dados',
        paragraphs: [
          'Não vendemos nem compartilhamos seus dados pessoais ou financeiros com terceiros. Os únicos processadores externos são o provedor de autenticação (OIDC) e provedores de cotações de mercado (brapi, BCB), que recebem apenas dados estritamente necessários.'
        ]
      },
      {
        title: '4. Seus direitos (LGPD)',
        paragraphs: [
          'Você tem direito a acessar, corrigir, excluir e portar seus dados a qualquer momento. Use a seção de privacidade no aplicativo ou entre em contato conosco.'
        ]
      },
      {
        title: '5. Retenção',
        paragraphs: [
          'Mantemos seus dados enquanto sua conta estiver ativa. Ao excluir sua conta, seus dados financeiros são removidos de acordo com nossa política de retenção.'
        ]
      },
      {
        title: '6. Contato',
        paragraphs: [
          'Para exercer seus direitos ou dúvidas sobre privacidade, entre em contato pelo e-mail de suporte.'
        ]
      }
    ]
  },
  lgpd: {
    title: 'Direitos do Titular (LGPD)',
    lastUpdated: 'Última atualização: 27/12/2026',
    sections: [
      {
        title: 'Seus direitos',
        paragraphs: [
          'Conforme a Lei Geral de Proteção de Dados (LGPD), você tem direito a:'
        ],
        list: [
          'Confirmação da existência de tratamento de seus dados',
          'Acesso aos seus dados',
          'Correção de dados incompletos, inexatos ou desatualizados',
          'Anonimização, bloqueio ou eliminação de dados desnecessários',
          'Portabilidade dos dados a outro fornecedor',
          'Eliminação dos dados tratados com seu consentimento',
          'Informação sobre entidades com as quais seus dados foram compartilhados',
          'Informação sobre a possibilidade de não fornecer consentimento e as consequências',
          'Revogação do consentimento'
        ]
      },
      {
        title: 'Como exercer seus direitos',
        paragraphs: [
          'Use a área de Privacidade & LGPD no aplicativo (menu da conta) para exportar ou excluir seus dados. Ou entre em contato pelo e-mail de suporte.'
        ]
      },
      {
        title: 'Encarregado (DPO)',
        paragraphs: [
          'O encarregado pela proteção de dados pode ser contatado pelo e-mail de suporte disponível no rodapé do aplicativo.'
        ]
      },
      {
        title: 'Prazos',
        paragraphs: [
          'Respondemos a solicitações de titulares em até 15 dias, conforme a LGPD.'
        ]
      }
    ]
  }
}

export function LegalPage({ type }) {
  const content = CONTENT[type] || CONTENT.termos
  return (
    <div className="legal-page">
      <header className="legal-header">
        <div className="legal-container">
          <div className="legal-header-inner">
            <Button variant="secondary" onClick={() => window.history.back()} className="legal-back">
              <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
              Voltar
            </Button>
            <NxBrandLogo size={28} />
            <span className="legal-doc-type">{content.title}</span>
          </div>
        </div>
      </header>

      <main className="legal-main">
        <div className="legal-container">
          <article className="legal-article">
            <h1 className="legal-title">{content.title}</h1>
            <p className="legal-updated">{content.lastUpdated}</p>

            {content.sections.map((section, si) => {
              const numbered = section.title.match(/^(\d+\.)\s+(.*)$/)
              return (
              <section key={si} className="legal-section">
                <h2 className="legal-section-title">
                  {numbered ? (
                    <>
                      <span className="legal-section-number">{numbered[1]}</span> {numbered[2]}
                    </>
                  ) : (
                    section.title
                  )}
                </h2>
                {section.paragraphs?.map((p, pi) => (
                  <p key={pi} className="legal-text">{p}</p>
                ))}
                {section.list?.map((item, li) => (
                  <li key={li} className="legal-list-item">{item}</li>
                ))}
              </section>
              )
            })}

            <div className="legal-footer-note">
              Este documento é informativo e não substitui aconselhamento jurídico. Consulte um advogado para questões específicas.
            </div>
          </article>
        </div>
      </main>

      <footer className="legal-footer">
        <div className="legal-container">
          <p className="legal-footer-text">
            © 2026 NX FINANCE · Criado por:{' '}
            <a className="legal-credit-link" href="https://nxsystems.store/" target="_blank" rel="noopener noreferrer">
              Nexus Systems
            </a>
          </p>
        </div>
      </footer>
    </div>
  )
}

export default LegalPage
