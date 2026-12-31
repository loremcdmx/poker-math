import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CombinatoricsMode } from './CombinatoricsMode'

afterEach(() => {
  vi.restoreAllMocks()
})

async function pickBoard(user: ReturnType<typeof userEvent.setup>, cards: string[]) {
  for (const card of cards) {
    await user.click(screen.getByRole('button', { name: card }))
  }
}

/** The breakdown group (heading + rows) under a given heading, as text. */
function groupText(heading: string) {
  const title = screen.getByRole('heading', { name: heading })

  return title.parentElement?.textContent ?? ''
}

describe('CombinatoricsMode', () => {
  it('lets the user apply presets and enables postflop analysis once a flop is set', async () => {
    const user = userEvent.setup()

    render(<CombinatoricsMode displayMode="percent" />)

    await user.click(screen.getByRole('button', { name: 'Очистить' }))
    expect(screen.getAllByText(/0 классов/).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'TT+' }))
    expect(screen.getAllByText(/5 классов/).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'A♥' }))
    await user.click(screen.getByRole('button', { name: 'K♦' }))
    await user.click(screen.getByRole('button', { name: '7♣' }))

    expect(screen.getByRole('heading', { name: 'Готовые руки' })).toBeInTheDocument()
  })

  it('picks cards via the grid and tolerates re-clicks to remove them', async () => {
    const user = userEvent.setup()

    render(<CombinatoricsMode displayMode="percent" />)

    const aceHearts = screen.getByRole('button', { name: 'A♥' })
    await user.click(aceHearts)

    expect(screen.getByRole('button', { name: 'A♥ выбрано' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'A♥ выбрано' }))

    expect(screen.getByRole('button', { name: 'A♥' })).toBeInTheDocument()
  })

  it('renders the outs widget in fraction mode', () => {
    render(<CombinatoricsMode displayMode="fraction" />)

    expect(screen.getByRole('heading', { name: 'Правило 4 и 2 в деле' })).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: 'Ауты' })).toHaveValue('9')
    expect(screen.getByText('FD + стрит-дро')).toBeInTheDocument()
  })

  describe('range breakdown', () => {
    it('shows an empty-board header that reads as a sentence', () => {
      render(<CombinatoricsMode displayMode="percent" />)

      const subtitle = document.querySelector('.focus-subtitle')

      expect(subtitle).toHaveTextContent('Борд пока пустой, поэтому живы все 190 комбо')
      expect(subtitle).not.toHaveTextContent('На борде сейчас борд пока пустой')
    })

    it('has no hand of its own on a paired flop: 364 empty hands of 1 176, no board-only pair', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.click(screen.getByRole('button', { name: 'Все руки' }))
      await pickBoard(user, ['9♥', '9♦', '4♣'])

      const made = groupText('Готовые руки')

      // 198 / 1176 = 16,8%, 88 / 1176 = 7,5%: shares of ALL live combos, hand-counted in
      // combinatorics.test.ts. The old panel listed 880 board-only pairs here.
      expect(made).toContain('Две пары198 комбо · 16,8%')
      expect(made).toContain('Трипс / сет88 комбо · 7,5%')
      expect(made).not.toContain('Одна пара')
      expect(groupText('Пустые руки')).toContain('364 комбо · 31%')
      expect(groupText('Пустые руки')).toContain('Без своей пары, без дро и без бекдоров')
      expect(screen.queryByText(/пустых рук нет/)).toBeNull()
    })

    it('shows 576 empty hands, not none, on a paired river', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.click(screen.getByRole('button', { name: 'Все руки' }))
      await pickBoard(user, ['K♥', 'K♦', '8♣', '5♠', '2♦'])

      // 576 / 1081 = 53,3%
      expect(groupText('Пустые руки')).toContain('576 комбо · 53,3%')
      expect(groupText('Готовые руки')).not.toContain('Одна пара')
    })

    it('divides every row by the live combos, not by the made hands only', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      // The default broadways range on A-K-7: 153 live combos, 90 of them a pair.
      await pickBoard(user, ['A♥', 'K♦', '7♣'])

      expect(groupText('Готовые руки')).toContain('Одна пара90 комбо · 58,8%')
      expect(groupText('Дро')).toContain('Гатшот48 комбо · 31,4%')
      // 106 / 153 = 69,3%: the combos that need both runners (independent every-runout oracle).
      expect(groupText('Бекдоры')).toContain('Бекдор-стрит106 комбо · 69,3%')
      // 90 / 153 = 58,8%; the old panel printed 90 / 105 = 85,7%.
      expect(document.body).not.toHaveTextContent('85,7%')
    })

    it('says in the section note which convention and which base the shares use', () => {
      render(<CombinatoricsMode displayMode="percent" />)

      const note = document.querySelector('#combo-categories .table-note')

      expect(note).toHaveTextContent('Все доли считаются от живых комбо')
      expect(note).toHaveTextContent('только если в них участвуют карты из руки')
      expect(note).toHaveTextContent('Дро и бекдоры могут пересекаться')
      expect(note).toHaveTextContent('больше 100%')
    })

    it('puts the hands that only play a board straight under "Играет борд", not under empty hands', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.click(screen.getByRole('button', { name: 'Все руки' }))
      await pickBoard(user, ['5♥', '6♦', '7♣', '8♠', '9♥'])

      // 178 combos hold a ten and improve the straight; 903 / 1081 = 83,5% play the board.
      expect(groupText('Готовые руки')).toContain('Стрит178 комбо · 16,5%')
      expect(groupText('Играет борд')).toContain('Стрит на борде')
      expect(groupText('Играет борд')).toContain('903 комбо · 83,5%')
      expect(screen.getByText(/пустых рук нет/)).toBeInTheDocument()
    })

    it('says the range is empty instead of "every combo connected"', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.click(screen.getByRole('button', { name: 'Очистить' }))
      await pickBoard(user, ['K♥', '7♦', '2♣'])

      expect(screen.getByRole('heading', { name: 'Диапазон пуст' })).toBeInTheDocument()
      expect(screen.queryByText(/пустых рук нет/)).toBeNull()
      expect(document.querySelector('.focus-subtitle')).toHaveTextContent('Диапазон пуст')
    })

    it('says the board blocks the whole range when every combo is dead', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.click(screen.getByRole('button', { name: 'Очистить' }))
      await user.click(screen.getByRole('button', { name: 'Класс AA' }))
      await pickBoard(user, ['A♥', 'A♦', 'A♣'])

      expect(screen.getByRole('heading', { name: 'Весь диапазон заблокирован бордом' })).toBeInTheDocument()
    })

    it('says no combo has a hand of its own when none has, and lists the whole range as empty', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.click(screen.getByRole('button', { name: 'Очистить' }))
      await user.click(screen.getByRole('button', { name: 'Класс 72o' }))
      await pickBoard(user, ['A♥', 'K♦', 'Q♣'])

      expect(groupText('Готовые руки')).toContain('Ни одно комбо не собрало')
      expect(groupText('Пустые руки')).toContain('12 комбо · 100%')
      expect(groupText('Бекдоры')).toContain('бекдоры не выделены')
    })

    it('shows no backdoor straight for a hand whose only hole card repeats a board rank (NEW-1)', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.click(screen.getByRole('button', { name: 'Очистить' }))
      await user.click(screen.getByRole('button', { name: 'Класс T2o' }))
      await pickBoard(user, ['9♥', 'T♦', 'J♣'])

      // The T only pairs the board's T; the old panel printed "Бекдор-стрит 9 комбо · 100%".
      expect(groupText('Готовые руки')).toContain('Одна пара9 комбо · 100%')
      expect(groupText('Бекдоры')).toContain('бекдоры не выделены')
      expect(groupText('Бекдоры')).not.toContain('Бекдор-стрит')
    })

    it('counts the backdoor straight of the whole range by what the hole cards add (NEW-1)', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.click(screen.getByRole('button', { name: 'Все руки' }))
      await pickBoard(user, ['9♥', 'T♦', 'J♣'])

      // 138 of 1176 (11,7%): the combos that need BOTH runners for a straight the hole cards
      // take part in. The first fix printed 1008 (85,7%), the second 722 (61,4%). Counted from
      // every real two-card runout by an independent oracle; see combinatorics.test.ts.
      expect(groupText('Бекдоры')).toContain('Бекдор-стрит138 комбо · 11,7%')
      expect(groupText('Пустые руки')).toContain('130 комбо · 11,1%')
    })

    it('says in the river note where a board-played hand goes, not only to the empty hands (NEW-3)', () => {
      render(<CombinatoricsMode displayMode="percent" />)

      const note = document.querySelector('#combo-categories .table-note')

      expect(note).toHaveTextContent(
        'На ривере дро пропадают: всё, что не собрало свою руку, уходит в пустые руки, а если стрит, флеш, фулл-хаус или каре уже на борде, то в «Играет борд».',
      )
      expect(note).not.toHaveTextContent('ничьи')
      expect(note).toHaveTextContent('на самом борде никому не засчитываются')
    })

    it('does not say the hand adds nothing to a quads board, where a kicker could (NEW-3)', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.click(screen.getByRole('button', { name: 'Все руки' }))
      await pickBoard(user, ['K♥', 'K♦', 'K♠', 'K♣', '2♦'])

      // Every combo plays the quads; an ace beats the board's two as a kicker, which the
      // breakdown does not count.
      expect(groupText('Играет борд')).toContain('Каре на борде, кикер не учитывается')
      expect(groupText('Играет борд')).not.toContain('ничего не добавляют')
    })

    it('keeps "ничего не добавляют" where the hole cards really cannot add (NEW-3)', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.click(screen.getByRole('button', { name: 'Все руки' }))
      await pickBoard(user, ['5♥', '6♦', '7♣', '8♠', '9♥'])

      expect(groupText('Играет борд')).toContain('Стрит на борде, карты из руки ничего не добавляют')
    })

    it('does not mention backdoors in the empty hands of a turn, which has none (NEW-3)', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.click(screen.getByRole('button', { name: 'Все руки' }))
      await pickBoard(user, ['A♥', 'K♦', '7♣', '2♠'])

      expect(groupText('Пустые руки')).toContain('Без своей пары и без дро')
      expect(groupText('Пустые руки')).not.toContain('бекдоров')
    })

    it('prints the quads row of a river as 1/1081, not 1/1 081, in fraction mode (NEW-4)', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="fraction" />)

      await user.click(screen.getByRole('button', { name: 'Все руки' }))
      await pickBoard(user, ['K♥', 'K♦', '8♣', '5♠', '2♦'])

      // One quads combo of 1081 live: the other two kings, K-s K-c.
      expect(groupText('Готовые руки')).toContain('Каре1 комбо · 1/1081')
      expect(document.body).not.toHaveTextContent(/1\/1[\s\u00a0]081/)
    })

    it('prints the quads row of a paired flop as 1/1176, not 1/1 176, in fraction mode (NEW-4)', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="fraction" />)

      await user.click(screen.getByRole('button', { name: 'Все руки' }))
      await pickBoard(user, ['9♥', '9♦', '4♣'])

      expect(groupText('Готовые руки')).toContain('Каре1 комбо · 1/1176')
      expect(document.body).not.toHaveTextContent(/1\/1[\s\u00a0]176/)
    })
  })

  describe('rule of 4 and 2', () => {
    // Exact flop equity is 1 - C(47 - o, 2) / C(47, 2) = 1 - (47 - o)(46 - o) / 2162, so the rule
    // x4 is off by more than two points from the first o where
    // |4 o x 2162 - 100 x (2162 - (47 - o)(46 - o))| > 2 x 2162. Turn: |2 o x 46 - 100 o| > 2 x 46.
    // Done in integers, with no code from the component.
    function firstOutsOverTwoPoints(errorPoints: (outs: number) => number) {
      for (let outs = 1; outs <= 20; outs += 1) {
        if (errorPoints(outs) > 2) {
          return outs
        }
      }

      throw new Error('never exceeds two points')
    }

    const flopFirstOver = firstOutsOverTwoPoints(
      (outs) => Math.abs(4 * outs * 2162 - 100 * (2162 - (47 - outs) * (46 - outs))) / 2162,
    )
    const turnFirstOver = firstOutsOverTwoPoints((outs) => Math.abs(2 * outs * 46 - 100 * outs) / 46)

    it('has an oracle that agrees with the hand-derived table', () => {
      expect(flopFirstOver).toBe(11)
      expect(turnFirstOver).toBe(12)
    })

    it('does not promise a plus or minus two percent accuracy it does not have', () => {
      render(<CombinatoricsMode displayMode="percent" />)

      const card = screen.getByText('Правило 4 и 2').closest('article')

      expect(card).toHaveTextContent(
        `В пределах 2 п.п. правило держится до ${flopFirstOver - 1} аутов на флопе и до ${turnFirstOver - 1} на тёрне`,
      )
      expect(document.body).not.toHaveTextContent('±2%')
      expect(document.body).not.toHaveTextContent('≥ 13 аутов')
      expect(document.querySelector('.outs-note')).toHaveTextContent(
        `до ${flopFirstOver - 1} аутов на флопе и до ${turnFirstOver - 1} на тёрне`,
      )
    })

    it('writes the rule error in points with a decimal comma', () => {
      render(<CombinatoricsMode displayMode="percent" />)

      // 9 outs. Flop: exact 378/1081 = 34,97%, the rule says 36%, so it is off by 1,03 points.
      // Turn: exact 9/46 = 19,57%, the rule says 18%, so it is off by 1,57 points.
      expect(screen.getByText(/с погрешностью ~1 п\.п\./)).toBeInTheDocument()
      expect(screen.getByText(/с погрешностью ~1,6 п\.п\./)).toBeInTheDocument()
      expect(document.body).not.toHaveTextContent(/погрешностью ~\d\.\d/)
      expect(document.body).not.toHaveTextContent(/погрешностью ~[\d,]+%/)
    })

    it('shows the correction for a draw bigger than eight outs next to the exact value', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.click(screen.getByRole('button', { name: /FD \+ стрит-дро/ }))

      const flop = screen.getByText('Флоп → ривер').closest('article')

      // 15 outs: exact 585/1081 = 54,1%, the rule says 60%, off by 5,9; the corrected rule is
      // 60 - 7 = 53%, off by 1,1.
      expect(flop).toHaveTextContent('≈ 60%')
      expect(flop).toHaveTextContent('Точно 54,1%')
      expect(flop).toHaveTextContent('с погрешностью ~5,9 п.п. (приближение завышает)')
      expect(flop).toHaveTextContent('4 × 15 − (15 − 8) = 53%, ошибка ~1,1 п.п.')
    })

    it('starts the correction at nine outs, where the plain rule begins to overshoot', () => {
      render(<CombinatoricsMode displayMode="percent" />)

      // 9 outs: 4 x 9 - 1 = 35 against the exact 34,97.
      expect(screen.getByText('Флоп → ривер').closest('article')).toHaveTextContent(
        '4 × 9 − (9 − 8) = 35%, без ошибки',
      )
    })

    it('shows no correction up to eight outs', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.click(screen.getByRole('button', { name: /^Стрит-дро/ }))

      expect(screen.getByText('Флоп → ривер').closest('article')).not.toHaveTextContent('С поправкой')
    })

    it('calls the third card what it shows: the equity to the river, with its assumption', () => {
      render(<CombinatoricsMode displayMode="percent" />)

      const card = screen.getByText('Твоя equity с флопа до ривера (две карты)').closest('article')

      expect(screen.queryByText('Pot odds, которые надо отбить')).toBeNull()
      // 9 outs: 378/1081 = 35%; one card only: 9/47 = 19,1%.
      expect(card).toHaveTextContent('35%')
      expect(card).toHaveTextContent('1/2 банка просит 25%')
      expect(card).toHaveTextContent('3/4 банка — 30%')
      expect(card).toHaveTextContent('только если за этот колл ты увидишь обе карты')
      expect(card).toHaveTextContent('олл-ин или чек-даун')
      expect(card).toHaveTextContent('9 / 47 = 19,1%')
      expect(document.querySelector('.outs-note')).toHaveTextContent('Все ауты считаются чистыми')
    })

    it('never labels a rounded fraction "Точно" in fraction mode', () => {
      render(<CombinatoricsMode displayMode="fraction" />)

      const slider = screen.getByRole('slider', { name: 'Ауты' })

      fireEvent.change(slider, { target: { value: '1' } })

      const flop = screen.getByText('Флоп → ривер').closest('article')
      const turn = screen.getByText('Тёрн → ривер').closest('article')

      // 1 out: exact flop equity is 46/1081 = 4,3%, which no simple fraction equals, so the
      // fraction after it carries the sign. The turn's 1/46 = 2,2% IS exactly 1/46, so it does not.
      // The old card printed "Точно 1/12" (8,3%) next to a 0,3% error line.
      expect(flop).toHaveTextContent(/Точно 4,3% \(≈ \d+\/\d+\)/)
      expect(turn).toHaveTextContent('Точно 2,2% (1/46)')
      expect(flop).toHaveTextContent('По правилу 4 × 1 = 4%')
      expect(turn).toHaveTextContent('По правилу 2 × 1 = 2%')
      expect(document.body).not.toHaveTextContent(/Точно ≈/)
      expect(document.body).not.toHaveTextContent(/Точно \d+\/\d+/)
      expect(document.body).not.toHaveTextContent('≈ ≈')
      expect(document.body).not.toHaveTextContent('Точно 1/12')
    })

    it('puts one approximation sign in front of the rule headline, never two', () => {
      render(<CombinatoricsMode displayMode="fraction" />)

      // 9 outs: the rule says 36%, which is no simple fraction, so formatShare already adds the sign.
      const headings = ['Флоп → ривер', 'Тёрн → ривер'].map(
        (label) => screen.getByText(label).closest('article')?.querySelector('h3')?.textContent,
      )

      for (const heading of headings) {
        expect(heading).toMatch(/^≈ \d+\/\d+$/)
      }
    })

    it('writes one sign in the one-card threshold of fraction mode: "≈", never "= ≈"', () => {
      render(<CombinatoricsMode displayMode="fraction" />)

      const card = screen.getByText('Твоя equity с флопа до ривера (две карты)').closest('article')

      // 9 / 47 = 19,1% is no simple fraction.
      expect(card).toHaveTextContent(/9 \/ 47 ≈ \d+\/\d+/)
      expect(card).not.toHaveTextContent('= ≈')
    })

    it('marks the call threshold as an approximation in fraction mode', () => {
      render(<CombinatoricsMode displayMode="fraction" />)

      const card = screen.getByText('Твоя equity с флопа до ривера (две карты)').closest('article')

      // 35% is not a simple fraction: 4/11 is 36,4%, so it carries the sign.
      expect(within(card as HTMLElement).getByRole('heading', { level: 3 })).toHaveTextContent('≈ 4/11')
    })
  })

  describe('outs drill', () => {
    function guessField() {
      return screen.getByRole('textbox', { name: 'Твой ответ, %' })
    }

    /** The number in the "Серия" card (not its explanation, which has digits of its own). */
    function streak() {
      return Number(screen.getByText('Серия').closest('article')?.querySelector('h3')?.textContent)
    }

    it('starts with an empty answer and does not let an empty answer be checked', () => {
      render(<CombinatoricsMode displayMode="percent" />)

      expect(guessField()).toHaveValue('')
      expect(screen.getByRole('button', { name: 'Проверить' })).toBeDisabled()
      expect(document.querySelector('.quick-drill-result')).toBeNull()
    })

    it('writes the outs drill error with a decimal comma and a single period', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.click(guessField())
      await user.clear(guessField())
      await user.type(guessField(), '30')
      await user.click(screen.getByRole('button', { name: 'Проверить' }))

      // 34,9676 - 30 = 4,9676
      const result = document.querySelector('.quick-drill-result')

      expect(result).toHaveTextContent('ошибка около 4,97 п.п. Быстрое правило даёт 36%.')
      expect(result).not.toHaveTextContent('п.п..')
    })

    it('scores a spot once: pressing Проверить again cannot grow the streak', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.type(guessField(), '35')
      await user.click(screen.getByRole('button', { name: 'Проверить' }))

      expect(streak()).toBe(1)
      expect(document.querySelector('.quick-drill-result')).toHaveTextContent('Попал')

      const again = screen.getByRole('button', { name: 'Проверить' })

      expect(again).toBeDisabled()
      await user.click(again)
      await user.click(again)
      expect(streak()).toBe(1)
      // The answer cannot be edited after the check either.
      expect(guessField()).toBeDisabled()
    })

    // The field and the button lock once a spot is checked; the browser then drops the focus
    // on <body>, and a keyboard user loses their place.
    it('keeps the keyboard on «Новый спот» after the answer is checked with Enter', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.type(guessField(), '35{Enter}')

      expect(document.querySelector('.quick-drill-result')).toHaveTextContent('Попал')
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Новый спот' }))
    })

    it('keeps the keyboard on «Новый спот» after «Проверить» is pressed with the keyboard', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.type(guessField(), '35')
      screen.getByRole('button', { name: 'Проверить' }).focus()
      await user.keyboard('{Enter}')

      expect(document.querySelector('.quick-drill-result')).toHaveTextContent('Попал')
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Новый спот' }))
    })

    it('announces the verdict in a polite live region that is already on the page', async () => {
      const user = userEvent.setup()

      vi.spyOn(Math, 'random').mockReturnValue(0)
      render(<CombinatoricsMode displayMode="percent" />)

      const live = document.querySelector('.combo-outs-drill .quick-drill-live')

      expect(live).toHaveAttribute('aria-live', 'polite')
      expect(live).toBeEmptyDOMElement()

      await user.type(guessField(), '35{Enter}')

      expect(document.querySelector('.combo-outs-drill .quick-drill-live')).toBe(live)
      expect(live).toContainElement(document.querySelector<HTMLElement>('.quick-drill-result'))
      expect(live).toHaveTextContent('Попал')
      expect(live).toHaveTextContent('35%')

      await user.click(screen.getByRole('button', { name: 'Новый спот' }))

      expect(live).toBeEmptyDOMElement()
    })

    it('starts the next spot empty and scores it separately', async () => {
      const user = userEvent.setup()

      vi.spyOn(Math, 'random').mockReturnValue(0)
      render(<CombinatoricsMode displayMode="percent" />)

      await user.type(guessField(), '35')
      await user.click(screen.getByRole('button', { name: 'Проверить' }))
      await user.click(screen.getByRole('button', { name: 'Новый спот' }))

      // The first other spot is the turn gutshot: 4 outs, exact 4/46 = 8,7%.
      expect(screen.getByText('Гатшот на тёрне')).toBeInTheDocument()
      expect(guessField()).toHaveValue('')
      expect(guessField()).toBeEnabled()
      expect(document.querySelector('.quick-drill-result')).toBeNull()

      await user.type(guessField(), '9')
      await user.click(screen.getByRole('button', { name: 'Проверить' }))

      expect(streak()).toBe(2)
    })

    it('treats two points as the edge of a hit: 1,9 away hits, 2,5 away is only close', async () => {
      const user = userEvent.setup()

      // Exact 34,9676: 36,9 is 1,93 away, 37,5 is 2,53 away.
      const { unmount } = render(<CombinatoricsMode displayMode="percent" />)

      await user.type(guessField(), '36,9')
      await user.click(screen.getByRole('button', { name: 'Проверить' }))

      const hit = document.querySelector('.quick-drill-result')

      expect(hit).toHaveTextContent('Попал')
      expect(hit).toHaveClass('success')
      unmount()

      render(<CombinatoricsMode displayMode="percent" />)
      await user.type(guessField(), '37,5')
      await user.click(screen.getByRole('button', { name: 'Проверить' }))

      const near = document.querySelector('.quick-drill-result')

      expect(near).toHaveTextContent('Близко')
      expect(near).not.toHaveClass('success')
    })

    it('does not call a far miss "close"', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.type(guessField(), '95')
      await user.click(screen.getByRole('button', { name: 'Проверить' }))

      const result = document.querySelector('.quick-drill-result')

      expect(result).toHaveTextContent('Мимо')
      expect(result).not.toHaveTextContent('близко')
      expect(result).toHaveTextContent('ошибка около 60,03 п.п.')
      expect(streak()).toBe(0)
    })

    it('calls a miss of up to six points "Близко" and still resets the streak', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.type(guessField(), '35')
      await user.click(screen.getByRole('button', { name: 'Проверить' }))
      expect(streak()).toBe(1)

      vi.spyOn(Math, 'random').mockReturnValue(0.99)
      await user.click(screen.getByRole('button', { name: 'Новый спот' }))
      // The last other spot is the 15-out flop draw: exact 54,1%; 58 is 3,9 points off.
      expect(screen.getByText('Комбо-дро на флопе')).toBeInTheDocument()
      await user.type(guessField(), '58')
      await user.click(screen.getByRole('button', { name: 'Проверить' }))

      expect(document.querySelector('.quick-drill-result')).toHaveTextContent('Близко')
      expect(streak()).toBe(0)
    })

    it('warns, without spoiling, that the rule misses on the big draws', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      // Default spot: flop, 9 outs, the rule holds.
      expect(document.querySelector('.combo-outs-drill .igor-summary')).not.toHaveTextContent('заметно промахивается')

      vi.spyOn(Math, 'random').mockReturnValue(0.99)
      await user.click(screen.getByRole('button', { name: 'Новый спот' }))

      expect(document.querySelector('.combo-outs-drill .igor-summary')).toHaveTextContent(
        'правило здесь заметно промахивается',
      )
      // It does not give the number away.
      expect(document.querySelector('.combo-outs-drill .igor-summary')).not.toHaveTextContent('54')
    })

    it('offers no correction to apply on the turn, where only the flop has one (NEW-3)', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      // Math.random 0.5 picks the fourth other spot: the 12-out draw on the turn, exact 26,1%,
      // rule 24%, so the rule misses by more than two points.
      vi.spyOn(Math, 'random').mockReturnValue(0.5)
      await user.click(screen.getByRole('button', { name: 'Новый спот' }))

      const hint = document.querySelector('.combo-outs-drill .igor-summary')

      expect(screen.getByText('Сильное дро на тёрне')).toBeInTheDocument()
      expect(hint).toHaveTextContent('правило здесь заметно промахивается')
      expect(hint).not.toHaveTextContent('поправь его')
    })

    it('still asks to correct the rule on a big flop draw, where the page has the correction (NEW-3)', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      vi.spyOn(Math, 'random').mockReturnValue(0.99)
      await user.click(screen.getByRole('button', { name: 'Новый спот' }))

      expect(screen.getByText('Комбо-дро на флопе')).toBeInTheDocument()
      expect(document.querySelector('.combo-outs-drill .igor-summary')).toHaveTextContent('поправь его')
    })

    it('checks the outs drill and reveals true solution steps', async () => {
      const user = userEvent.setup()

      render(<CombinatoricsMode displayMode="percent" />)

      await user.type(guessField(), '35')
      await user.click(screen.getByRole('button', { name: 'Проверить' }))

      const solution = screen.getByLabelText('Решение по аутам')
      expect(solution).toBeInTheDocument()
      expect(solution).toHaveTextContent(/47 − 9/i)
      expect(solution).toHaveTextContent('(38 / 47) × (37 / 46)')
      expect(solution).toHaveTextContent(/Equity = 1 − промах/i)
      // 1 - (38 / 47) x (37 / 46) = 378 / 1081 = 34,97%: shown as 35%, so the sign is "≈".
      expect(solution).toHaveTextContent('Equity = 1 − промах ≈ 35%')
      expect(solution).not.toHaveTextContent('Equity = 1 − промах = 35%')
    })

    it('writes a rounded turn answer with "≈" too', async () => {
      const user = userEvent.setup()

      vi.spyOn(Math, 'random').mockReturnValue(0)
      render(<CombinatoricsMode displayMode="percent" />)

      await user.click(screen.getByRole('button', { name: 'Новый спот' }))
      await user.type(guessField(), '9')
      await user.click(screen.getByRole('button', { name: 'Проверить' }))

      // 4 / 46 = 8,6957%
      expect(screen.getByLabelText('Решение по аутам')).toHaveTextContent('4 / 46 ≈ 8,7%')
    })
  })
})
