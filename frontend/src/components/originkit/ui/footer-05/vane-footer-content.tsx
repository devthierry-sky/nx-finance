/* eslint-disable */
// Delivered by Originkit · stack: nextjs · styling: tailwind
"use client";

// Pasted from the "This footer section" project's Home: the footer with the glowing hourglass light and the
// animated wordmark. Styles in ./vane-footer.css (scoped under .vfoot).
import Wordmark from "./wordmark";

const cols = [
  {
    label: "Produto",
    links: [
      { label: "Recursos", href: "#recursos" },
      { label: "Segurança", href: "#seguranca" },
      { label: "Planos", href: "#planos" },
      { label: "Perguntas", href: "#perguntas" },
    ],
  },
  {
    label: "App",
    links: [
      { label: "Entrar", href: "/entrar" },
      { label: "Criar conta grátis", href: "#planos" },
    ],
  },
  {
    label: "Suporte",
    links: [
      { label: "suporte@nxfinance.com.br", href: "mailto:suporte@nxfinance.com.br" },
      { label: "Direitos LGPD", href: "/lgpd" },
    ],
  },
];

export default function VaneFooter() {
  return (
    <footer className="vfoot" aria-label="Rodapé">
      <link
        rel="stylesheet"
        precedence="default"
        href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap"
      />
      <div className="vfoot-wrap">
        <div className="vfoot-top">
          <div>
            <a className="vfoot-brand" href="/" aria-label="NX FINANCE">NX FINANCE</a>
            <p className="vfoot-pitch">
              Controle financeiro pessoal, claro e feito para o Brasil. Precisão em centavos, orçamentos e metas em um só lugar.
            </p>
          </div>
          <nav className="vfoot-cols" aria-label="Rodapé">
            {cols.map((col) => (
              <ul key={col.label} aria-label={col.label}>
                {col.links.map((l) => (
                  <li key={l.label}><a href={l.href}>{l.label}</a></li>
                ))}
              </ul>
            ))}
          </nav>
        </div>
        <div className="vfoot-stage" aria-hidden="true">
          <Wordmark />
          <div className="vfoot-guides">
            <div className="h" />
            <span className="tick" style={{ left: 0, top: "6%" }} />
            <span className="tick" style={{ left: "100%", top: "6%" }} />
            <span className="lbl" style={{ left: 4, top: "calc(6% - 18px)" }}>1.875</span>
          </div>
        </div>
        <div className="vfoot-bottom">
          <span>© 2026 NX FINANCE</span>
          <nav aria-label="Legal">
            <a href="/privacidade">Privacidade</a>
            <a href="/termos">Termos</a>
            <a href="/lgpd">LGPD</a>
            <a className="vfoot-credit-link" href="https://nxsystems.store/" target="_blank" rel="noopener noreferrer">Criado por: <span>Nexus Systems</span></a>
          </nav>
        </div>
      </div>
    </footer>
  );
}
