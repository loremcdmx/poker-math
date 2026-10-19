import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { IgorMode } from './IgorMode'

type User = ReturnType<typeof userEvent.setup>

function section(selector: string) {
  const element = document.querySelector<HTMLElement>(selector)

  if (element === null) {
    throw new Error(`${selector} is missing`)
  }

  return element
}

const converter = () => within(section('#igor-converter'))

function heroMetrics() {
  return Array.from(section('.focus-metrics').querySelectorAll('strong')).map(
    (node) => node.textContent,
  )
}

function converterCard(label: string) {
  return converter().getByText(label).closest('article')?.querySelector('strong')?.textContent
}

async function enter(user: User, field: HTMLElement, text: string) {
  await user.click(field)
  await user.clear(field)
  await user.type(field, text)
  await user.tab()
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('IgorMode', () => {
  it('starts with onboarding guidance and still lets hero chips switch to client-mode math', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    expect(screen.getByText('С чего начать')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Пот как в клиенте' }))

    expect(screen.getByText('Пример на цифрах из клиента')).toBeInTheDocument()
    expect(screen.getByText('Банк в клиенте')).toBeInTheDocument()
  })

  it('removes the old spot memory section from the screen', () => {
    render(<IgorMode displayMode="percent" />)

    expect(screen.queryByRole('heading', { name: 'Последние споты и избранные пресеты' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Запомнить в историю' })).not.toBeInTheDocument()
  })

  it('renders the multi-street line builder summary', () => {
    render(<IgorMode displayMode="percent" />)

    expect(screen.getByRole('heading', { name: /Собери c-bet \/ barrel \/ jam/i })).toBeInTheDocument()
    expect(screen.getAllByText('581').length).toBeGreaterThan(0)
  })

  it('explains the normalized sizing reference instead of a mysterious bank 100 mode', () => {
    render(<IgorMode displayMode="percent" />)

    expect(screen.getByRole('heading', { name: /Стандартные сайзинги на одной шкале/i })).toBeInTheDocument()
    expect(screen.getByText(/33% = 33/i)).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Если банк = 100' })).toBeInTheDocument()
  })
})

describe('IgorMode client pot', () => {
  // Client pot 150 holds the 50 bet: clean pot 100, the bet is 50% of it, call equity
  // 50 / 200 = 25%, bluffs per value 50 / 150 = 0,33, so 88 value carry 29,33 bluffs.
  async function expectClientSpot(first: 'bet' | 'pot') {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await user.click(screen.getByRole('button', { name: 'Режим клиента' }))

    const pot = converter().getByRole('textbox', { name: 'Банк в клиенте' })
    const bet = converter().getByRole('textbox', { name: 'Ставка' })

    if (first === 'pot') {
      await enter(user, pot, '150')
      await enter(user, bet, '50')
    } else {
      await enter(user, bet, '50')
      await enter(user, pot, '150')
    }

    expect(pot).toHaveValue('150')
    expect(bet).toHaveValue('50')
    expect(heroMetrics()).toEqual(['25%', '0,33', '50% банка'])
    expect(converterCard('Можно добавить bluff')).toBe('29,33')
    expect(converterCard('Эквити на колл')).toBe('25%')
  }

  it('keeps the pot that was typed when the bet is entered after it', async () => {
    await expectClientSpot('pot')
  })

  it('gives the same answer when the bet is entered before the pot', async () => {
    await expectClientSpot('bet')
  })

  it('keeps the client pot when the bet is changed later and derives the clean pot from it', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await user.click(screen.getByRole('button', { name: 'Режим клиента' }))

    const pot = converter().getByRole('textbox', { name: 'Банк в клиенте' })
    const bet = converter().getByRole('textbox', { name: 'Ставка' })

    await enter(user, pot, '150')
    await enter(user, bet, '50')
    await enter(user, bet, '30')

    // clean pot 150 - 30 = 120: sizing 30 / 120 = 25%, call equity 30 / 180 = 16,7%
    expect(pot).toHaveValue('150')
    expect(heroMetrics()).toEqual(['16,7%', '0,2', '25% банка'])
  })

  it('shows a warning instead of numbers while the client pot is not above the bet', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await user.click(screen.getByRole('button', { name: 'Режим клиента' }))

    const pot = converter().getByRole('textbox', { name: 'Банк в клиенте' })

    // default bet 19: a client pot of 10 cannot hold it
    await enter(user, pot, '10')

    expect(screen.getByRole('alert')).toHaveTextContent('не больше ставки')
    expect(pot).toHaveValue('10')
    expect(converter().getByRole('textbox', { name: 'Ставка' })).toHaveValue('19')
    expect(heroMetrics()).toEqual(['—', '—', '—'])
    expect(converterCard('Можно добавить bluff')).toBe('—')
    expect(section('.igor-focus-example')).toHaveTextContent('Банк должен быть больше ставки')
    expect(document.body).not.toHaveTextContent('190')
    expect(document.body).not.toHaveTextContent('19,01')
  })

  it('shows the warning when the client pot equals the bet', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await user.click(screen.getByRole('button', { name: 'Режим клиента' }))
    await enter(user, converter().getByRole('textbox', { name: 'Банк в клиенте' }), '19')

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(heroMetrics()).toEqual(['—', '—', '—'])
  })

  it('converts the spot, not the number, when the mode is switched', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    // clean 24 + bet 19 is 43 in the client
    await user.click(screen.getByRole('button', { name: 'Режим клиента' }))
    expect(converter().getByRole('textbox', { name: 'Банк в клиенте' })).toHaveValue('43')

    await user.click(screen.getByRole('button', { name: 'Чистый банк' }))
    expect(converter().getByRole('textbox', { name: 'Банк до ставки' })).toHaveValue('24')
  })

  it('switches without float noise: 2,2 + 1,1 is 3,3', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await enter(user, converter().getByRole('textbox', { name: 'Банк до ставки' }), '2,2')
    await enter(user, converter().getByRole('textbox', { name: 'Ставка' }), '1,1')
    await user.click(screen.getByRole('button', { name: 'Режим клиента' }))

    expect(converter().getByRole('textbox', { name: 'Банк в клиенте' })).toHaveValue('3,3')

    await user.click(screen.getByRole('button', { name: 'Чистый банк' }))

    expect(converter().getByRole('textbox', { name: 'Банк до ставки' })).toHaveValue('2,2')
  })

  it('keeps the typed number when a client pot that is too small is switched to clean', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await user.click(screen.getByRole('button', { name: 'Режим клиента' }))
    await enter(user, converter().getByRole('textbox', { name: 'Банк в клиенте' }), '10')
    await user.click(screen.getByRole('button', { name: 'Чистый банк' }))

    expect(converter().getByRole('textbox', { name: 'Банк до ставки' })).toHaveValue('10')
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('IgorMode hero example', () => {
  it('prints bet over pot, so the equation is true', () => {
    render(<IgorMode displayMode="percent" />)

    // 19 / 24 = 0,7917
    expect(section('.igor-focus-example')).toHaveTextContent(/^19 \/ 24 = 79,2% банка$/)
  })

  it('uses the clean pot in client mode too, not the client pot', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await user.click(screen.getByRole('button', { name: 'Пот как в клиенте' }))

    expect(section('.igor-focus-example')).toHaveTextContent(/^19 \/ 24 = 79,2% банка$/)
    expect(section('.igor-focus-example')).not.toHaveTextContent('43 / 19')
  })

  it('writes an approximate fraction with "≈" instead of "="', () => {
    render(<IgorMode displayMode="fraction" />)

    expect(section('.igor-focus-example')).toHaveTextContent(/^19 \/ 24 ≈ 4\/5 банка$/)
  })
})

describe('IgorMode input limits', () => {
  it('accepts a bet below 1 and uses it as typed', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await enter(user, converter().getByRole('textbox', { name: 'Банк до ставки' }), '0,75')
    await enter(user, converter().getByRole('textbox', { name: 'Ставка' }), '0,5')

    // bet 0,5 into 0,75: 66,7% of the pot, call equity 0,5 / 1,75 = 28,6%, bluffs per value
    // 0,5 / 1,25 = 0,4, so 88 value carry 35,2 bluffs
    expect(converter().getByRole('textbox', { name: 'Ставка' })).toHaveValue('0,5')
    expect(heroMetrics()).toEqual(['28,6%', '0,4', '66,7% банка'])
    expect(converterCard('Можно добавить bluff')).toBe('35,2')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('accepts a bet of 0,5 into a pot of 1 as a half-pot bet', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await enter(user, converter().getByRole('textbox', { name: 'Банк до ставки' }), '1')
    await enter(user, converter().getByRole('textbox', { name: 'Ставка' }), '0,5')

    expect(heroMetrics()).toEqual(['25%', '0,33', '50% банка'])
    expect(converterCard('Можно добавить bluff')).toBe('29,33')
  })

  it('accepts chip-count sized amounts without clamping the pair to 100 000', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await enter(user, converter().getByRole('textbox', { name: 'Банк до ставки' }), '250000')
    await enter(user, converter().getByRole('textbox', { name: 'Ставка' }), '150000')

    // 150 000 into 250 000: 60%, call equity 150 000 / 550 000 = 27,3%, bluffs per value 0,375
    expect(converter().getByRole('textbox', { name: 'Банк до ставки' })).toHaveValue('250000')
    expect(converter().getByRole('textbox', { name: 'Ставка' })).toHaveValue('150000')
    expect(heroMetrics()).toEqual(['27,3%', '0,38', '60% банка'])
    expect(converterCard('Можно добавить bluff')).toBe('33')
  })

  it('says so when an amount is above the limit', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    const pot = converter().getByRole('textbox', { name: 'Банк до ставки' })

    await user.click(pot)
    await user.clear(pot)
    await user.type(pot, '2000000000')

    expect(screen.getByRole('status')).toHaveTextContent(
      'Максимум 1 000 000 000 — в расчёте 1 000 000 000',
    )
  })

  it('puts the old value back, with a note, when the pot is emptied and left', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    const pot = converter().getByRole('textbox', { name: 'Банк до ставки' })

    await user.click(pot)
    await user.clear(pot)
    await user.tab()

    expect(pot).toHaveValue('24')
    expect(screen.getByRole('status')).toHaveTextContent('Поле было пустым, осталось 24')
    expect(heroMetrics()[2]).toBe('79,2% банка')
    expect(document.body).not.toHaveTextContent('190')
  })

  it('tells the user a raise below the opponent bet is a call', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    const raises = within(section('.igor-raises'))

    await enter(user, raises.getByRole('textbox', { name: 'Наш рейз total' }), '3')

    expect(section('.igor-raises')).toHaveTextContent(
      'Рейз total 3 меньше ставки оппа 5, так что это просто колл. Считаем рейз равным ставке оппа: 5.',
    )
  })
})

describe('IgorMode fraction mode', () => {
  it('marks the raise fold equity as approximate', () => {
    render(<IgorMode displayMode="fraction" />)

    // 23/36 = 63,9% is not 5/8
    expect(within(section('.igor-raises')).getByText('≈ 5/8')).toBeInTheDocument()
  })

  it('prints an exact call equity as a bare fraction', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="fraction" />)

    await enter(user, converter().getByRole('textbox', { name: 'Банк до ставки' }), '100')
    await enter(user, converter().getByRole('textbox', { name: 'Ставка' }), '50')

    expect(heroMetrics()[0]).toBe('1/4')
    expect(heroMetrics()[2]).toBe('1/2 банка')
  })
})

describe('IgorMode drill', () => {
  // The five spots, with the answers worked out by hand:
  //   pot 100, bet 50, 12 value:  coefficient 50/150 = 1/3, bluff 12 * 1/3 = 4
  //   pot 75,  bet 25, 16 value:  25/100 = 0,25, bluff 16 * 0,25 = 4
  //   pot 100, bet 100, 10 value: 100/200 = 0,5, bluff 10 * 0,5 = 5
  //   pot 100, bet 50, 4 bluff:   150/50 = 3, value 4 * 3 = 12
  //   pot 60,  bet 40, 8 bluff:   100/40 = 2,5, value 8 * 2,5 = 20
  const spots = [
    { answer: '4', coefficient: '50 / 150 = 1/3', product: '12 × 1/3 = 4' },
    { answer: '4', coefficient: '25 / 100 = 0,25', product: '16 × 0,25 = 4' },
    { answer: '5', coefficient: '100 / 200 = 0,5', product: '10 × 0,5 = 5' },
    { answer: '12', coefficient: '150 / 50 = 3', product: '4 × 3 = 12' },
    { answer: '20', coefficient: '100 / 40 = 2,5', product: '8 × 2,5 = 20' },
  ]

  function drillAnswer() {
    return screen.getByRole('textbox', { name: /^Твой ответ, (bluff|value)$/ })
  }

  function drillStreak() {
    return within(section('.igor-inventory-drill'))
      .getByText('Серия')
      .closest('article')
      ?.querySelector('h3')?.textContent
  }

  async function goToSpot(user: User, from: number, to: number) {
    const options = [0, 1, 2, 3, 4].filter((index) => index !== from)

    vi.spyOn(Math, 'random').mockReturnValue((options.indexOf(to) + 0.5) / options.length)
    await user.click(screen.getByRole('button', { name: 'Новый спот' }))
  }

  it('starts with an empty answer, so nothing can be checked for free', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    expect(drillAnswer()).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Проверить' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Проверить' }))

    expect(screen.queryByLabelText('Решение value bluff')).toBeNull()
    expect(drillStreak()).toBe('0')
  })

  it('checks the value bluff drill and reveals the solution steps', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await user.type(drillAnswer(), '4')
    await user.click(screen.getByRole('button', { name: 'Проверить' }))

    const solution = screen.getByLabelText('Решение value bluff')
    expect(solution).toBeInTheDocument()
    expect(solution).toHaveTextContent(/50 \/ \(100 \+ 50\)/i)
    // 12 * 0,33 would be 3,96: the coefficient is shown as the exact 1/3 instead
    expect(solution).toHaveTextContent('12 × 1/3 = 4')
    expect(solution).not.toHaveTextContent('0,33')
    expect(screen.getByText('Попал')).toBeInTheDocument()
    expect(section('.quick-drill-result')).toHaveClass('success')
  })

  it('counts a spot once however often it is checked', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await user.type(drillAnswer(), '4')

    const check = screen.getByRole('button', { name: 'Проверить' })

    await user.click(check)
    await user.click(check)
    await user.click(check)

    expect(drillStreak()).toBe('1')
    expect(check).toBeDisabled()
    expect(drillAnswer()).toBeDisabled()
  })

  it('submits with Enter, once', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await user.type(drillAnswer(), '4{Enter}')

    expect(screen.getByText('Попал')).toBeInTheDocument()
    expect(drillStreak()).toBe('1')
  })

  // The field and the button lock once a spot is checked; the browser then drops the focus
  // on <body>, and a keyboard user loses their place.
  it('keeps the keyboard on «Новый спот» after the answer is checked with Enter', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await user.type(drillAnswer(), '4{Enter}')

    expect(screen.getByText('Попал')).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Новый спот' }))
  })

  it('keeps the keyboard on «Новый спот» after «Проверить» is pressed with the keyboard', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await user.type(drillAnswer(), '4')
    screen.getByRole('button', { name: 'Проверить' }).focus()
    await user.keyboard('{Enter}')

    expect(screen.getByText('Попал')).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Новый спот' }))
  })

  it('announces the verdict in a polite live region that is already on the page', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    const live = section('.igor-inventory-drill .quick-drill-live')

    expect(live).toHaveAttribute('aria-live', 'polite')
    expect(live).toBeEmptyDOMElement()

    await user.type(drillAnswer(), '4{Enter}')

    expect(section('.igor-inventory-drill .quick-drill-live')).toBe(live)
    expect(live).toContainElement(section('.quick-drill-result'))
    expect(live).toHaveTextContent('Попал')
    expect(live).toHaveTextContent('12 × 1/3 = 4')

    await goToSpot(user, 0, 1)

    expect(live).toBeEmptyDOMElement()
  })

  it('does not fill in the answer for the next spot', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    await user.type(drillAnswer(), '4')
    await user.click(screen.getByRole('button', { name: 'Проверить' }))
    await goToSpot(user, 0, 3)

    expect(drillAnswer()).toHaveValue('')
    expect(drillAnswer()).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Проверить' })).toBeDisabled()
    expect(screen.queryByText('Попал')).toBeNull()
  })

  it('calls an answer one combo off close, and one far off a miss', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<IgorMode displayMode="percent" />)

    await user.type(drillAnswer(), '5')
    await user.click(screen.getByRole('button', { name: 'Проверить' }))

    expect(screen.getByText('Близко')).toBeInTheDocument()
    expect(section('.quick-drill-result')).not.toHaveClass('success')
    expect(drillStreak()).toBe('0')

    unmount()
    render(<IgorMode displayMode="percent" />)

    await user.type(drillAnswer(), '20')
    await user.click(screen.getByRole('button', { name: 'Проверить' }))

    expect(screen.getByText('Мимо')).toBeInTheDocument()
    expect(screen.queryByText(/Мимо, но близко/)).toBeNull()
  })

  it('takes 4,4 as a hit and 4,6 as a near miss', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<IgorMode displayMode="percent" />)

    await user.type(drillAnswer(), '4,4')
    await user.click(screen.getByRole('button', { name: 'Проверить' }))
    expect(screen.getByText('Попал')).toBeInTheDocument()

    unmount()
    render(<IgorMode displayMode="percent" />)

    await user.type(drillAnswer(), '4,6')
    await user.click(screen.getByRole('button', { name: 'Проверить' }))
    expect(screen.getByText('Близко')).toBeInTheDocument()
  })

  it.each(spots.map((spot, index) => [index, spot] as const))(
    'prints steps that multiply out for spot %d',
    async (index, spot) => {
      const user = userEvent.setup()

      render(<IgorMode displayMode="percent" />)

      if (index !== 0) {
        await goToSpot(user, 0, index)
      }

      await user.type(drillAnswer(), spot.answer)
      await user.click(screen.getByRole('button', { name: 'Проверить' }))

      const solution = screen.getByLabelText('Решение value bluff')

      expect(solution).toHaveTextContent(`Коэффициент = ${spot.coefficient}`)
      expect(solution).toHaveTextContent(spot.product)
      expect(screen.getByText('Попал')).toBeInTheDocument()
    },
  )
})

describe('IgorMode ladder and line builder', () => {
  function ladderCells(label: string) {
    const row = within(section('#igor-ladder'))
      .getAllByRole('row')
      .find((candidate) => candidate.querySelector('td')?.textContent === label)

    if (row === undefined) {
      throw new Error(`ladder row ${label} is missing`)
    }

    return Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent)
  }

  // exact values for a bet of b pots: bluffs per value b / (1 + b), value per bluff (1 + b) / b
  it.each([
    ['50% банка', ['50% банка', '50', '25', '33', '67', '0,33', '3']],
    ['33% банка', ['33% банка', '33', '19,9', '25', '75', '0,25', '4,03']],
    ['66% банка', ['66% банка', '66', '28,4', '40', '60', '0,4', '2,52']],
    ['150% банка', ['150% банка', '150', '37,5', '60', '40', '0,6', '1,67']],
  ])('lists exact columns for the %s row', (label, cells) => {
    render(<IgorMode displayMode="percent" />)

    expect(ladderCells(label)).toEqual(cells)
  })

  it('grows the pot 14,53 times on the default line', () => {
    render(<IgorMode displayMode="percent" />)

    expect(screen.getByText('x14,53')).toBeInTheDocument()
  })

  it('says the investment assumes every street is called', () => {
    render(<IgorMode displayMode="percent" />)

    expect(section('#igor-line-builder')).toHaveTextContent(
      'Максимум: сумма всех ставок, если оппонент коллит каждую улицу.',
    )
    expect(
      within(section('#igor-line-builder')).getByRole('columnheader', {
        name: 'Фолдов нужно (одна ставка)',
      }),
    ).toBeInTheDocument()
    expect(
      within(section('#igor-line-builder')).getByRole('columnheader', {
        name: 'Bluff share (формула ривера)',
      }),
    ).toBeInTheDocument()
  })

  it('caps a street at 500% and says so', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    const flop = within(section('#igor-line-builder')).getByRole('textbox', {
      name: 'Флоп, % банка',
    })

    await user.click(flop)
    await user.clear(flop)
    await user.type(flop, '600')

    expect(screen.getByRole('status')).toHaveTextContent('Максимум 500 — в расчёте 500')
    // pot 40, flop 500%: bet 200, pot after the call 440
    expect(within(section('#igor-line-builder')).getAllByText('440').length).toBeGreaterThan(0)
  })

  it('shows a fractional street percent as typed', async () => {
    const user = userEvent.setup()

    render(<IgorMode displayMode="percent" />)

    const flop = within(section('#igor-line-builder')).getByRole('textbox', {
      name: 'Флоп, % банка',
    })

    await enter(user, flop, '33,5')

    expect(section('#igor-line-builder')).toHaveTextContent('33,5% банка')
    // pot 40 * 0,335 = 13,4
    expect(within(section('#igor-line-builder')).getAllByText('13,4 (33,5%)').length).toBe(1)
  })
})

describe('IgorMode wording', () => {
  it('uses one spelling for value and one name for the call equity', () => {
    render(<IgorMode displayMode="percent" />)

    expect(screen.getByRole('button', { name: 'Я знаю, сколько value' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '88 value' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '15 value' })).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('велью')
    expect(document.body).not.toHaveTextContent(/колл по шансам/i)
    expect(document.body).not.toHaveTextContent('Эквити без FE')
  })

  it('writes ё the way the rest of the app does', () => {
    render(<IgorMode displayMode="percent" />)

    for (const word of ['живет', 'мертвые', 'остается', 'идет с']) {
      expect(document.body).not.toHaveTextContent(word)
    }

    expect(document.body).toHaveTextContent('живёт')
    expect(document.body).toHaveTextContent('«мёртвые»')
  })
})
