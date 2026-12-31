import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { IgorMode } from './IgorMode'

// Defaults of the persisted Igor inputs, written out by hand. They are also the storage
// contract: existing users keep their saved state only while these key names stay.
const DEFAULT_STORAGE = {
  'pokermath.igor.pot-mode': '"clean"',
  'pokermath.igor.known-mode': '"value"',
  'pokermath.igor.pot': '24',
  'pokermath.igor.bet': '19',
  'pokermath.igor.known-count': '88',
  'pokermath.igor.bluff-pot': '100',
  'pokermath.igor.bluff-bet': '50',
  'pokermath.igor.bluff-equity': '25',
  'pokermath.igor.raise-pot': '8',
  'pokermath.igor.raise-bet': '5',
  'pokermath.igor.raise-total': '23',
  'pokermath.igor.line-start-pot': '40',
  'pokermath.igor.line-flop-bet': '33',
  'pokermath.igor.line-turn-bet': '75',
  'pokermath.igor.line-river-bet': '125',
} as const

function seedStorage(values: Record<string, string>) {
  for (const [key, value] of Object.entries(values)) {
    window.localStorage.setItem(key, value)
  }
}

function getConverter() {
  const converter = document.getElementById('igor-converter')

  if (converter === null) {
    throw new Error('igor-converter section is missing')
  }

  return within(converter)
}

function getHeroMetrics() {
  const metrics = document.querySelector('.focus-metrics')

  if (metrics === null) {
    throw new Error('hero metrics are missing')
  }

  return metrics
}

function expectNoBrokenNumbers() {
  expect(document.body).not.toHaveTextContent('не число')
  expect(document.body).not.toHaveTextContent('NaN')
  expect(document.body).not.toHaveTextContent('Infinity')
}

describe('IgorMode persisted state', () => {
  it('writes the default inputs under the unchanged storage keys on a first visit', () => {
    render(<IgorMode displayMode="percent" />)

    const stored = Object.fromEntries(
      Array.from({ length: window.localStorage.length }, (_, index) => {
        const key = window.localStorage.key(index) as string
        return [key, window.localStorage.getItem(key)]
      }),
    )

    expect(stored).toEqual(DEFAULT_STORAGE)
  })

  it('restores saved inputs from the existing keys', () => {
    // Hand check, client pot 60 and bet 20: clean pot 60 - 20 = 40.
    // Call odds 20 / (40 + 20 + 20) = 25%, bluffs per value 20 / (40 + 20) = 0,33,
    // sizing 20 / 40 = 50% of the pot.
    seedStorage({
      'pokermath.igor.pot-mode': '"client"',
      'pokermath.igor.pot': '60',
      'pokermath.igor.bet': '20',
    })

    render(<IgorMode displayMode="percent" />)

    expect(getConverter().getByRole('textbox', { name: 'Банк в клиенте' })).toHaveValue('60')
    expect(getConverter().getByRole('textbox', { name: 'Ставка' })).toHaveValue('20')
    expect(getHeroMetrics()).toHaveTextContent('Эквити на колл25%')
    expect(getHeroMetrics()).toHaveTextContent('Блефов на 1 value0,33')
    expect(getHeroMetrics()).toHaveTextContent('Сайзинг50% банка')
    expect(window.localStorage.getItem('pokermath.igor.pot')).toBe('60')
  })

  it('keeps edited inputs after a reload', async () => {
    const user = userEvent.setup()
    const first = render(<IgorMode displayMode="percent" />)

    const pot = getConverter().getByRole('textbox', { name: 'Банк до ставки' })
    await user.clear(pot)
    await user.type(pot, '40')
    const bet = getConverter().getByRole('textbox', { name: 'Ставка' })
    await user.clear(bet)
    await user.type(bet, '20')
    await user.tab()

    expect(window.localStorage.getItem('pokermath.igor.pot')).toBe('40')
    expect(window.localStorage.getItem('pokermath.igor.bet')).toBe('20')

    first.unmount()
    render(<IgorMode displayMode="percent" />)

    expect(getConverter().getByRole('textbox', { name: 'Банк до ставки' })).toHaveValue('40')
    expect(getConverter().getByRole('textbox', { name: 'Ставка' })).toHaveValue('20')
    // Pot 40, bet 20: call odds 20 / 80 = 25%, sizing 20 / 40 = 50%.
    expect(getHeroMetrics()).toHaveTextContent('Эквити на колл25%')
    expect(getHeroMetrics()).toHaveTextContent('Сайзинг50% банка')
  })

  it.each([
    ['bet is text', 'pokermath.igor.bet', '"x"'],
    ['bet is null (how NaN is stored)', 'pokermath.igor.bet', 'null'],
    ['bet is below the field minimum', 'pokermath.igor.bet', '0'],
    ['bet is negative', 'pokermath.igor.bet', '-5'],
    ['pot is an object', 'pokermath.igor.pot', '{"a":1}'],
    ['pot is negative', 'pokermath.igor.pot', '-5'],
    ['pot overflows to Infinity', 'pokermath.igor.pot', '1e999'],
    ['pot is not JSON', 'pokermath.igor.pot', '{oops'],
  ])('falls back to the default pot and bet when the %s', (_label, key, stored) => {
    seedStorage({ [key]: stored })

    render(<IgorMode displayMode="percent" />)

    // Default pot 24, bet 19: call odds 19 / 62 = 30,6%, sizing 19 / 24 = 79,2%,
    // bluffs per value 19 / 43 = 0,44.
    expectNoBrokenNumbers()
    expect(getConverter().getByRole('textbox', { name: 'Банк до ставки' })).toHaveValue('24')
    expect(getConverter().getByRole('textbox', { name: 'Ставка' })).toHaveValue('19')
    expect(getHeroMetrics()).toHaveTextContent('Эквити на колл30,6%')
    expect(getHeroMetrics()).toHaveTextContent('Блефов на 1 value0,44')
    expect(getHeroMetrics()).toHaveTextContent('Сайзинг79,2% банка')
    // The bad value is replaced in storage, not rewritten on every load.
    expect(window.localStorage.getItem(key)).toBe(DEFAULT_STORAGE[key as keyof typeof DEFAULT_STORAGE])
  })

  it('falls back to the default modes when the stored modes are unknown', () => {
    seedStorage({
      'pokermath.igor.pot-mode': '"banana"',
      'pokermath.igor.known-mode': '5',
    })

    render(<IgorMode displayMode="percent" />)

    expect(screen.getByRole('button', { name: 'Чистый банк' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Режим клиента' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(getConverter().getByText('Сколько value')).toBeInTheDocument()
    expect(window.localStorage.getItem('pokermath.igor.pot-mode')).toBe('"clean"')
    expect(window.localStorage.getItem('pokermath.igor.known-mode')).toBe('"value"')
  })

  it('renders defaults and heals the storage when every stored value is garbage', () => {
    seedStorage(Object.fromEntries(Object.keys(DEFAULT_STORAGE).map((key) => [key, '"x"'])))

    render(<IgorMode displayMode="percent" />)

    expectNoBrokenNumbers()
    expect(getHeroMetrics()).toHaveTextContent('Сайзинг79,2% банка')

    const stored = Object.fromEntries(
      Object.keys(DEFAULT_STORAGE).map((key) => [key, window.localStorage.getItem(key)]),
    )

    expect(stored).toEqual(DEFAULT_STORAGE)
  })

  it('keeps the valid saved fields when only one stored field is corrupted', () => {
    seedStorage({
      'pokermath.igor.pot': '40',
      'pokermath.igor.bet': '"x"',
    })

    render(<IgorMode displayMode="percent" />)

    // Pot 40 survives, bet falls back to 19: sizing 19 / 40 = 47,5%.
    expect(getConverter().getByRole('textbox', { name: 'Банк до ставки' })).toHaveValue('40')
    expect(getConverter().getByRole('textbox', { name: 'Ставка' })).toHaveValue('19')
    expect(getHeroMetrics()).toHaveTextContent('Сайзинг47,5% банка')
  })

  it('restores chip-count sized amounts saved with the widened limit', () => {
    seedStorage({
      'pokermath.igor.pot': '900000000',
      'pokermath.igor.bet': '450000000',
    })

    render(<IgorMode displayMode="percent" />)

    // 450 000 000 into 900 000 000: 50%, call equity 450 / 1 800 = 25%
    expect(getConverter().getByRole('textbox', { name: 'Банк до ставки' })).toHaveValue('900000000')
    expect(getConverter().getByRole('textbox', { name: 'Ставка' })).toHaveValue('450000000')
    expect(getHeroMetrics()).toHaveTextContent('Эквити на колл25%')
    expect(getHeroMetrics()).toHaveTextContent('Сайзинг50% банка')
  })

  it('falls back to the default when a saved amount is above the limit', () => {
    seedStorage({ 'pokermath.igor.pot': '2000000000' })

    render(<IgorMode displayMode="percent" />)

    expect(getConverter().getByRole('textbox', { name: 'Банк до ставки' })).toHaveValue('24')
    expect(window.localStorage.getItem('pokermath.igor.pot')).toBe('24')
  })

  it('falls back to the default when a saved street bet is above the 500% cap of the line builder', () => {
    seedStorage({
      'pokermath.igor.line-flop-bet': '600',
      'pokermath.igor.line-turn-bet': '500',
    })

    render(<IgorMode displayMode="percent" />)

    const line = document.getElementById('igor-line-builder')

    if (line === null) {
      throw new Error('igor-line-builder section is missing')
    }

    expect(within(line).getByRole('textbox', { name: 'Флоп, % банка' })).toHaveValue('33')
    expect(within(line).getByRole('textbox', { name: 'Тёрн, % банка' })).toHaveValue('500')
    expect(window.localStorage.getItem('pokermath.igor.line-flop-bet')).toBe('33')
  })

  it('keeps a client pot that is not above the bet as it was saved and warns', () => {
    seedStorage({
      'pokermath.igor.pot-mode': '"client"',
      'pokermath.igor.pot': '10',
      'pokermath.igor.bet': '19',
    })

    render(<IgorMode displayMode="percent" />)

    expect(getConverter().getByRole('textbox', { name: 'Банк в клиенте' })).toHaveValue('10')
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(window.localStorage.getItem('pokermath.igor.pot')).toBe('10')
    expect(document.body).not.toHaveTextContent('NaN')
  })
})

