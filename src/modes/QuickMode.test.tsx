import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { quickDrillSizes } from '../lib/drills'
import type { DisplayMode } from '../lib/pokerMath'
import { QuickMode } from './QuickMode'

function QuickModeHarness({
  displayMode = 'percent',
  initial = 50,
}: {
  displayMode?: DisplayMode
  initial?: number
}) {
  const [betPercent, setBetPercent] = useState(initial)

  return (
    <QuickMode
      betPercent={betPercent}
      displayMode={displayMode}
      onBetPercentChange={setBetPercent}
    />
  )
}

function heroMetrics() {
  const metrics = document.querySelector('.focus-metrics')

  if (metrics === null) {
    throw new Error('hero metrics are missing')
  }

  return Array.from(metrics.querySelectorAll('strong')).map((node) => node.textContent)
}

function heroEquation() {
  const equation = document.querySelector('.focus-equation')

  if (equation === null) {
    throw new Error('hero equation is missing')
  }

  return equation
}

function betField() {
  return screen.getByRole('textbox', { name: 'Ставка, % банка' })
}

async function setBet(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.click(betField())
  await user.clear(betField())
  await user.type(betField(), text)
  await user.tab()
}

function drillStreak() {
  const card = screen.getByText('Серия').closest('article')

  return card?.querySelector('h3')?.textContent
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('QuickMode', () => {
  it('renders quick hero chips as real section links', () => {
    render(
      <QuickMode
        betPercent={50}
        displayMode="percent"
        onBetPercentChange={vi.fn()}
      />,
    )

    expect(screen.getByRole('link', { name: 'К калькулятору' })).toHaveAttribute(
      'href',
      '#quick-calculator',
    )
    expect(screen.getByRole('link', { name: 'К шпаргалке' })).toHaveAttribute(
      'href',
      '#quick-cheatsheet',
    )
    expect(screen.getByRole('link', { name: 'К дриллу' })).toHaveAttribute(
      'href',
      '#quick-drill',
    )
  })

  it('keeps the bet input in sync with slider updates while focused', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness />)

    const input = screen.getByRole('textbox', { name: 'Ставка, % банка' })
    const slider = screen.getByRole('slider', { name: 'Размер ставки, % банка' })

    await user.click(input)
    await user.clear(input)
    await user.type(input, '140')

    fireEvent.change(slider, { target: { value: '100' } })

    expect(input).toHaveValue('100')
  })

  it('rounds fractional bet input to an integer and locks the slider to it', () => {
    render(<QuickModeHarness />)

    const input = screen.getByRole('textbox', { name: 'Ставка, % банка' })
    const slider = screen.getByRole('slider', { name: 'Размер ставки, % банка' }) as HTMLInputElement

    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '140.5' } })

    expect(slider.value).toBe('141')
  })

  it('merges call odds and value-to-bluff into one explanation card', () => {
    render(
      <QuickMode
        betPercent={50}
        displayMode="percent"
        onBetPercentChange={vi.fn()}
      />,
    )

    expect(screen.getByText('Колл и value:bluff')).toBeInTheDocument()
    expect(screen.getByText(/\(банк \+ ставка\) : ставка/i)).toBeInTheDocument()
    expect(screen.queryByText('Шансы банка на колл')).not.toBeInTheDocument()
    expect(screen.queryByText('Сколько value на 1 bluff')).not.toBeInTheDocument()
  })
})

describe('QuickMode numbers', () => {
  // Hand check for a half-pot bet: FE 1/3, value:bluff 3:1, MDF 2/3; all exact, so nothing
  // is flagged as approximate anywhere.
  it('shows the half-pot numbers without any approximation note', () => {
    render(<QuickModeHarness />)

    expect(heroMetrics()).toEqual(['33,3%', '3:1', '66,7%'])
    expect(document.body).not.toHaveTextContent('погрешность')
    expect(heroEquation()).toHaveTextContent('риск 1, награда 2')
    expect(heroEquation()).toHaveTextContent('FE = 1/3, MDF = 2/3')
  })

  it.each([
    // percent, FE, MDF, mnemonic bet, FE fraction, MDF fraction, ratio, exact ratio, error
    [6, '5,7%', '94,3%', 'риск 1, награда 17', '1/18', '17/18', '≈ 18:1', '17,67:1', '1,89'],
    [7, '6,5%', '93,5%', 'риск 1, награда 14', '1/15', '14/15', '≈ 15:1', '15,29:1', '1,87'],
    [8, '7,4%', '92,6%', 'риск 1, награда 13', '1/14', '13/14', '≈ 14:1', '13,5:1', '3,7'],
    [9, '8,3%', '91,7%', 'риск 1, награда 11', '1/12', '11/12', '≈ 12:1', '12,11:1', '0,92'],
  ])(
    'keeps a %d%% bet away from the old 1/10 mnemonic and marks every rounded figure',
    (percent, fe, mdf, mnemonic, feFraction, mdfFraction, ratio, exact, error) => {
      // exact values: 6% -> FE 3/53, value:bluff 53/3 = 17,67 (hand check in the scratch oracle)
      render(<QuickModeHarness initial={percent} />)

      expect(heroMetrics()).toEqual([fe, ratio, mdf])
      expect(heroEquation()).toHaveTextContent(`≈ ${mnemonic}`)
      expect(heroEquation()).toHaveTextContent(`FE ≈ ${feFraction}, MDF ≈ ${mdfFraction}`)
      expect(screen.getByText(`точно ${exact}, погрешность ~${error}%`)).toBeInTheDocument()
      expect(heroEquation()).not.toHaveTextContent('награда 10')
    },
  )

  it('prints the exact value:bluff of a 190% overbet and no accuracy note', () => {
    // 1,9 pots is exactly 19/10, so value:bluff is exactly 29:19 = 1,5263
    render(<QuickModeHarness initial={190} />)

    expect(heroMetrics()[1]).toBe('29:19')
    expect(screen.getByRole('heading', { name: '29:19' })).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('погрешность')
    expect(document.body).toHaveTextContent('доплатить 19, чтобы выиграть 29 частей')
  })

  it('measures the accuracy note against the ratio that is actually shown', () => {
    // 212%: bet fraction 17/8, shown 25:17 = 1,4706 against the exact 78/53 = 1,4717
    const { unmount } = render(<QuickModeHarness initial={212} />)

    expect(heroMetrics()[1]).toBe('≈ 25:17')
    expect(screen.getByText('точно 1,47:1, погрешность ~0,08%')).toBeInTheDocument()

    unmount()

    // 106%: bet fraction 11/10, shown 21:11 = 1,9091 against the exact 2,06/1,06 = 1,9434
    render(<QuickModeHarness initial={106} />)

    expect(heroMetrics()[1]).toBe('≈ 21:11')
    expect(screen.getByText('точно 1,94:1, погрешность ~1,77%')).toBeInTheDocument()
  })

  it('treats the 1/3 and 2/3 chips as exact fractions of the pot', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness />)

    await user.click(screen.getByRole('button', { name: /33,3% банка/ }))

    // 1/3 pot: FE 1/4, MDF 3/4, value:bluff 4:1, nothing rounded
    expect(heroMetrics()).toEqual(['25%', '4:1', '75%'])
    expect(betField()).toHaveValue('33,33')

    // looking at the field and leaving it must not turn 1/3 into 33%
    await user.click(betField())
    await user.tab()

    expect(heroMetrics()).toEqual(['25%', '4:1', '75%'])
    expect(document.body).not.toHaveTextContent('погрешность')

    await user.click(screen.getByRole('button', { name: /66,7% банка/ }))

    expect(heroMetrics()).toEqual(['40%', '5:2', '60%'])
    expect(betField()).toHaveValue('66,67')
  })

  it('tells a typed 33% from the 1/3 chip', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness />)

    await setBet(user, '33')

    // exact: FE 33/133 = 24,8%, value:bluff 133/33 = 4,03
    expect(heroMetrics()).toEqual(['24,8%', '≈ 4:1', '75,2%'])
    expect(screen.getByText('точно 4,03:1, погрешность ~0,75%')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /33,3% банка/ })).not.toHaveClass('active')
  })

  it('highlights the chip only for exactly that size', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness />)

    await user.click(screen.getByRole('button', { name: /33,3% банка/ }))

    expect(screen.getByRole('button', { name: /33,3% банка/ })).toHaveClass('active')
    expect(screen.getByRole('button', { name: /^50% банка/ })).not.toHaveClass('active')
  })

  it('says when the app changes what was typed in the bet field', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness />)

    expect(screen.getByText(/целые проценты от 1 до 300/)).toBeInTheDocument()

    await user.click(betField())
    await user.clear(betField())
    await user.type(betField(), '37,5')

    expect(screen.getByRole('status')).toHaveTextContent('Только целые — в расчёте 38')
    expect(heroMetrics()[0]).toBe('27,5%')

    await user.clear(betField())
    await user.type(betField(), '1000')

    expect(screen.getByRole('status')).toHaveTextContent('Максимум 300 — в расчёте 300')
    expect(document.querySelector('.focus-size')).toHaveTextContent('300% банка')
  })

  it('says when an emptied bet field gets its old value back', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness initial={75} />)

    await user.click(betField())
    await user.clear(betField())
    await user.tab()

    expect(betField()).toHaveValue('75')
    expect(screen.getByRole('status')).toHaveTextContent('Поле было пустым, осталось 75')
    expect(document.querySelector('.focus-size')).toHaveTextContent('75% банка')
  })

  it('does not claim FE and MDF add up to 100% when the rounded figures do not', () => {
    // 220%: FE 11/16 = 68,75 and MDF 5/16 = 31,25 print as 68,8% and 31,3%, which sum to 100,1
    const { unmount } = render(<QuickModeHarness initial={220} />)

    expect(screen.getByText(/Помни одну цифру/).closest('p')).toHaveTextContent(
      '68,8% + 31,3% ≈ 100%',
    )

    unmount()
    render(<QuickModeHarness />)

    expect(screen.getByText(/Помни одну цифру/).closest('p')).toHaveTextContent(
      '33,3% + 66,7% = 100%',
    )
  })
})

describe('QuickMode fraction mode', () => {
  it('shows exact fractions bare for a half-pot bet', () => {
    render(<QuickModeHarness displayMode="fraction" />)

    expect(heroMetrics()).toEqual(['1/3', '3:1', '2/3'])
    expect(document.querySelector('.focus-size')).toHaveTextContent(/^1\/2 банка$/)
  })

  it('derives FE, MDF and bluff share from the mnemonic on screen and marks them as approximate', () => {
    // 37% is rounded to 3/8 pot: FE 3/11, MDF 8/11, bluff share 3/14 (exact FE is 37/137 = 27,0%)
    render(<QuickModeHarness displayMode="fraction" initial={37} />)

    expect(document.querySelector('.focus-size')).toHaveTextContent('≈ 3/8 банка')
    expect(heroEquation()).toHaveTextContent('≈ риск 3, награда 8')
    expect(heroEquation()).toHaveTextContent('FE ≈ 3/11, MDF ≈ 8/11')
    expect(heroMetrics()).toEqual(['≈ 3/11', '≈ 11:3', '≈ 8/11'])
    expect(screen.getByRole('heading', { name: '≈ 3/14' })).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('Точно')
  })

  it('agrees with the mnemonic on a 111% bet', () => {
    // 111% -> 10/9 pot: FE 10/19, MDF 9/19, bluff share 10/29; exact FE is 111/211 = 52,6%
    render(<QuickModeHarness displayMode="fraction" initial={111} />)

    expect(heroMetrics()[0]).toBe('≈ 10/19')
    expect(heroMetrics()[2]).toBe('≈ 9/19')
    expect(screen.getByRole('heading', { name: '≈ 10/29' })).toBeInTheDocument()
  })

  it('never shows an MDF of 1 for a small bet', () => {
    // 5% is exactly 1/20, so MDF is exactly 20/21 = 95,2%
    render(<QuickModeHarness displayMode="fraction" initial={5} />)

    expect(heroMetrics()[2]).toBe('20/21')
    expect(heroMetrics()[0]).toBe('1/21')
  })

  it('keeps FE and MDF fractions adding up to exactly 1', () => {
    render(<QuickModeHarness displayMode="fraction" initial={37} />)

    expect(screen.getByText(/Помни одну цифру/).closest('p')).toHaveTextContent(
      '≈ 3/11 + ≈ 8/11 = 1',
    )
  })

  it('shows the 1/3 chip as an exact fraction', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness displayMode="fraction" />)

    await user.click(screen.getByRole('button', { name: /1\/3 банка/ }))

    expect(heroMetrics()).toEqual(['1/4', '4:1', '3/4'])
  })

  it('explains the rounding of the bet in the hero', () => {
    render(<QuickModeHarness displayMode="fraction" initial={37} />)

    expect(heroEquation()).toHaveTextContent(
      'Ставка 37% банка округлена до 3/8 банка. Точные цифры — в режиме процентов.',
    )
  })
})

describe('QuickMode drill', () => {
  it('starts with an empty answer that cannot be checked', () => {
    render(<QuickModeHarness />)

    expect(screen.getByRole('textbox', { name: 'Твой ответ, %' })).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Проверить' })).toBeDisabled()
  })

  it('checks the quick drill answer and reveals the correct FE', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness />)

    await user.type(screen.getByRole('textbox', { name: 'Твой ответ, %' }), '43')
    await user.click(screen.getByRole('button', { name: 'Проверить' }))

    expect(screen.getByText('Попал')).toBeInTheDocument()
    expect(document.querySelector('.quick-drill-result')).toHaveClass('success')
    expect(screen.getAllByText('42,9%').length).toBeGreaterThan(0)
    const solution = screen.getByLabelText('Решение по алгоритму')
    expect(solution).toBeInTheDocument()
    expect(solution).toHaveTextContent(/риск\s+3\s+за награду\s+4/i)
    expect(solution).toHaveTextContent(/FE = risk \/ \(risk \+ reward\)/i)
    // 3 / 7 = 42,857...: the percent is rounded, so the line says "≈"
    expect(solution).toHaveTextContent('3 / 7 ≈ 42,9%')
  })

  it('scores a spot once: the button and the answer lock after the first check', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness />)

    const answer = screen.getByRole('textbox', { name: 'Твой ответ, %' })
    const check = screen.getByRole('button', { name: 'Проверить' })

    await user.type(answer, '43')
    await user.click(check)
    await user.click(check)
    await user.click(check)

    expect(drillStreak()).toBe('1')
    expect(check).toBeDisabled()
    expect(answer).toBeDisabled()
  })

  it('submits with Enter, once', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness />)

    await user.type(screen.getByRole('textbox', { name: 'Твой ответ, %' }), '43{Enter}')

    expect(screen.getByText('Попал')).toBeInTheDocument()
    expect(drillStreak()).toBe('1')
  })

  // The field and the button lock once a spot is checked; the browser then drops the focus
  // on <body>, and a keyboard user loses their place.
  it('keeps the keyboard on «Новый спот» after the answer is checked with Enter', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness />)

    await user.type(screen.getByRole('textbox', { name: 'Твой ответ, %' }), '43{Enter}')

    expect(screen.getByText('Попал')).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Новый спот' }))
  })

  it('keeps the keyboard on «Новый спот» after «Проверить» is pressed with the keyboard', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness />)

    await user.type(screen.getByRole('textbox', { name: 'Твой ответ, %' }), '43')
    screen.getByRole('button', { name: 'Проверить' }).focus()
    await user.keyboard('{Enter}')

    expect(screen.getByText('Попал')).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Новый спот' }))
  })

  it('leaves the focus alone while there is nothing to check', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness />)

    const answer = screen.getByRole('textbox', { name: 'Твой ответ, %' })

    await user.click(answer)
    await user.keyboard('{Enter}')

    expect(screen.queryByText('Попал')).toBeNull()
    expect(document.activeElement).toBe(answer)
  })

  it('announces the verdict in a polite live region that is already on the page', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness />)

    const live = document.querySelector('.quick-drill-live')

    // A region that appears together with its text is not announced by screen readers.
    expect(live).toHaveAttribute('aria-live', 'polite')
    expect(live).toBeEmptyDOMElement()

    await user.type(screen.getByRole('textbox', { name: 'Твой ответ, %' }), '43{Enter}')

    expect(document.querySelector('.quick-drill-live')).toBe(live)
    expect(live).toContainElement(document.querySelector<HTMLElement>('.quick-drill-result'))
    expect(live).toHaveTextContent('Попал')
    expect(live).toHaveTextContent('42,9%')

    vi.spyOn(Math, 'random').mockReturnValue(0)
    await user.click(screen.getByRole('button', { name: 'Новый спот' }))

    expect(live).toBeEmptyDOMElement()
  })

  it('starts the next spot with an empty, unlocked answer', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness />)

    const answer = screen.getByRole('textbox', { name: 'Твой ответ, %' })

    await user.type(answer, '43')
    await user.click(screen.getByRole('button', { name: 'Проверить' }))
    expect(drillStreak()).toBe('1')

    vi.spyOn(Math, 'random').mockReturnValue(0)
    await user.click(screen.getByRole('button', { name: 'Новый спот' }))

    expect(answer).toHaveValue('')
    expect(answer).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Проверить' })).toBeDisabled()
    expect(screen.queryByText('Попал')).toBeNull()
    expect(drillStreak()).toBe('1')
  })

  it('calls an answer 2,9 points off close, and one 33 points off a miss', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<QuickModeHarness />)

    // 75% bet: answer 42,86. 40 is 2,86 off: more than 1,5, less than 4,5.
    await user.type(screen.getByRole('textbox', { name: 'Твой ответ, %' }), '40')
    await user.click(screen.getByRole('button', { name: 'Проверить' }))

    expect(screen.getByText('Близко')).toBeInTheDocument()
    expect(document.querySelector('.quick-drill-result')).not.toHaveClass('success')
    expect(screen.getByText('2,86 п.п.')).toBeInTheDocument()
    expect(drillStreak()).toBe('0')

    unmount()
    render(<QuickModeHarness />)

    await user.type(screen.getByRole('textbox', { name: 'Твой ответ, %' }), '10')
    await user.click(screen.getByRole('button', { name: 'Проверить' }))

    expect(screen.getByText('Мимо')).toBeInTheDocument()
    expect(screen.queryByText('Попал')).toBeNull()
    expect(screen.queryByText(/Мимо, но близко/)).toBeNull()
  })

  it('writes the error with a decimal comma and one period', async () => {
    const user = userEvent.setup()

    render(<QuickModeHarness />)

    await user.type(screen.getByRole('textbox', { name: 'Твой ответ, %' }), '10')
    await user.click(screen.getByRole('button', { name: 'Проверить' }))

    // 42,857 - 10 = 32,857
    expect(document.querySelector('.quick-drill-result')).toHaveTextContent(
      'ошибка около 32,86 п.п. Для этого сайзинга MDF будет 57,1%.',
    )
    expect(document.querySelector('.quick-drill-result')).not.toHaveTextContent('..')
  })

  it('counts a streak over several spots and resets it on a miss', async () => {
    const user = userEvent.setup()
    const random = vi.spyOn(Math, 'random')

    render(<QuickModeHarness />)

    const answer = screen.getByRole('textbox', { name: 'Твой ответ, %' })
    const check = screen.getByRole('button', { name: 'Проверить' })

    await user.type(answer, '43')
    await user.click(check)

    // next spot: first option after removing 75% -> 25% (answer 20)
    random.mockReturnValue(0)
    await user.click(screen.getByRole('button', { name: 'Новый спот' }))
    await user.type(answer, '20')
    await user.click(check)

    expect(drillStreak()).toBe('2')

    // next spot is 1/3 (answer 25): a wrong answer ends the streak
    random.mockReturnValue(0)
    await user.click(screen.getByRole('button', { name: 'Новый спот' }))
    await user.type(answer, '60')
    await user.click(check)

    expect(drillStreak()).toBe('0')
  })

  // Expected: FE of each pool size as risk / (risk + reward), written by hand, and whether
  // that fraction is exactly the printed percent.
  it.each([
    [0.25, '25% банка', '1 / 5', '=', '20%'],
    [1 / 3, '33,3% банка', '1 / 4', '=', '25%'],
    [0.4, '40% банка', '2 / 7', '≈', '28,6%'],
    [0.5, '50% банка', '1 / 3', '≈', '33,3%'],
    [2 / 3, '66,7% банка', '2 / 5', '=', '40%'],
    [0.75, '75% банка', '3 / 7', '≈', '42,9%'],
    [1, '100% банка', '1 / 2', '=', '50%'],
    [1.25, '125% банка', '5 / 9', '≈', '55,6%'],
    [1.5, '150% банка', '3 / 5', '=', '60%'],
    [2, '200% банка', '2 / 3', '≈', '66,7%'],
  ])(
    'prints a true equality for the %d spot: %s -> %s %s %s',
    async (size, sizingLabel, fraction, sign, percent) => {
      const user = userEvent.setup()
      const random = vi.spyOn(Math, 'random')

      render(<QuickModeHarness />)

      if (size !== 0.75) {
        const options = quickDrillSizes.filter((candidate) => Math.abs(candidate - 0.75) > 1e-9)
        const index = options.findIndex((candidate) => Math.abs(candidate - size) < 1e-9)

        random.mockReturnValue((index + 0.5) / options.length)
        await user.click(screen.getByRole('button', { name: 'Новый спот' }))
      }

      expect(screen.getByText('Сайзинг в задаче').closest('article')).toHaveTextContent(
        sizingLabel,
      )

      await user.type(
        screen.getByRole('textbox', { name: 'Твой ответ, %' }),
        percent.replace('%', ''),
      )
      await user.click(screen.getByRole('button', { name: 'Проверить' }))

      const solution = screen.getByLabelText('Решение по алгоритму')

      expect(solution).toHaveTextContent(`FE = risk / (risk + reward) = ${fraction} ${sign} ${percent}`)
      expect(screen.getByText('Попал')).toBeInTheDocument()

      // The two sides really are equal: risk / total, as a percent, rounds to the printed one.
      const [risk, total] = fraction.split(' / ').map(Number)
      const printed = Number(percent.replace('%', '').replace(',', '.'))

      expect(Math.abs((risk / total) * 100 - printed)).toBeLessThan(0.05)
    },
  )
})

describe('QuickMode wording', () => {
  it('writes ё the way the rest of the app does', () => {
    render(<QuickModeHarness />)

    expect(document.body).not.toHaveTextContent('даешь')
    expect(document.body).not.toHaveTextContent('дополняет ее')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('какой колл ты даёшь')
  })
})
