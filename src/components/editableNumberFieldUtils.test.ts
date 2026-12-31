import { describe, expect, it } from 'vitest'
import {
  describeCommaReading,
  interpretNumberInput,
  normalizeInputNumberDraft,
  parseInputNumber,
} from './editableNumberFieldUtils'

/**
 * What the number field does with a text typed one key at a time: every key appends one
 * character to the draft that is on screen, the draft is cleaned, and the last draft that was
 * a number is the value in use (a draft that is not a number leaves the value alone, and a
 * field left with such a draft goes back to it).
 */
function typeKeyByKey(text: string) {
  let draft = ''
  let used: number | null = null

  for (const key of text) {
    draft = normalizeInputNumberDraft(draft + key)

    const input = interpretNumberInput(draft)

    if (input.kind === 'number') {
      used = input.value
    }
  }

  return { draft, used }
}

describe('typing a number key by key', () => {
  // The same texts as in the pasted-number tests: what is typed must mean what is pasted.
  it.each([
    ['10,000.00', 10000],
    ['1,250.50', 1250.5],
    ['2.828,35', 2828.35],
    ['99,999.99', 99999.99],
    ['$1,250.50', 1250.5],
    ['4,341.72', 4341.72],
    ['1.250,50', 1250.5],
    ['12,345.6', 12345.6],
    ['1,000.5', 1000.5],
    ['1,000,000.5', 1000000.5],
    ['1.000.000,5', 1000000.5],
    ['123,456.78', 123456.78],
    ['-1,250.50', -1250.5],
    ['1,250.05', 1250.05],
    ['1,250.0', 1250],
    ['1,250.', 1250],
  ])('types "%s" as %d, the same as pasting it', (text, expected) => {
    expect(parseInputNumber(text)).toBe(expected)
    expect(typeKeyByKey(text).used).toBe(expected)
  })

  it('keeps a trailing separator when the thousands separator was folded away', () => {
    expect(normalizeInputNumberDraft('10,000.')).toBe('10000.')
    expect(normalizeInputNumberDraft('1.250,')).toBe('1250,')
    expect(normalizeInputNumberDraft('$1,250.')).toBe('1250.')
    expect(normalizeInputNumberDraft('-1,250.')).toBe('-1250.')
  })

  it('keeps the decimals exactly as they were typed, zeros included', () => {
    expect(normalizeInputNumberDraft('1,250.0')).toBe('1250.0')
    expect(normalizeInputNumberDraft('1,250.50')).toBe('1250.50')
    expect(normalizeInputNumberDraft('2.828,350')).toBe('2828,350')
    expect(normalizeInputNumberDraft('1,000,000')).toBe('1000000')
  })

  it('does not turn a very long grouped number into exponent notation', () => {
    const grouped = '1,000,000,000,000,000,000,000'

    expect(normalizeInputNumberDraft(grouped)).toBe('1000000000000000000000')
  })

  // Independent oracle: every text is built from the digits it is supposed to mean, so the
  // expected number never comes from the parser under test.
  it('types 6000 well-formed numbers, grouped and decorated, as the number they are built from', () => {
    let seed = 20261019
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t

      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]
    const digits = (count: number) =>
      Array.from({ length: count }, () => String(Math.floor(random() * 10))).join('')
    const failures: string[] = []
    let built = 0

    while (built < 6000) {
      const integerLength = 1 + Math.floor(random() * 9)
      const integer =
        integerLength === 1 && random() < 0.2
          ? '0'
          : String(1 + Math.floor(random() * 9)) + digits(integerLength - 1)
      const fractionLength = pick([0, 0, 1, 2, 2, 3, 4, 6])
      const hasDecimalSeparator = random() < 0.75
      const fraction = hasDecimalSeparator ? digits(fractionLength) : null
      const groupSeparator = pick(['', '', ',', '.', ' ', '\u00a0'])
      const decimalSeparator =
        groupSeparator === ',' ? '.' : groupSeparator === '.' ? ',' : pick([',', '.'])
      const groups: string[] = []

      for (let end = integer.length; end > 0; end -= 3) {
        groups.unshift(integer.slice(Math.max(0, end - 3), end))
      }

      // One lone "," or "." between digits is a decimal separator ("10,000" is ten), so a
      // thousands comma or dot is only unambiguous next to a decimal part or after two groups.
      if (
        (groupSeparator === ',' || groupSeparator === '.') &&
        fraction === null &&
        groups.length < 3
      ) {
        continue
      }

      const body =
        (groupSeparator === '' ? integer : groups.join(groupSeparator)) +
        (fraction === null ? '' : `${decimalSeparator}${fraction}`)
      const sign = pick(['', '', '-', '+'])
      const text = `${sign}${pick(['', '', '$', '€'])}${body}${pick(['', '', '%', ' ₽'])}`
      const expectedNumber = Number(`${integer}.${fraction === null || fraction === '' ? '0' : fraction}`)
      const expected = sign === '-' ? -expectedNumber : expectedNumber

      built += 1

      const pasted = parseInputNumber(text)
      const typed = typeKeyByKey(text).used

      if (pasted !== expected || typed !== expected) {
        failures.push(`${JSON.stringify(text)} expected ${expected}, pasted ${pasted}, typed ${typed}`)
      }
    }

    expect(failures.slice(0, 10)).toEqual([])
  })
})

describe('a text is read in linear time', () => {
  // A quadratic scan needs seconds for 100 000 characters; a linear one needs a few
  // milliseconds. The budget is wide enough for a loaded machine.
  const BUDGET_MS = 500
  const N = 100_000

  const hostile: Array<[string, string]> = [
    ['percent signs before a digit', '%'.repeat(N) + '5'],
    ['dollar signs between digits', '5' + '$'.repeat(N) + '5'],
    ['currency signs only', '$€£₽¥'.repeat(N / 5)],
    ['percent signs only', '%'.repeat(N)],
    ['percent signs after a sign', '-' + '%'.repeat(N) + '5'],
    ['spaces before a digit', ' '.repeat(N) + '5'],
    ['invisible marks before a digit', '\u200e'.repeat(N) + '5'],
    ['digits', '7'.repeat(N)],
    ['zeros', '0'.repeat(N) + '1'],
    ['separators', ',.'.repeat(N / 2)],
    ['comma groups', '1,'.repeat(N / 2)],
    ['thousands groups', '1' + ',000'.repeat(N / 4)],
    ['signs', '-'.repeat(N)],
  ]

  it.each(hostile)('reads %s within the time budget', (_name, text) => {
    for (const read of [interpretNumberInput, normalizeInputNumberDraft, parseInputNumber]) {
      const start = performance.now()

      read(text)

      expect(performance.now() - start).toBeLessThan(BUDGET_MS)
    }
  })

  it('still reads the decoration at the very end of a long text', () => {
    expect(parseInputNumber('5' + '%'.repeat(N))).toBe(5)
    expect(parseInputNumber('1 000' + '$'.repeat(N))).toBe(1000)
  })
})

describe('invisible marks in a text', () => {
  const marks: Array<[string, string]> = [
    ['left-to-right mark', '\u200e'],
    ['right-to-left mark', '\u200f'],
    ['zero-width space', '\u200b'],
    ['zero-width non-joiner', '\u200c'],
    ['zero-width joiner', '\u200d'],
    ['word joiner', '\u2060'],
    ['soft hyphen', '\u00ad'],
    ['Arabic letter mark', '\u061c'],
    ['left-to-right isolate', '\u2066'],
    ['right-to-left isolate', '\u2067'],
    ['first strong isolate', '\u2068'],
    ['pop directional isolate', '\u2069'],
    ['left-to-right embedding', '\u202a'],
    ['right-to-left override', '\u202e'],
    ['invisible times', '\u2062'],
    ['Mongolian vowel separator', '\u180e'],
    ['byte order mark', '\ufeff'],
  ]

  it.each(marks)('ignores a %s before, inside and after a number', (_name, mark) => {
    expect(interpretNumberInput(`${mark}12`)).toEqual({ kind: 'number', value: 12 })
    expect(interpretNumberInput(`12${mark}`)).toEqual({ kind: 'number', value: 12 })
    expect(interpretNumberInput(`1${mark}000`)).toEqual({ kind: 'number', value: 1000 })
    expect(interpretNumberInput(`${mark}-${mark}5${mark}%`)).toEqual({ kind: 'number', value: -5 })
    expect(interpretNumberInput(`${mark}1.000,5${mark}`)).toEqual({ kind: 'number', value: 1000.5 })
    expect(normalizeInputNumberDraft(`${mark}12${mark}`)).toBe('12')
    expect(normalizeInputNumberDraft(`1${mark}000,5`)).toBe('1000,5')
  })

  it('treats a text of nothing but invisible marks as an empty field', () => {
    expect(interpretNumberInput('\u200e')).toEqual({ kind: 'empty' })
    expect(interpretNumberInput(' \u200b\u200f ')).toEqual({ kind: 'empty' })
    expect(normalizeInputNumberDraft('\u200e\u200f')).toBe('')
  })

  it('still rejects a text that has a letter in it, with or without a mark', () => {
    expect(interpretNumberInput('\u200e12a')).toEqual({ kind: 'invalid' })
    expect(interpretNumberInput('1\u200b2a3')).toEqual({ kind: 'invalid' })
  })
})

describe('describeCommaReading', () => {
  it('names the comma when a comma was typed', () => {
    expect(describeCommaReading('12,500', 12.5, 12500)).toBe(
      '«12,500» прочитано как 12,5. Если это 12\u00a0500, впиши без запятой.',
    )
  })

  it('names the dot when a dot was typed', () => {
    expect(describeCommaReading('12.500', 12.5, 12500)).toBe(
      '«12.500» прочитано как 12,5. Если это 12\u00a0500, впиши без точки.',
    )
    expect(describeCommaReading('1.250', 1.25, 1250)).toContain('впиши без точки')
  })
})
