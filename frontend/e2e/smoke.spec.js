import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

const axeSource = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8')

test('landing pública carrega e não tem violações sérias de acessibilidade', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/NX FINANCE/)
  await expect(page.getByRole('heading', { name: /Suas finanças/i })).toBeVisible()

  // Dispara os reveals por scroll e espera as animações assentarem:
  // auditar no meio da transição de opacidade gera falso positivo de contraste.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight) {
      scrollBy(0, innerHeight)
      await new Promise(resolve => setTimeout(resolve, 120))
    }
    scrollTo(0, 0)
  })
  await page.waitForTimeout(1500)

  await page.addScriptTag({ content: axeSource })
  const violations = await page.evaluate(async () => {
    const results = await window.axe.run()
    return results.violations
      .filter(violation => ['serious', 'critical'].includes(violation.impact))
      .map(violation => ({
        id: violation.id,
        impact: violation.impact,
        nodes: violation.nodes.map(node => ({
          target: node.target,
          html: node.html.slice(0, 160),
          summary: node.failureSummary
        }))
      }))
  })
  expect(violations).toEqual([])
})

test('cadastro pela UI autentica e abre o painel', async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`
  const password = 'senha-e2e-super-segura'

  await page.goto('/entrar?mode=register')
  await page.locator('input[type="email"]').fill(email)
  const passwordFields = page.locator('input[type="password"]')
  await passwordFields.nth(0).fill(password)
  await passwordFields.nth(1).fill(password)
  await page.getByRole('button', { name: /criar conta/i }).click()

  await expect(page).toHaveURL(/\/app$/, { timeout: 15_000 })
  await expect(page.getByText(/Saldo|Dashboard|Visão geral/i).first()).toBeVisible({ timeout: 15_000 })
})
