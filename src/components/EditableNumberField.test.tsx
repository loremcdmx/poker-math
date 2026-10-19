import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EditableNumberField } from './EditableNumberField'
import {
  interpretNumberInput,
  normalizeInputNumberDraft,
  parseInputNumber,
} from './editableNumberFieldUtils'

function EditableNumberFieldHarness() {
  const [value, setValue] = useState(140)

  return (
    <>
      <EditableNumberField
        ariaLabel="Test number field"
        label="Test number field"
        onValueChange={setValue}
        sanitizeMax={300}
        sanitizeMin={1}
        value={value}
      />
      <button
        onMouseDown={(event) => {
          event.preventDefault()
          setValue(100)
        }}
        type="button"
      >
        Set to 100
      </button>
    </>
  )
}

type FieldOptions = {
  initial?: number | null
  integer?: boolean
  max?: number
  min?: number
  onChange?: (value: number) => void
  step?: number
}

// A field plus a line that prints the number the calculation would use.
function Field({
  initial = 140,
  integer = false,
  max = 300,
  min = 1,
  onChange,
  step = 1,
}: FieldOptions) {
  const [value, setValue] = useState<number | null>(initial)

  return (
    <>
      <EditableNumberField
        integer={integer}
        label="Сумма"
        onValueChange={(next) => {
          onChange?.(next)
          setValue(next)
        }}
        sanitizeMax={max}
        sanitizeMin={min}
        step={step}
        value={value}
      />
      <p aria-label="used">{value === null ? 'empty' : String(value)}</p>
      <button type="button">elsewhere</button>
    </>
  )
}

function usedValue() {
  return screen.getByLabelText('used').textContent
}

describe('EditableNumberField', () => {
  it('syncs focused input when value changes externally', async () => {
    const user = userEvent.setup()

    render(<EditableNumberFieldHarness />)

    const input = screen.getByRole('textbox', { name: 'Test number field' })

    await user.click(input)
    await user.click(screen.getByRole('button', { name: 'Set to 100' }))

    expect(input).toHaveFocus()
    expect(input).toHaveValue('100')
  })

  it('parses comma decimals as numeric input', () => {
    expect(parseInputNumber('140,5')).toBe(140.5)
    expect(parseInputNumber('140.5')).toBe(140.5)
    expect(parseInputNumber('')).toBeNull()
  })

  it('drops leading zeros from integer drafts while preserving decimals', () => {
    expect(normalizeInputNumberDraft('050')).toBe('50')
    expect(normalizeInputNumberDraft('000')).toBe('0')
    expect(normalizeInputNumberDraft('005,5')).toBe('5,5')
    expect(normalizeInputNumberDraft('005.5')).toBe('5.5')
    expect(normalizeInputNumberDraft('0.5')).toBe('0.5')
  })

  it('removes leading zeros while typing into the input', async () => {
    const user = userEvent.setup()

    render(<EditableNumberFieldHarness />)

    const input = screen.getByRole('textbox', { name: 'Test number field' })

    await user.click(input)
    await user.clear(input)
    await user.type(input, '050')

    expect(input).toHaveValue('50')
  })
})

describe('parseInputNumber', () => {
  it.each([
    ['12 500', 12500],
    ['100\u00a0000', 100000],
    ['1\u202f000', 1000],
    ['50%', 50],
    ['$5', 5],
    ['€1 000,5', 1000.5],
    ['5 ₽', 5],
    ['1.000,50', 1000.5],
    ['1,000.50', 1000.5],
    ['1,000,000', 1000000],
    ['1.000.000', 1000000],
    ['-5', -5],
    ['+5', 5],
    ['\u22125', -5],
    ['5,', 5],
    [',5', 0.5],
    ['0,125', 0.125],
    ['0', 0],
  ])('reads "%s" as %d', (text, expected) => {
    expect(parseInputNumber(text)).toBe(expected)
  })

  it.each(['abc', '12abc', '0x10', '1e3', '1,2,3', '1.5.5', '1,0.5', '--5', '5-', '$$', ' '])(
    'rejects "%s"',
    (text) => {
      expect(parseInputNumber(text)).toBeNull()
    },
  )

  it('knows a lone sign or separator is a number still being typed', () => {
    for (const text of ['-', '+', '.', ',', '$', '%']) {
      expect(interpretNumberInput(text).kind).toBe('partial')
    }

    expect(interpretNumberInput('').kind).toBe('empty')
    expect(interpretNumberInput('   ').kind).toBe('empty')
  })

  it('reads "12,500" as a decimal comma and reports the thousands reading', () => {
    expect(interpretNumberInput('12,500')).toEqual({ asThousands: 12500, kind: 'number', value: 12.5 })
    expect(interpretNumberInput('1.250')).toEqual({ asThousands: 1250, kind: 'number', value: 1.25 })
    expect(interpretNumberInput('0,125')).toEqual({ kind: 'number', value: 0.125 })
    expect(interpretNumberInput('12,50')).toEqual({ kind: 'number', value: 12.5 })
  })
})

describe('normalizeInputNumberDraft cleaning', () => {
  it('strips spaces, currency signs and percent signs', () => {
    expect(normalizeInputNumberDraft('12 500')).toBe('12500')
    expect(normalizeInputNumberDraft('50%')).toBe('50')
    expect(normalizeInputNumberDraft('$5')).toBe('5')
    expect(normalizeInputNumberDraft(' 7 ')).toBe('7')
  })

  it('folds thousands separators into one plain number', () => {
    expect(normalizeInputNumberDraft('1.000,50')).toBe('1000,5')
    expect(normalizeInputNumberDraft('1,000,000')).toBe('1000000')
  })

  it('leaves text that is not a number as it was typed', () => {
    expect(normalizeInputNumberDraft('abc')).toBe('abc')
    expect(normalizeInputNumberDraft('12abc')).toBe('12abc')
    expect(normalizeInputNumberDraft('12,500')).toBe('12,500')
  })
})

describe('EditableNumberField input handling', () => {
  it('uses a number pasted in the format the app prints', async () => {
    const user = userEvent.setup()

    render(<Field max={1000000} />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.clear(input)
    await user.paste('12\u00a0500')

    expect(usedValue()).toBe('12500')
    expect(input).toHaveValue('12500')
  })

  it.each([
    ['100 000', '100000'],
    ['50%', '50'],
    ['$5', '5'],
    ['1.000,50', '1000.5'],
  ])('uses a pasted "%s" as %s', async (pasted, expected) => {
    const user = userEvent.setup()

    render(<Field max={1000000} min={0} />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.clear(input)
    await user.paste(pasted)

    expect(usedValue()).toBe(expected)
  })

  it('reads a pasted "12,500" as 12,5 and says so, since it may have meant 12 500', async () => {
    const user = userEvent.setup()

    render(<Field max={1000000} min={0} />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.clear(input)
    await user.paste('12,500')

    expect(usedValue()).toBe('12.5')
    expect(screen.getByRole('status')).toHaveTextContent('«12,500» прочитано как 12,5')
    expect(screen.getByRole('status')).toHaveTextContent('Если это 12 500, впиши без запятой')
  })

  it('says when it cut a number down to the maximum, as soon as it happens', async () => {
    const user = userEvent.setup()

    render(<Field />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.clear(input)
    await user.type(input, '1000')

    expect(usedValue()).toBe('300')
    expect(screen.getByRole('status')).toHaveTextContent('Максимум 300 — в расчёте 300')

    await user.tab()

    expect(input).toHaveValue('300')
  })

  it('says when it raised a number to the minimum', async () => {
    const user = userEvent.setup()

    render(<Field />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.clear(input)
    await user.type(input, '0')

    expect(usedValue()).toBe('1')
    expect(screen.getByRole('status')).toHaveTextContent('Минимум 1 — в расчёте 1')
  })

  it('removes the note again once the number is in range', async () => {
    const user = userEvent.setup()

    render(<Field />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.clear(input)
    await user.type(input, '1000')
    expect(screen.getByRole('status')).toBeInTheDocument()

    await user.clear(input)
    await user.type(input, '50')

    expect(screen.queryByRole('status')).toBeNull()
    expect(usedValue()).toBe('50')
  })

  it('rounds to whole numbers on request and says so', async () => {
    const user = userEvent.setup()

    render(<Field integer />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.clear(input)
    await user.type(input, '37,5')

    expect(usedValue()).toBe('38')
    expect(screen.getByRole('status')).toHaveTextContent('Только целые — в расчёте 38')

    await user.tab()

    expect(input).toHaveValue('38')
  })

  it('keeps the previous value and explains when the text is not a number', async () => {
    const user = userEvent.setup()

    render(<Field />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.clear(input)
    await user.type(input, '12abc')

    // "12" was a number and is in use; the "a" that follows is not, so nothing changes.
    expect(usedValue()).toBe('12')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('Не число, осталось 12')
  })

  it('does not call "-" or a lone comma an error while a number is being typed', async () => {
    const user = userEvent.setup()

    render(<Field min={-100} />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.clear(input)
    await user.type(input, '-')

    expect(screen.queryByRole('status')).toBeNull()
    expect(input).not.toHaveAttribute('aria-invalid')

    await user.type(input, '5')

    expect(usedValue()).toBe('-5')
  })

  it('puts the previous value back when an emptied field is left, and says so', async () => {
    const user = userEvent.setup()

    render(<Field initial={24} min={0.01} />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.clear(input)
    await user.tab()

    expect(input).toHaveValue('24')
    expect(usedValue()).toBe('24')
    expect(screen.getByRole('status')).toHaveTextContent('Поле было пустым, осталось 24')
  })

  it('puts the previous value back when text that is not a number is left', async () => {
    const user = userEvent.setup()

    render(<Field initial={24} />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.clear(input)
    await user.type(input, 'abc')
    await user.tab()

    expect(input).toHaveValue('24')
    expect(usedValue()).toBe('24')
    expect(screen.getByRole('status')).toHaveTextContent('«abc» — не число, осталось 24')
  })

  it('writes decimals with a comma once the field is left', async () => {
    const user = userEvent.setup()

    render(<Field min={0.01} />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.clear(input)
    await user.type(input, '1.5')
    await user.tab()

    expect(usedValue()).toBe('1.5')
    expect(input).toHaveValue('1,5')
  })

  it('does not change anything when a field is focused and left without typing', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    render(<Field initial={33.33} integer onChange={onChange} />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.tab()

    expect(onChange).not.toHaveBeenCalled()
    expect(usedValue()).toBe('33.33')
    expect(input).toHaveValue('33,33')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('commits on Enter without leaving the field', async () => {
    const user = userEvent.setup()

    render(<Field />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.clear(input)
    await user.type(input, '1000{Enter}')

    expect(input).toHaveFocus()
    expect(input).toHaveValue('300')
    expect(usedValue()).toBe('300')
  })

  it('stays in editing mode after Enter, so a decimal comma typed next is not swallowed', async () => {
    const user = userEvent.setup()

    render(<Field min={0.01} />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.clear(input)
    await user.type(input, '12{Enter}')
    await user.keyboard(',5')

    expect(usedValue()).toBe('12.5')
    expect(input).toHaveValue('12,5')
  })

  it('steps with the arrow keys and stops at the limits', async () => {
    const user = userEvent.setup()

    render(<Field initial={298} step={1} />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}')

    expect(usedValue()).toBe('300')

    await user.keyboard('{ArrowDown}')

    expect(usedValue()).toBe('299')
    expect(input).toHaveValue('299')
  })

  it('steps a whole-number field to a whole number, even from 33,33', async () => {
    const user = userEvent.setup()

    render(<Field initial={33.33} integer />)

    await user.click(screen.getByRole('textbox', { name: 'Сумма' }))
    await user.keyboard('{ArrowUp}')

    // 33,33 + 1 = 34,33, which a whole-number field uses as 34
    expect(usedValue()).toBe('34')

    await user.keyboard('{ArrowDown}{ArrowDown}')

    expect(usedValue()).toBe('32')
  })

  it('steps without float noise', async () => {
    const user = userEvent.setup()

    render(<Field initial={0.1} min={0.01} step={0.2} />)

    await user.click(screen.getByRole('textbox', { name: 'Сумма' }))
    await user.keyboard('{ArrowUp}')

    expect(usedValue()).toBe('0.3')
  })

  it('shows an empty field for a missing answer and keeps it empty when left alone', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    render(<Field initial={null} onChange={onChange} />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    expect(input).toHaveValue('')

    await user.click(input)
    await user.tab()

    expect(onChange).not.toHaveBeenCalled()
    expect(usedValue()).toBe('empty')
    expect(screen.queryByRole('status')).toBeNull()

    await user.click(input)
    await user.type(input, '43')

    expect(usedValue()).toBe('43')
  })

  it('does not accept typing while it is disabled', () => {
    render(
      <EditableNumberField label="Ответ" onValueChange={vi.fn()} value={null} disabled />,
    )

    expect(screen.getByRole('textbox', { name: 'Ответ' })).toBeDisabled()
  })

  it('keeps the label as the accessible name while a note is shown', async () => {
    const user = userEvent.setup()

    render(<Field />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    await user.click(input)
    await user.clear(input)
    await user.type(input, '1000')

    expect(screen.getByRole('textbox', { name: 'Сумма' })).toBe(input)
    expect(input).toHaveAccessibleDescription('Максимум 300 — в расчёте 300')
  })

  it('clears the note when the value is changed from outside', async () => {
    const user = userEvent.setup()

    render(<EditableNumberFieldHarness />)

    const input = screen.getByRole('textbox', { name: 'Test number field' })

    await user.click(input)
    await user.clear(input)
    await user.type(input, '1000')
    expect(screen.getByRole('status')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Set to 100' }))

    expect(screen.queryByRole('status')).toBeNull()
    expect(input).toHaveValue('100')
  })

  it('applies a change event that carries a number with a currency sign', () => {
    render(<Field min={0} />)

    const input = screen.getByRole('textbox', { name: 'Сумма' })

    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '$25' } })

    expect(usedValue()).toBe('25')
  })
})
