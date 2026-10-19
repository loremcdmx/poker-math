import { expect, test, devices, type Page } from '@playwright/test'

test('quick mode hero chips navigate to useful sections', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Дроби' }).click()
  await expect(page.locator('#quick-panel .focus-size')).toHaveText('1/2 банка')

  const input = page.getByRole('textbox', { name: 'Ставка, % банка' })
  const slider = page.getByRole('slider', { name: 'Размер ставки, % банка' })

  await input.click()
  await input.fill('140')
  await slider.evaluate((element) => {
    const range = element as HTMLInputElement
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setValue?.call(range, '100')
    range.dispatchEvent(new Event('input', { bubbles: true }))
    range.dispatchEvent(new Event('change', { bubbles: true }))
  })

  await expect(input).toHaveValue('100')

  await page.getByRole('link', { name: 'К шпаргалке' }).click()

  await expect(page).toHaveURL(/#quick-cheatsheet$/)
  await expect(page.locator('#quick-cheatsheet')).toBeVisible()
})

test('igor mode mobile layout stays narrow and hero actions are useful', async ({ browser }) => {
  const context = await browser.newContext({ ...devices['iPhone 13'] })
  const page = await context.newPage()

  const consoleErrors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text())
    }
  })

  await page.goto('/')
  await page.getByRole('button', { name: 'Дроби' }).click()
  await page.getByRole('tab', { name: 'Режим Игоря' }).click()
  await page.getByRole('button', { name: 'Пот как в клиенте' }).click()

  await expect(page.getByText('Пример на цифрах из клиента')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Банк в клиенте' })).toBeVisible()
  await expect(page.locator('#igor-panel .focus-metrics strong').nth(2)).toHaveText('≈ 4/5 банка')

  const layout = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }))

  expect(layout.scrollWidth).toBe(layout.clientWidth)
  expect(consoleErrors).toEqual([])

  await context.close()
})

test('all tabs stay scrollable and console-clean through the main flows', async ({ page }) => {
  const consoleErrors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text())
    }
  })

  await page.goto('/')

  await page.mouse.wheel(0, 1600)
  await page.mouse.wheel(0, -1600)

  await page.getByRole('tab', { name: 'Комбинаторика' }).click()
  await page.mouse.wheel(0, 1800)

  await page.getByRole('tab', { name: 'Режим Игоря' }).click()
  await page.mouse.wheel(0, 1800)

  const layout = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }))

  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth + 1)
  expect(consoleErrors).toEqual([])
})

test('combinatorics mode exposes range grid and board analysis', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tab', { name: 'Комбинаторика' }).click()

  await expect(page.getByText('Комбинаторика, блокеры и разбор диапазона по борду.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Класс AKs' })).toBeVisible()

  await page.getByRole('button', { name: 'Очистить', exact: true }).click()
  await page.getByRole('button', { name: 'TT+' }).click()

  await page.getByRole('button', { name: 'A♥', exact: true }).click()
  await page.getByRole('button', { name: 'K♦', exact: true }).click()
  await page.getByRole('button', { name: '7♣', exact: true }).click()

  await expect(page.getByRole('heading', { name: 'Готовые руки', exact: true })).toBeVisible()
  await expect(page.locator('#combinatorics-panel')).toContainText('Живые комбо')
})

test('outs-to-equity widget reacts to slider and preset', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tab', { name: 'Комбинаторика' }).click()
  await page.getByRole('link', { name: 'Ауты' }).click()

  const slider = page.getByRole('slider', { name: 'Ауты' })
  await expect(slider).toHaveValue('9')
  await expect(page.locator('#combo-outs .outs-counter strong')).toHaveText('9')

  await page.getByRole('button', { name: /Гатшот/ }).click()
  await expect(slider).toHaveValue('4')
  await expect(page.locator('#combo-outs .outs-counter strong')).toHaveText('4')
})

// ---- layout and accessibility checks that need a real layout engine (jsdom has none) ----

const PHONE = { height: 844, width: 390 }
const DESKTOP = { height: 900, width: 1440 }

const CHIP_TARGETS: Record<string, { chips: Array<[string, string]>; tab: string }> = {
  combinatorics: {
    chips: [
      ['Шпаргалка', 'combo-guide'],
      ['Ауты', 'combo-outs'],
      ['Матрица', 'combo-grid'],
      ['Борд', 'combo-board'],
      ['Категории', 'combo-categories'],
    ],
    tab: 'Комбинаторика',
  },
  igor: {
    chips: [
      ['Value ↔ Bluff', 'igor-converter'],
      ['Пот как в клиенте', 'igor-converter'],
      ['Коллбот и блеф с эквити', 'igor-tools'],
      ['План линии', 'igor-line-builder'],
      ['Справочник сайзингов', 'igor-ladder'],
    ],
    tab: 'Режим Игоря',
  },
  quick: {
    chips: [
      ['К калькулятору', 'quick-calculator'],
      ['К цифрам', 'quick-summary'],
      ['К дриллу', 'quick-drill'],
      ['К мнемонике', 'quick-memory'],
      ['К шпаргалке', 'quick-cheatsheet'],
    ],
    tab: 'Формулы шансов',
  },
}

async function openTab(page: Page, tab: string) {
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)

  if (tab !== 'Формулы шансов') {
    await page.getByRole('tab', { name: tab }).click()
  }

  // The bug this guards against only showed after the tab had rendered and settled.
  await page.waitForTimeout(600)
}

for (const [viewportName, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const) {
  for (const [mode, { chips, tab }] of Object.entries(CHIP_TARGETS)) {
    test(`${mode} hero chips land on their section at ${viewportName} width`, async ({ browser }) => {
      const context = await browser.newContext({ viewport })
      const page = await context.newPage()

      for (const [chipLabel, targetId] of chips) {
        await openTab(page, tab)
        await page.locator('.hero-tags').getByText(chipLabel, { exact: true }).click()

        // Wait until the page has stopped moving (scroll position, page height and the target's
        // own position all unchanged for 20 frames), then look. The old bug was a layout that
        // settled in the wrong place, so the first frame after the click looked fine.
        const landing = await page.evaluate(async (id) => {
          const read = () => {
            const top = document.getElementById(id)?.getBoundingClientRect().top ?? NaN

            return `${Math.round(top)}|${document.documentElement.scrollHeight}|${Math.round(window.scrollY)}`
          }
          let last = read()
          let stableFrames = 0
          const started = performance.now()

          while (stableFrames < 20 && performance.now() - started < 4000) {
            await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
            const current = read()
            stableFrames = current === last ? stableFrames + 1 : 0
            last = current
          }

          const top = document.getElementById(id)?.getBoundingClientRect().top ?? NaN
          const atEnd =
            window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2

          return { atEnd, height: window.innerHeight, top }
        }, targetId)

        // Within 60px of the top of the screen, or, for a section at the very end of the page,
        // as far up as the page can scroll with the section in view.
        const landed =
          landing.top >= 0 &&
          (landing.top <= 60 || (landing.atEnd && landing.top < landing.height - 100))

        expect(landed, `chip "${chipLabel}" left #${targetId} at ${Math.round(landing.top)}px`).toBe(
          true,
        )
      }

      await context.close()
    })
  }
}

test('page height stays put while scrolling a tab on a phone', async ({ browser }) => {
  const context = await browser.newContext({ viewport: PHONE })
  const page = await context.newPage()

  for (const tab of ['Формулы шансов', 'Комбинаторика', 'Режим Игоря']) {
    await openTab(page, tab)

    const heights = await page.evaluate(async () => {
      const readHeight = () => document.documentElement.scrollHeight
      const atLoad = readHeight()

      for (let y = 0; y < readHeight(); y += 600) {
        window.scrollTo(0, y)
        await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
      }

      return { afterScroll: readHeight(), atLoad }
    })

    expect(heights.afterScroll, `${tab}: page height at load vs after scrolling`).toBe(heights.atLoad)
  }

  await context.close()
})

test('keyboard focus is visible on the active tab, the pressed toggle and a preset', async ({
  page,
}) => {
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)

  const targets = [
    page.getByRole('tab', { name: 'Формулы шансов' }),
    page.getByRole('button', { name: 'Проценты' }),
    page.getByRole('button', { name: /^50% банка/ }),
  ]

  // First Tab press: it lands on the active tab and starts keyboard modality.
  await page.keyboard.press('Tab')
  await expect(targets[0]).toBeFocused()

  for (const target of targets) {
    await target.scrollIntoViewIfNeeded()
    await target.focus()

    const ring = await target.evaluate((element) => {
      const style = getComputedStyle(element)

      return {
        focusVisible: element.matches(':focus-visible'),
        offset: parseFloat(style.outlineOffset),
        style: style.outlineStyle,
        width: parseFloat(style.outlineWidth),
      }
    })

    expect(ring.focusVisible).toBe(true)
    expect(ring.style).toBe('solid')
    expect(ring.width).toBeGreaterThanOrEqual(2)
    expect(ring.offset).toBeGreaterThanOrEqual(1)

    // And the picture really changes, which the old tint on the active control did not.
    const box = (await target.boundingBox())!
    const clip = { height: box.height + 24, width: box.width + 24, x: Math.max(0, box.x - 12), y: Math.max(0, box.y - 12) }
    const focused = await page.screenshot({ clip })
    await target.evaluate((element) => element.blur())
    const blurred = await page.screenshot({ clip })

    expect(focused.equals(blurred)).toBe(false)
    await page.keyboard.press('Shift')
  }
})

// The answer field and «Проверить» lock once a spot is checked, and a browser then drops the
// focus on <body>: a keyboard user lost their place and heard no verdict.
const DRILLS = [
  { answer: '43', field: 'Твой ответ, %', scope: '#quick-drill', tab: 'Формулы шансов' },
  { answer: '35', field: 'Твой ответ, %', scope: '.combo-outs-drill', tab: 'Комбинаторика' },
  { answer: '4', field: /^Твой ответ, (bluff|value)$/, scope: '.igor-inventory-drill', tab: 'Режим Игоря' },
]

for (const drill of DRILLS) {
  test(`${drill.tab}: after a drill answer is checked the keyboard stays on «Новый спот»`, async ({
    page,
  }) => {
    await openTab(page, drill.tab)

    const scope = page.locator(drill.scope)
    const answer = scope.getByRole('textbox', { name: drill.field })
    const next = scope.getByRole('button', { name: 'Новый спот' })
    const verdict = scope.locator('.quick-drill-live')

    await expect(verdict).toHaveAttribute('aria-live', 'polite')
    await expect(verdict).toHaveText('')

    // The one focus() is only the way in; everything after it is key presses.
    await answer.scrollIntoViewIfNeeded()
    await answer.focus()
    await page.keyboard.type(drill.answer)
    await page.keyboard.press('Enter')

    await expect(verdict).toContainText('Попал')
    await expect(answer).toBeDisabled()
    await expect(next).toBeFocused()
    expect(await next.evaluate((element) => element.matches(':focus-visible'))).toBe(true)

    // The next spot is one more key press away, and the answer is one Shift+Tab back.
    await page.keyboard.press('Enter')
    await expect(answer).toBeEnabled()
    await expect(verdict).toHaveText('')
    await expect(next).toBeFocused()

    await page.keyboard.press('Shift+Tab')
    await expect(answer).toBeFocused()
  })
}

for (const width of [320, 390]) {
  test(`board picker buttons are real tap targets at ${width}px`, async ({ browser }) => {
    const context = await browser.newContext({
      hasTouch: true,
      isMobile: true,
      viewport: { height: 844, width },
    })
    const page = await context.newPage()

    await openTab(page, 'Комбинаторика')

    const sizes = await page.locator('.card-picker-cell').evaluateAll((cells) =>
      cells.map((cell) => {
        const box = cell.getBoundingClientRect()

        return { height: box.height, width: box.width }
      }),
    )

    expect(sizes).toHaveLength(52)
    // WCAG 2.5.8 asks for 24px at least; on a phone the height is 40px or more.
    expect(Math.min(...sizes.map((size) => size.width))).toBeGreaterThanOrEqual(24)
    expect(Math.min(...sizes.map((size) => size.height))).toBeGreaterThanOrEqual(40)

    await context.close()
  })
}

test('the drill answer field is a compact row under its label on a phone', async ({ browser }) => {
  const context = await browser.newContext({ viewport: PHONE })
  const page = await context.newPage()

  await openTab(page, 'Формулы шансов')

  const field = page.locator('.quick-drill-controls input')
  const label = page.locator('.quick-drill-controls .number-field > span')
  const fieldBox = (await field.boundingBox())!
  const labelBox = (await label.boundingBox())!

  // It was 119px tall with its label about 80px above it.
  expect(fieldBox.height).toBeLessThan(70)
  expect(fieldBox.y - (labelBox.y + labelBox.height)).toBeLessThan(24)

  await context.close()
})

// The marks are positioned by the slider's own width, which depends on the layout (a panel
// with padding, one column up to 980px, two columns above), not on the viewport alone. The
// widths include the large iPhones (430, 440) and the two-column desktop where the slider is
// narrow again (990-1024).
const SLIDER_SCALE_WIDTHS = [
  320, 360, 390, 412, 421, 430, 440, 450, 460, 480, 500, 540, 768, 990, 1000, 1024, 1440,
]
// "1%25%" is a gap of about 1px: labels this close read as one. A web font that fails to load
// falls back to a wider face and takes up to about 2px off the gap.
const MIN_SLIDER_LABEL_GAP = 4

for (const width of SLIDER_SCALE_WIDTHS) {
  test(`slider scale labels keep a ${MIN_SLIDER_LABEL_GAP}px gap at ${width}px`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { height: 844, width } })
    const page = await context.newPage()

    await openTab(page, 'Формулы шансов')

    const marks = await page.locator('.slider-scale-mark').evaluateAll((nodes) =>
      nodes
        .map((node) => ({ box: node.getBoundingClientRect(), text: node.textContent }))
        .filter((mark) => mark.box.width > 0)
        .sort((left, right) => left.box.left - right.box.left)
        .map((mark) => ({ left: mark.box.left, right: mark.box.right, text: mark.text })),
    )

    expect(marks.length).toBeGreaterThanOrEqual(5)

    for (let index = 1; index < marks.length; index += 1) {
      expect(
        marks[index].left - marks[index - 1].right,
        `${marks[index - 1].text} and ${marks[index].text}`,
      ).toBeGreaterThanOrEqual(MIN_SLIDER_LABEL_GAP)
    }

    await context.close()
  })
}

test('no tab scrolls sideways at phone, tablet and desktop widths', async ({ browser }) => {
  for (const viewport of [PHONE, { height: 1024, width: 768 }, DESKTOP]) {
    const context = await browser.newContext({ viewport })
    const page = await context.newPage()

    for (const tab of ['Формулы шансов', 'Комбинаторика', 'Режим Игоря']) {
      await openTab(page, tab)

      const widths = await page.evaluate(() => ({
        client: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
      }))

      expect(widths.scroll, `${tab} at ${viewport.width}px`).toBeLessThanOrEqual(widths.client)
    }

    await context.close()
  }
})
