import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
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
