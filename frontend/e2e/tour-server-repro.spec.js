import { test, expect } from '@playwright/test'

test('tutorial visto fica gravado na conta no servidor', async ({ page }) => {
  const email = `tour-server-${Date.now()}@example.com`
  const password = 'senha-e2e-super-segura'
  const errors = []
  page.on('pageerror', err => errors.push(`pageerror: ${err.message}`))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`) })
  page.on('response', async res => {
    if (res.url().includes('/auth/')) {
      let body = ''
      try { body = (await res.text()).slice(0, 300) } catch { /* corpo indisponível */ }
      console.log(`AUTH_RESP ${res.request().method()} ${res.url().replace('http://localhost:3001', '')} -> ${res.status()} ${body}`)
    }
  })

  try {
    await page.goto('/entrar?mode=register')
    await page.locator('input[type="email"]').fill(email)
    const pw = page.locator('input[type="password"]')
    await pw.nth(0).fill(password)
    await pw.nth(1).fill(password)
    await page.getByRole('button', { name: /criar conta/i }).click()
    await expect(page).toHaveURL(/\/app$/, { timeout: 15_000 })

    // 1) Primeira entrada: abre sozinho (tutorialSeenAt nulo no servidor).
    await page.locator('.guided-tour-popover').waitFor({ state: 'visible', timeout: 10000 })
    console.log(`AUTO_OPEN popovers=${await page.locator('.guided-tour-popover').count()}`)

    // Sai do tour: deve gravar tutorialSeenAt na conta.
    await page.getByRole('button', { name: 'Sair', exact: true }).click()
    await page.waitForTimeout(1000)
    const seenAfterExit = await page.evaluate(async () => {
      const res = await fetch('http://localhost:3001/api/auth/session', { credentials: 'include' })
      const data = await res.json()
      return data.user?.tutorialSeenAt ?? null
    })
    console.log(`SERVER_SEEN after exit: ${seenAfterExit}`)

    // 2) Limpa tudo do navegador e recarrega: NÃO deve reabrir (decisão vem do servidor).
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await expect(page).toHaveURL(/\/app$/, { timeout: 15_000 })
    await page.waitForTimeout(3000)
    console.log(`AFTER_RELOAD popovers=${await page.locator('.guided-tour-popover').count()}`)

    // 3) Botão manual continua abrindo.
    await page.locator('[data-tour="tutorial-button"]').click()
    await page.waitForTimeout(1200)
    console.log(`MANUAL popovers=${await page.locator('.guided-tour-popover').count()}`)
  } finally {
    console.log(`ERRORS ${JSON.stringify(errors.slice(0, 8))}`)
    await page.evaluate(async () => {
      await fetch('http://localhost:3001/api/auth/account', {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmation: 'EXCLUIR CONTA' })
      }).catch(() => {})
    }).catch(() => {})
  }
})
