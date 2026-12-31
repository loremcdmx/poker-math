import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import indexHtml from '../index.html?raw'
import App from './App'

describe('App', () => {
  it('applies the global display toggle across all modes', async () => {
    const user = userEvent.setup()

    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Дроби' }))

    expect(screen.getAllByText('1/2 банка').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('tab', { name: 'Комбинаторика' }))

    expect(screen.getByText(/Текущий диапазон/i)).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Режим Игоря' }))

    // 19/24 = 79,2% is close to 4/5 but not equal to it, so fraction mode marks it as approximate.
    expect(screen.getAllByText('≈ 4/5 банка').length).toBeGreaterThan(0)
    expect(screen.queryByText('4/5 банка')).toBeNull()
    expect(screen.queryByRole('tab', { name: 'Адвансд мод' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Advanced mode' })).toBeNull()
  })

  it('moves focus with arrow-key tab navigation', async () => {
    const user = userEvent.setup()

    render(<App />)

    const quickTab = screen.getByRole('tab', { name: 'Формулы шансов' })
    quickTab.focus()

    await user.keyboard('{ArrowRight}')

    const comboTab = screen.getByRole('tab', { name: 'Комбинаторика' })
    expect(comboTab).toHaveFocus()
    expect(comboTab).toHaveAttribute('aria-selected', 'true')

    await user.keyboard('{ArrowLeft}')

    expect(quickTab).toHaveFocus()
    expect(quickTab).toHaveAttribute('aria-selected', 'true')
  })

  it('explains the approximation sign only while fractions are shown', async () => {
    const user = userEvent.setup()

    render(<App />)

    expect(screen.queryByText(/ближайшая простая дробь/)).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Дроби' }))

    expect(screen.getByText(/ближайшая простая дробь, а не точное значение/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Проценты' }))

    expect(screen.queryByText(/ближайшая простая дробь/)).toBeNull()
  })

  it('names the page after the open mode', async () => {
    const user = userEvent.setup()

    render(<App />)

    expect(document.title).toBe('Формулы шансов — Poker Math')

    await user.click(screen.getByRole('tab', { name: 'Комбинаторика' }))
    expect(document.title).toBe('Комбинаторика — Poker Math')

    await user.click(screen.getByRole('tab', { name: 'Режим Игоря' }))
    expect(document.title).toBe('Режим Игоря — Poker Math')
  })

  it('keeps the Combinatorics range and board while another tab is open', async () => {
    const user = userEvent.setup()

    render(<App />)

    await user.click(screen.getByRole('tab', { name: 'Комбинаторика' }))
    await user.click(screen.getByRole('button', { name: 'Очистить' }))
    await user.click(screen.getByRole('button', { name: 'TT+' }))
    await user.click(screen.getByRole('button', { name: 'A♥' }))
    await user.click(screen.getByRole('button', { name: 'K♦' }))
    await user.click(screen.getByRole('button', { name: '7♣' }))

    expect(screen.getAllByText(/5 классов/).length).toBeGreaterThan(0)

    // Look at another tab and come back: the panel remounts, the work must still be there.
    await user.click(screen.getByRole('tab', { name: 'Формулы шансов' }))
    expect(screen.queryByRole('heading', { name: 'Готовые руки' })).toBeNull()
    await user.click(screen.getByRole('tab', { name: 'Комбинаторика' }))

    // TT+ is five classes and thirty combos; the board is still A♥ K♦ 7♣, not "пока пустой".
    expect(screen.getAllByText(/5 классов/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/25 классов/)).toBeNull()
    expect(screen.getByRole('button', { name: 'A♥ выбрано' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'K♦ выбрано' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '7♣ выбрано' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Готовые руки' })).toBeInTheDocument()
  })

  it('describes the page in Russian, like the page itself', () => {
    const description = /<meta\s+name="description"\s+content="([^"]*)"/.exec(indexHtml)?.[1] ?? ''

    expect(indexHtml).toContain('<html lang="ru">')
    expect(description).toMatch(/[А-Яа-яЁё]{4,}/)
    expect(description).not.toMatch(/calculator/i)
  })
})

function store(key: string, value: unknown) {
  window.localStorage.setItem(key, JSON.stringify(value))
}

describe('App persistence', () => {
  it('restores the open tab, the display mode and the bet size after a reload', async () => {
    const user = userEvent.setup()
    const first = render(<App />)

    await user.click(screen.getByRole('button', { name: 'Дроби' }))
    const bet = screen.getByRole('textbox', { name: 'Ставка, % банка' })
    await user.clear(bet)
    await user.type(bet, '75')
    await user.tab()
    await user.click(screen.getByRole('tab', { name: 'Комбинаторика' }))
    first.unmount()

    render(<App />)

    expect(screen.getByRole('tab', { name: 'Комбинаторика' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Дроби' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('tab', { name: 'Формулы шансов' }))

    expect(screen.getByRole('textbox', { name: 'Ставка, % банка' })).toHaveValue('75')
  })

  it('restores a saved range and board', () => {
    store('pokermath.app.mode', 'combinatorics')
    store('pokermath.combinatorics.cells', ['AA', 'KK'])
    store('pokermath.combinatorics.board', ['Ah', '', '', '', ''])

    render(<App />)

    // AA and KK are 6 combos each. The A of hearts on the board kills the 3 AA combos that
    // hold it, so 12 - 3 = 9 stay alive.
    expect(screen.getAllByText(/2 классов \/ 12 комбо/).length).toBeGreaterThan(0)
    expect(screen.getByText(/На борде сейчас/)).toHaveTextContent(
      /A♥, поэтому живыми остаются\s*9\s*комбо, а\s*3\s*уже умерли/,
    )
  })

  it('writes the range back when it is edited', async () => {
    const user = userEvent.setup()

    store('pokermath.app.mode', 'combinatorics')
    store('pokermath.combinatorics.cells', ['AA'])

    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Класс KK' }))

    expect(JSON.parse(window.localStorage.getItem('pokermath.combinatorics.cells') ?? 'null')).toEqual(
      ['AA', 'KK'],
    )
  })

  it.each([
    ['an unknown tab', 'pokermath.app.mode', 'advanced'],
    ['a non-string tab', 'pokermath.app.mode', 7],
    ['an unknown display mode', 'pokermath.app.display', 'decimal'],
    ['a bet of 0', 'pokermath.quick.bet', 0],
    ['a bet above 300', 'pokermath.quick.bet', 301],
    ['a bet that is text', 'pokermath.quick.bet', '50'],
  ])('ignores %s and starts from the defaults', (_name, key, value) => {
    store(key, value)

    render(<App />)

    expect(screen.getByRole('tab', { name: 'Формулы шансов' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Проценты' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('textbox', { name: 'Ставка, % банка' })).toHaveValue('50')
  })

  it.each([
    ['a class that does not exist', 'pokermath.combinatorics.cells', ['AA', 'ZZ']],
    ['the same class twice', 'pokermath.combinatorics.cells', ['AA', 'AA']],
    ['a range that is not a list', 'pokermath.combinatorics.cells', 'AA'],
    ['a card twice', 'pokermath.combinatorics.board', ['Ah', 'Ah', '', '', '']],
    ['a card that does not exist', 'pokermath.combinatorics.board', ['1h', '', '', '', '']],
    ['a board of four slots', 'pokermath.combinatorics.board', ['Ah', 'Kd', '7c', '2s']],
  ])('ignores %s and starts from the default range and board', (_name, key, value) => {
    store('pokermath.app.mode', 'combinatorics')
    store(key, value)

    render(<App />)

    // The default range is broadways: 5 pairs (30 combos), 10 suited (40), 10 offsuit (120).
    expect(screen.getAllByText(/25 классов \/ 190 комбо/).length).toBeGreaterThan(0)
    expect(screen.getByText(/Борд пока пустой/)).toBeInTheDocument()
  })
})

describe('App accessibility', () => {
  it('has one main landmark in every tab and names the tab controls in Russian', async () => {
    const user = userEvent.setup()

    render(<App />)

    expect(screen.getByRole('tablist', { name: 'Режим приложения' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Показ чисел' })).toBeInTheDocument()

    for (const tab of ['Формулы шансов', 'Комбинаторика', 'Режим Игоря']) {
      await user.click(screen.getByRole('tab', { name: tab }))

      expect(screen.getAllByRole('main')).toHaveLength(1)
      // The panel with the drill, the mnemonic and the table is inside the landmark.
      expect(within(screen.getByRole('main')).getByRole('tabpanel')).toBeInTheDocument()
    }
  })

  it('points aria-controls only at a panel that exists', async () => {
    const user = userEvent.setup()

    render(<App />)

    for (const tab of ['Формулы шансов', 'Комбинаторика', 'Режим Игоря']) {
      await user.click(screen.getByRole('tab', { name: tab }))

      for (const candidate of screen.getAllByRole('tab')) {
        const controls = candidate.getAttribute('aria-controls')

        if (candidate.getAttribute('aria-selected') === 'true') {
          expect(controls).not.toBeNull()
          expect(document.getElementById(controls ?? '')).toHaveAttribute('role', 'tabpanel')
        } else {
          expect(controls).toBeNull()
        }
      }
    }
  })

  it('jumps to the first and last tab with Home and End', async () => {
    const user = userEvent.setup()

    render(<App />)

    screen.getByRole('tab', { name: 'Формулы шансов' }).focus()

    await user.keyboard('{End}')

    expect(screen.getByRole('tab', { name: 'Режим Игоря' })).toHaveFocus()
    expect(screen.getByRole('tab', { name: 'Режим Игоря' })).toHaveAttribute(
      'aria-selected',
      'true',
    )

    await user.keyboard('{Home}')

    expect(screen.getByRole('tab', { name: 'Формулы шансов' })).toHaveFocus()
    expect(screen.getByRole('tab', { name: 'Формулы шансов' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })

  it('gives no control an English accessible name on a Russian page', async () => {
    const user = userEvent.setup()

    render(<App />)

    for (const tab of ['Формулы шансов', 'Комбинаторика', 'Режим Игоря']) {
      await user.click(screen.getByRole('tab', { name: tab }))

      const names = Array.from(document.querySelectorAll('[aria-label]')).map((node) =>
        node.getAttribute('aria-label'),
      )

      expect(names.length).toBeGreaterThan(3)
      // Four or more Latin letters in a row is an English word ("Toggle", "slider"). Poker
      // labels such as AKs, 72o or A♥ are shorter and stay.
      expect(names.filter((name) => /[A-Za-z]{4,}/.test(name ?? ''))).toEqual([])
    }
  })

  it('names Quick fields after their visible labels and exposes the chosen preset', () => {
    render(<App />)

    expect(screen.getByRole('textbox', { name: 'Ставка, % банка' })).toBeInTheDocument()

    const slider = screen.getByRole('slider', { name: 'Размер ставки, % банка' })

    expect(slider).toHaveAttribute('aria-valuetext', '50% банка')

    fireEvent.change(slider, { target: { value: '120' } })

    expect(slider).toHaveAttribute('aria-valuetext', '120% банка')
    expect(screen.queryByRole('button', { name: /банка/, pressed: true })).toBeNull()

    fireEvent.change(slider, { target: { value: '100' } })

    expect(screen.getByRole('button', { name: /^100% банка/, pressed: true })).toBeInTheDocument()
  })

  it('says the outs in Russian and exposes the chosen outs preset', async () => {
    const user = userEvent.setup()

    render(<App />)
    await user.click(screen.getByRole('tab', { name: 'Комбинаторика' }))

    const slider = screen.getByRole('slider', { name: 'Ауты' })

    // 1 аут, 2-4 аута, 5-20 аутов (11-14 are "аутов" too).
    const spoken: Array<[string, string]> = [
      ['1', '1 аут'],
      ['2', '2 аута'],
      ['4', '4 аута'],
      ['5', '5 аутов'],
      ['11', '11 аутов'],
      ['12', '12 аутов'],
      ['20', '20 аутов'],
    ]

    for (const [value, text] of spoken) {
      fireEvent.change(slider, { target: { value } })
      expect(slider).toHaveAttribute('aria-valuetext', text)
    }

    fireEvent.change(slider, { target: { value: '4' } })

    expect(screen.getByRole('button', { name: /^Гатшот/, pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Флеш-дро/, pressed: false })).toBeInTheDocument()
  })

  it('offers the range grid as a labelled group of toggles, not as an empty ARIA grid', async () => {
    const user = userEvent.setup()

    render(<App />)
    await user.click(screen.getByRole('tab', { name: 'Комбинаторика' }))

    const grid = screen.getByRole('group', { name: 'Сетка префлоп-диапазона' })

    expect(screen.queryByRole('grid')).toBeNull()
    expect(within(grid).getAllByRole('button')).toHaveLength(169)
    expect(within(grid).getByRole('button', { name: 'Класс AKs' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(within(grid).getByRole('button', { name: 'Класс 72o' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('tells the two Igor fields with the same label apart by their section', async () => {
    const user = userEvent.setup()

    render(<App />)
    await user.click(screen.getByRole('tab', { name: 'Режим Игоря' }))

    const potFields = screen.getAllByRole('textbox', { name: 'Банк до ставки' })

    expect(potFields).toHaveLength(2)

    const sections = potFields.map((field) =>
      field.closest('[role="group"][aria-labelledby]')?.getAttribute('aria-labelledby'),
    )

    expect(sections).toEqual(['igor-converter-title', 'igor-raises-title'])
    expect(document.getElementById('igor-converter-title')).toHaveTextContent(
      'Знаю value или bluff',
    )
    expect(document.getElementById('igor-raises-title')).toHaveTextContent('Сколько фолдов нужен рейзу')
  })
})

describe('App when the browser blocks site data', () => {
  const original = Object.getOwnPropertyDescriptor(window, 'localStorage')

  afterEach(() => {
    if (original === undefined) {
      Reflect.deleteProperty(window, 'localStorage')
    } else {
      Object.defineProperty(window, 'localStorage', original)
    }
  })

  function blockSiteData() {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException(
          "Failed to read the 'localStorage' property from 'Window': Access is denied for this document.",
          'SecurityError',
        )
      },
    })
  }

  it('starts with the defaults and keeps all three tabs working in memory', async () => {
    blockSiteData()

    const user = userEvent.setup()

    render(<App />)

    expect(screen.getByRole('tab', { name: 'Формулы шансов' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Проценты' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Дроби' }))
    expect(screen.getAllByText('1/2 банка').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('tab', { name: 'Комбинаторика' }))
    expect(screen.getByText(/Текущий диапазон/i)).toBeInTheDocument()

    // The range is kept in the App root, so it survives a tab switch in memory.
    const grid = screen.getByRole('group', { name: 'Сетка префлоп-диапазона' })
    const aks = within(grid).getByRole('button', { name: 'Класс AKs' })

    expect(aks).toHaveAttribute('aria-pressed', 'true')
    await user.click(aks)
    expect(aks).toHaveAttribute('aria-pressed', 'false')

    await user.click(screen.getByRole('tab', { name: 'Режим Игоря' }))
    expect(screen.getAllByRole('textbox', { name: 'Банк до ставки' })).toHaveLength(2)

    const pot = screen.getAllByRole('textbox', { name: 'Банк до ставки' })[0]

    await user.click(pot)
    await user.clear(pot)
    await user.type(pot, '30')
    await user.tab()
    expect(pot).toHaveValue('30')

    await user.click(screen.getByRole('tab', { name: 'Комбинаторика' }))
    expect(
      within(screen.getByRole('group', { name: 'Сетка префлоп-диапазона' })).getByRole('button', {
        name: 'Класс AKs',
      }),
    ).toHaveAttribute('aria-pressed', 'false')

    await user.click(screen.getByRole('tab', { name: 'Формулы шансов' }))
    expect(screen.getByRole('tab', { name: 'Формулы шансов' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })
})
