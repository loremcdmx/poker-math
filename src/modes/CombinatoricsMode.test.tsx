import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { CombinatoricsMode } from './CombinatoricsMode'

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
    expect(screen.getByRole('slider', { name: 'Outs count' })).toHaveValue('9')
    expect(screen.getByText('FD + стрит-дро')).toBeInTheDocument()
  })

  it('writes the 4 and 2 rule error with a decimal comma', () => {
    render(<CombinatoricsMode displayMode="percent" />)

    // 9 outs. Flop: exact 378/1081 = 34,97%, the rule says 36%, so it is off by 1,03 points.
    // Turn: exact 9/46 = 19,57%, the rule says 18%, so it is off by 1,57 points.
    expect(screen.getByText(/с погрешностью ~1%/)).toBeInTheDocument()
    expect(screen.getByText(/с погрешностью ~1,6%/)).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/погрешностью ~\d\.\d/)
  })

  it('writes the outs drill error with a decimal comma and a single period', async () => {
    const user = userEvent.setup()

    render(<CombinatoricsMode displayMode="percent" />)

    const answer = screen.getByRole('textbox', { name: 'Outs equity drill guess' })

    await user.click(answer)
    await user.clear(answer)
    await user.type(answer, '30')
    await user.click(screen.getByRole('button', { name: 'Проверить' }))

    // 34,9676 - 30 = 4,9676
    const result = document.querySelector('.quick-drill-result')

    expect(result).toHaveTextContent('ошибка около 4,97 п.п. Быстрое правило даёт 36%.')
    expect(result).not.toHaveTextContent('п.п..')
  })

  it('checks the outs drill and reveals the solution steps', async () => {
    const user = userEvent.setup()

    render(<CombinatoricsMode displayMode="percent" />)

    await user.click(screen.getByRole('button', { name: 'Проверить' }))

    const solution = screen.getByLabelText('Решение по аутам')
    expect(solution).toBeInTheDocument()
    expect(solution).toHaveTextContent(/47 − 9/i)
    expect(solution).toHaveTextContent(/Equity = 1 − промах/i)
    expect(solution).toHaveTextContent(/35%/)
  })
})
