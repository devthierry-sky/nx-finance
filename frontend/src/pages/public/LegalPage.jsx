import { ArrowLeft } from 'lucide-react'
import { NxBrandLogo } from '../../components/common/NxBrandLogo'
import { Button } from '../../components/common/Button'
import './legal.css'
import '../../App.css'

const CONTENT = {
  termos: {
    title: 'Termos de Uso',
    lastUpdated: 'Última atualização: 28/12/2026',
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
          'Os dados da conta e os dados financeiros que você registra são armazenados para operar o serviço e permanecem vinculados à sua conta. Comprovantes anexados a movimentações são armazenados no ambiente do serviço e podem ser acessados por você enquanto a conta e o arquivo existirem.'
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
          'Para dúvidas sobre estes termos, fale com o suporte pelo e-mail Suporte@nxsystems.com.'
        ]
      }
    ]
  },
  privacidade: {
    title: 'Política de Privacidade',
    lastUpdated: 'Última atualização: 28/12/2026',
    sections: [
      {
        title: '1. Dados que coletamos',
        paragraphs: [
          'Coletamos o e-mail e a senha (armazenada como hash) usados no cadastro, dados básicos do provedor de login quando você escolhe Google, os dados financeiros que registra (movimentações, cartões, orçamentos, metas, investimentos e contas recorrentes), os comprovantes que anexa e dados técnicos necessários para segurança e operação.'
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
          'Não vendemos seus dados. Podemos usar operadores para hospedagem e banco de dados, envio de e-mails transacionais (Resend), autenticação Google quando escolhida, cotação de ativos (brapi e fontes públicas do Banco Central) e processamento de pagamentos (Stripe, quando habilitado). O uso de armazenamento externo para backups ou comprovantes depende da configuração do serviço. Esses operadores recebem somente os dados necessários à função contratada, conforme suas configurações e políticas.'
        ]
      },
      {
        title: '4. Seus direitos (LGPD)',
        paragraphs: [
          'Você pode solicitar confirmação e acesso aos seus dados, correção, informação sobre compartilhamentos, portabilidade quando aplicável e eliminação nos casos previstos em lei. Use os controles de Privacidade no aplicativo ou escreva para Suporte@nxsystems.com.'
        ]
      },
      {
        title: '5. Retenção',
        paragraphs: [
          'Mantemos os dados da conta enquanto ela estiver ativa ou pelo período necessário para prestar o serviço e cumprir obrigações legais. Ao excluir a conta, os registros ativos e arquivos locais associados são removidos; cópias de segurança podem permanecer até o fim do ciclo de retenção e cópias em operadores externos podem seguir a política configurada para esses serviços. O prazo operacional deve ser informado antes da abertura pública.'
        ]
      },
      {
        title: '6. Contato',
        paragraphs: [
          'Para exercer seus direitos ou tirar dúvidas sobre privacidade, escreva para Suporte@nxsystems.com. Inclua informação suficiente para identificarmos a conta; nunca envie sua senha.'
        ]
      }
    ]
  },
  lgpd: {
    title: 'Direitos do Titular (LGPD)',
    lastUpdated: 'Última atualização: 28/12/2026',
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
          'Para solicitações relacionadas à proteção de dados, use Suporte@nxsystems.com. A identidade e a eventual designação formal de encarregado devem ser confirmadas pelo controlador antes do lançamento público.'
        ]
      },
      {
        title: 'Prazos',
        paragraphs: [
          'A confirmação da existência de tratamento e o acesso simplificado são atendidos imediatamente quando possível. Declarações completas seguem os prazos legais aplicáveis, que podem chegar a 15 dias para as hipóteses previstas na LGPD.'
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
              Dúvidas sobre esta página? <a href="mailto:Suporte@nxsystems.com">Suporte@nxsystems.com</a>. O texto deve ser revisado pelo responsável jurídico antes do lançamento público.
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
