import { useCallback, useEffect, useRef, useState } from 'react'
import { MousePointerClick, X } from 'lucide-react'
import { Button } from '../common'
import { useSession } from '../../context/sessionState.js'
import { apiClient } from '../../services/api/apiClient.js'
import { TOUR_STEPS } from './tourSteps.js'

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

function boxesEqual(a, b) {
  return Math.abs(a.left - b.left) <= 1 && Math.abs(a.top - b.top) <= 1 &&
    Math.abs(a.width - b.width) <= 1 && Math.abs(a.height - b.height) <= 1
}

// Tour guiado interativo: navega pelas páginas, destaca o elemento real da
// tela (spotlight) e, nas etapas de ação, só avança quando a pessoa clica no
// elemento destacado — ensinando o fluxo sem salvar dado nenhum de teste.
export function GuidedTour({ activePage, onNavigate }) {
  const { session } = useSession()
  const userId = session?.user?.id || ''
  // A marca de "tutorial visto" fica na conta (servidor), não neste navegador:
  // vale em qualquer dispositivo e sobrevive a limpar os dados do browser.
  const tutorialSeenAt = session?.user?.tutorialSeenAt || null
  const [open, setOpen] = useState(false)
  const [stepIndex, setStepIndex] = useState(0)
  const [runId, setRunId] = useState(0)
  // Caixa do alvo medida para uma etapa específica; etapas anteriores são
  // ignoradas na derivação abaixo em vez de exigirem reset no efeito.
  const [targetBox, setTargetBox] = useState(null)
  const popoverRef = useRef(null)
  const navigateRef = useRef(onNavigate)
  const autoStartRef = useRef(false)
  const navigatedForRef = useRef('')
  const activatedAtRef = useRef(0)
  const activatedForRef = useRef('')
  const pendingAdvanceRef = useRef(null)

  const step = TOUR_STEPS[stepIndex]
  const isLast = stepIndex === TOUR_STEPS.length - 1
  const stepKey = `${runId}:${stepIndex}`
  const settledBox = targetBox?.key === stepKey ? targetBox : null
  const rect = settledBox?.box || null
  const settled = Boolean(settledBox?.settled)
  const targetFound = Boolean(rect)
  // Enquanto o alvo está sendo medido, nada do popover aparece: ele só surge
  // já ancorado na posição final, sem pular de lugar.
  const showPopover = !step.target || Boolean(rect) || settled

  const markSeen = useCallback(() => {
    // Fire-and-forget: se falhar, o tour abre de novo no próximo login.
    void apiClient.post('/auth/tutorial-seen', {}).catch(() => {})
  }, [])

  const clearPendingAdvance = useCallback(() => {
    if (pendingAdvanceRef.current) {
      window.clearTimeout(pendingAdvanceRef.current)
      pendingAdvanceRef.current = null
    }
  }, [])

  const finish = useCallback(() => {
    clearPendingAdvance()
    markSeen()
    setOpen(false)
  }, [clearPendingAdvance, markSeen])

  const start = useCallback(() => {
    setRunId(run => run + 1)
    setStepIndex(0)
    setOpen(true)
  }, [])

  const goNext = useCallback(() => {
    clearPendingAdvance()
    if (stepIndex >= TOUR_STEPS.length - 1) finish()
    else setStepIndex(index => index + 1)
  }, [clearPendingAdvance, finish, stepIndex])
  const goNextRef = useRef(goNext)

  const goPrev = useCallback(() => {
    clearPendingAdvance()
    setStepIndex(index => Math.max(0, index - 1))
  }, [clearPendingAdvance])

  // Pular uma etapa de ação deixa a tela como a próxima etapa espera: fecha o
  // modal (skipClick) ou salta as etapas de dentro dele (skipTo). O clique
  // real no Cancelar pode agendar um avanço automático — cancelado logo
  // depois para não pular duas etapas.
  const skipStep = useCallback(() => {
    clearPendingAdvance()
    const current = TOUR_STEPS[stepIndex]
    if (current.action === 'click') {
      if (current.skipClick) document.querySelector(current.skipClick)?.click()
      clearPendingAdvance()
      if (current.skipTo) {
        const targetIndex = TOUR_STEPS.findIndex(step => step.id === current.skipTo)
        if (targetIndex >= 0) {
          setStepIndex(targetIndex)
          return
        }
      }
    }
    goNext()
  }, [clearPendingAdvance, goNext, stepIndex])

  useEffect(() => { navigateRef.current = onNavigate }, [onNavigate])
  useEffect(() => { goNextRef.current = goNext }, [goNext])

  // Botão "Tutorial interativo" da sidebar (e comando equivalente) abrem o tour.
  useEffect(() => {
    const handleCommand = event => {
      if (event.detail?.id === 'open-tutorial') start()
    }
    window.addEventListener('monevo:command', handleCommand)
    return () => window.removeEventListener('monevo:command', handleCommand)
  }, [start])

  // Primeira vez da conta: abre sozinho uma vez; depois, só pelo botão.
  // O ref só é marcado quando o timer dispara: em StrictMode o efeito roda,
  // é limpo e roda de novo — marcar antes agendaria só na primeira passada,
  // cujo timer o cleanup cancela, e o tour nunca abriria no dev.
  useEffect(() => {
    if (!userId || tutorialSeenAt) return
    const timer = window.setTimeout(() => {
      if (autoStartRef.current) return
      autoStartRef.current = true
      start()
    }, 800)
    return () => window.clearTimeout(timer)
  }, [start, tutorialSeenAt, userId])

  const measureTarget = useCallback((target) => {
    const element = document.querySelector(target)
    if (!element) return null
    const box = element.getBoundingClientRect()
    if (!box.width && !box.height) return null
    return box
  }, [])

  // Prepara cada etapa: navega uma vez para a página dela, rola na hora (sem
  // animação) até o alvo e só revela popover/contorno quando a posição dele
  // estabilizar — nada de medir no meio de um scroll ou com a página carregando.
  useEffect(() => {
    if (!open) return
    const currentKey = `${runId}:${stepIndex}`
    // A janela anti-clique-acidental conta da ativação da etapa, não de cada
    // remontagem do efeito (ex.: quando a navegação da etapa termina).
    if (activatedForRef.current !== currentKey) {
      activatedForRef.current = currentKey
      activatedAtRef.current = Date.now()
    }
    const current = TOUR_STEPS[stepIndex]

    if (current.page && current.page !== activePage) {
      if (navigatedForRef.current !== currentKey) {
        // Primeira vez nesta etapa: leva a pessoa para a página dela. Se ela
        // navegar para outro lugar depois, o tour não a arrasta de volta.
        navigatedForRef.current = currentKey
        navigateRef.current?.(current.page)
      } else {
        const timer = window.setTimeout(() => {
          setTargetBox({ key: currentKey, box: null, settled: true })
        }, 0)
        return () => window.clearTimeout(timer)
      }
      return
    }
    if (!current.target) return

    let cancelled = false
    let timer = null
    let scrolled = false
    let stableStreak = 0
    let lastBox = null
    const deadline = Date.now() + 3500

    const poll = () => {
      if (cancelled) return
      const box = measureTarget(current.target)
      if (box) {
        if (!scrolled) {
          // Rolou na hora: a posição pré-scroll não conta como leitura; as
          // duas leituras seguintes (já pós-scroll) confirmam a posição.
          scrolled = true
          document.querySelector(current.target)?.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' })
          lastBox = null
          stableStreak = 0
          timer = window.setTimeout(poll, 50)
          return
        }
        if (lastBox && boxesEqual(lastBox, box)) stableStreak += 1
        else { stableStreak = 0; lastBox = box }
        if (stableStreak >= 1) {
          setTargetBox({ key: currentKey, box, settled: true })
          return
        }
      }
      if (Date.now() > deadline) {
        setTargetBox({ key: currentKey, box: null, settled: true })
        return
      }
      timer = window.setTimeout(poll, 50)
    }
    poll()

    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
    }
  }, [activePage, measureTarget, open, runId, stepIndex])

  // Mantém o destaque colado no elemento: rolagem/redimensionamento e
  // mudanças de tamanho do próprio elemento (ex.: lista que termina de
  // carregar) reposicionam na hora, sem transição perseguindo o alvo.
  useEffect(() => {
    if (!open || !step.target) return
    let rafId = null
    const update = () => {
      if (rafId !== null) return
      rafId = window.requestAnimationFrame(() => {
        rafId = null
        const box = measureTarget(step.target)
        if (box) setTargetBox({ key: stepKey, box, settled: true })
      })
    }
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, { passive: true, capture: true })
    const element = document.querySelector(step.target)
    const observer = element && typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(update)
      : null
    if (observer && element) observer.observe(element)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, { capture: true })
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      observer?.disconnect()
    }
  }, [measureTarget, open, step.target, stepKey])

  // Etapas de ação: só avança com clique real no elemento destacado. Cliques
  // nos primeiros instantes da etapa (restos do clique anterior), cliques no
  // próprio popover e qualquer outro clique na tela são ignorados; um avanço
  // agendado é cancelado se a pessoa usar Voltar/Pular/Sair antes dele.
  useEffect(() => {
    if (!open || step.action !== 'click' || !step.target) return
    const handleClick = event => {
      if (Date.now() - activatedAtRef.current < 300) return
      if (popoverRef.current?.contains(event.target)) return
      if (pendingAdvanceRef.current) return
      if (event.target?.closest?.(step.target)) {
        pendingAdvanceRef.current = window.setTimeout(() => {
          pendingAdvanceRef.current = null
          goNextRef.current?.()
        }, 120)
      }
    }
    document.addEventListener('click', handleClick, true)
    return () => document.removeEventListener('click', handleClick, true)
  }, [open, step.action, step.target])

  // Esc encerra o tour (e marca como visto, para não reabrir sozinho).
  useEffect(() => {
    if (!open) return
    const handleKeyDown = event => {
      if (event.key === 'Escape') finish()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [finish, open])

  // Nas etapas de ação foca o popover; nas demais, o botão principal recebe
  // autoFocus na renderização.
  useEffect(() => {
    if (!open || step.action !== 'click') return
    const timer = window.setTimeout(() => popoverRef.current?.focus(), 60)
    return () => window.clearTimeout(timer)
  }, [open, step.action, stepIndex])

  if (!open) return null

  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const popoverWidth = Math.min(360, viewportWidth - 24)

  const popoverStyle = (() => {
    if (!rect) {
      return { left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: popoverWidth }
    }
    const gap = 14
    const left = clamp(rect.left, 12, viewportWidth - popoverWidth - 12)
    if (step.placement === 'right') {
      const rightLeft = rect.right + gap
      return {
        left: rightLeft + popoverWidth <= viewportWidth - 12 ? rightLeft : clamp(rect.left - popoverWidth - gap, 12, viewportWidth - popoverWidth - 12),
        top: clamp(rect.top, 12, Math.max(12, viewportHeight - 280)),
        width: popoverWidth
      }
    }
    if (step.placement === 'top' || rect.bottom > viewportHeight * 0.62) {
      return { left, top: rect.top - gap, transform: 'translateY(-100%)', width: popoverWidth }
    }
    return { left, top: rect.bottom + gap, width: popoverWidth }
  })()

  return (
    <>
      {rect ? (
        <div
          key={stepKey}
          className="guided-tour-spotlight"
          aria-hidden="true"
          style={{ left: rect.left - 6, top: rect.top - 6, width: rect.width + 12, height: rect.height + 12 }}
        />
      ) : (
        <div className="guided-tour-dim" aria-hidden="true" />
      )}
      {showPopover && (
      <div
        ref={popoverRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="false"
        aria-labelledby="guided-tour-title"
        className="guided-tour-popover"
        style={popoverStyle}
      >
        <div className="guided-tour-progress" aria-hidden="true">
          <span style={{ width: `${((stepIndex + 1) / TOUR_STEPS.length) * 100}%` }} />
        </div>
        <div className="guided-tour-head">
          <span className="guided-tour-counter" aria-live="polite">
            Passo {stepIndex + 1} de {TOUR_STEPS.length}
          </span>
          <button type="button" className="guided-tour-close" onClick={finish} aria-label="Sair do tutorial">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <h3 id="guided-tour-title" className="guided-tour-title">{step.title}</h3>
        <p className="guided-tour-text">{step.text}</p>
        {step.action === 'click' && (
          <p className="guided-tour-action-hint" role="status">
            <MousePointerClick size={16} aria-hidden="true" />
            Clique no elemento destacado para continuar.
          </p>
        )}
        {step.target && !targetFound && (
          <p className="guided-tour-missing-hint" role="status">
            Este elemento não está visível nesta tela agora — você pode pular esta etapa.
          </p>
        )}
        <div className="guided-tour-footer">
          {stepIndex > 0 && (
            <Button variant="ghost" size="sm" onClick={goPrev}>Voltar</Button>
          )}
          {step.action === 'click' && (
            <Button variant="ghost" size="sm" onClick={skipStep}>Pular etapa</Button>
          )}
          <span className="guided-tour-spacer" />
          <Button variant="ghost" size="sm" onClick={finish}>Sair</Button>
          {step.action !== 'click' && (
            <Button variant="primary" size="sm" autoFocus onClick={goNext}>
              {isLast ? 'Concluir tutorial' : step.primaryLabel || 'Próxima'}
            </Button>
          )}
        </div>
      </div>
      )}
    </>
  )
}

export default GuidedTour
