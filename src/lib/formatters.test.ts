import { describe, expect, it } from 'vitest'
import {
  describeRatioAccuracy,
  formatBetLabel,
  formatDecimal,
  formatEquation,
  formatExactRatio,
  formatFraction,
  formatFractionOf,
  formatInteger,
  formatPercent,
  formatRatio,
  formatShare,
  formatSheetPercent,
  formatSheetRoundedPercent,
  pluralizeRu,
} from './formatters'

const NBSP = '\u00a0'

describe('formatRatio', () => {
  it('keeps already clean ratios intact', () => {
    expect(formatRatio(12, 7)).toBe('12:7')
    expect(formatRatio(3, 2)).toBe('3:2')
  })

  it('prints a whole-number pair as it is instead of squeezing it into a second fraction', () => {
    // 29:19 is the exact value:bluff for a 190% bet; the old second rounding turned it into
    // 3:2 while the accuracy note was still measured against 29:19.
    expect(formatRatio(29, 19)).toBe('29:19')
    expect(formatRatio(25, 17)).toBe(`25:17`)
    expect(formatRatio(1467, 967)).toBe(`1${NBSP}467:967`)
  })

  it('marks a pair that is itself an approximation', () => {
    expect(formatRatio(4, 1, true)).toBe('≈ 4:1')
    expect(formatRatio(18, 1, true)).toBe('≈ 18:1')
  })

  it('rounds a raw non-integer ratio to the nearest simple one and marks it', () => {
    expect(formatRatio(1.4667, 0.9667)).toBe('≈ 3:2')
    expect(formatRatio(3, 1.5)).toBe('2:1')
  })

  it('shows a dash for a ratio that cannot exist', () => {
    expect(formatRatio(0, 3)).toBe('—')
    expect(formatRatio(3, 0)).toBe('—')
    expect(formatRatio(Number.NaN, 1)).toBe('—')
    expect(formatRatio(Number.POSITIVE_INFINITY, 1)).toBe('—')
  })
})

describe('formatPercent', () => {
  it('rounds to a tenth with a decimal comma', () => {
    expect(formatPercent(0.5)).toBe('50%')
    expect(formatPercent(0.0333)).toBe('3,3%')
    expect(formatPercent(1 / 3)).toBe('33,3%')
    expect(formatPercent(0.6875)).toBe('68,8%')
    expect(formatPercent(1900)).toBe(`190${NBSP}000%`)
  })

  it('never prints a negative zero', () => {
    expect(formatPercent(-0)).toBe('0%')
    expect(formatPercent(-0.0004)).toBe('0%')
    expect(formatPercent(0)).toBe('0%')
  })

  it('shows a dash instead of NaN or Infinity', () => {
    expect(formatPercent(Number.NaN)).toBe('—')
    expect(formatPercent(Number.POSITIVE_INFINITY)).toBe('—')
  })
})

describe('formatDecimal, formatInteger and the sheet formatters', () => {
  it('uses the ru-RU separators', () => {
    expect(formatDecimal(2.5)).toBe('2,5')
    expect(formatDecimal(1234.5)).toBe(`1${NBSP}234,5`)
    expect(formatDecimal(0.125)).toBe('0,13')
    expect(formatInteger(1234.6)).toBe(`1${NBSP}235`)
    expect(formatSheetPercent(0.25)).toBe('25')
    expect(formatSheetRoundedPercent(1 / 3)).toBe('33')
  })

  it('never prints "-0"', () => {
    expect(formatDecimal(-0.001)).toBe('0')
    expect(formatInteger(-0.4)).toBe('0')
    expect(formatSheetPercent(-0.0001)).toBe('0')
    expect(formatSheetRoundedPercent(-0.001)).toBe('0')
    expect(formatDecimal(-1.5)).toBe('-1,5')
  })

  it('shows a dash instead of NaN or Infinity', () => {
    expect(formatDecimal(Number.NaN)).toBe('—')
    expect(formatInteger(Number.POSITIVE_INFINITY)).toBe('—')
    expect(formatSheetPercent(Number.NaN)).toBe('—')
    expect(formatSheetRoundedPercent(Number.NaN)).toBe('—')
  })
})

describe('formatShare', () => {
  it('prints the percent in percent mode', () => {
    expect(formatShare(0.25, 'percent')).toBe('25%')
    expect(formatShare(19 / 24, 'percent')).toBe('79,2%')
  })

  it('prints an exact value as a bare fraction in fraction mode', () => {
    expect(formatShare(0.5, 'fraction')).toBe('1/2')
    expect(formatShare(1 / 3, 'fraction')).toBe('1/3')
    expect(formatShare(0.25, 'fraction')).toBe('1/4')
    expect(formatShare(0.6, 'fraction')).toBe('3/5')
    expect(formatShare(1, 'fraction')).toBe('1')
    expect(formatShare(0, 'fraction')).toBe('0')
  })

  it('puts the approximation sign in front of every value that is not exactly that fraction', () => {
    // 19/24 = 79,17% is close to 4/5 = 80%, but not equal to it
    expect(formatShare(19 / 24, 'fraction')).toBe('≈ 4/5')
    // 37/137 = 27,0%: the nearest fraction with a denominator up to 10 is 2/7 = 28,6%
    expect(formatShare(37 / 137, 'fraction')).toBe('≈ 2/7')
    // 23/36 = 63,9%: 5/8 = 62,5%
    expect(formatShare(23 / 36, 'fraction')).toBe('≈ 5/8')
    // 5% fold equity: nothing near 20/21 on the small grid, the complement fraction is used
    expect(formatShare(20 / 21 + 0.0001, 'fraction')).toBe('≈ 20/21')
    expect(formatShare(0.0476, 'fraction')).toBe('≈ 1/21')
  })

  it('is not fooled by a 1% difference: 4,6% never becomes 1/12', () => {
    expect(formatShare(0.0435, 'fraction', 12)).toBe('≈ 1/23')
  })

  it('never offers a value that is only close as exact, at any denominator limit', () => {
    // exact equity of 9 outs on the flop is 756/2162 = 34,97%
    expect(formatShare(756 / 2162, 'fraction', 12).startsWith('≈')).toBe(true)
    expect(formatShare(756 / 2162, 'fraction', 12)).toBe('≈ 4/11')
  })

  it('shows a dash for NaN and Infinity instead of hanging', () => {
    expect(formatShare(Number.NaN, 'fraction')).toBe('—')
    expect(formatShare(Number.POSITIVE_INFINITY, 'fraction')).toBe('—')
    expect(formatShare(Number.NEGATIVE_INFINITY, 'fraction')).toBe('—')
    expect(formatShare(Number.NaN, 'percent')).toBe('—')
    expect(formatFraction(Number.NaN)).toBe('—')
  })
})

describe('a fraction with a denominator of a thousand or more (NEW-4)', () => {
  // The ru-RU integer format puts a no-break space in 1176, which turns "1/1176" into
  // "1/1 176", two numbers to the eye. Inside a fraction the digits stay together.
  it('prints 1/1176 and 1/1081 as one denominator, in fraction mode', () => {
    expect(formatShare(1 / 1176, 'fraction', 12)).toBe('1/1176')
    expect(formatShare(1 / 1081, 'fraction', 12)).toBe('1/1081')
    expect(formatShare(1 / 1000, 'fraction', 12)).toBe('1/1000')
    expect(formatFraction(1 / 1176, 12)).toBe('1/1176')
  })

  it('keeps numerator and denominator whole when both reach four digits', () => {
    expect(formatShare(1175 / 1176, 'fraction', 12)).toBe('1175/1176')
    expect(formatFractionOf({ numerator: 1175, denominator: 1176 }, true)).toBe('≈ 1175/1176')
    expect(formatFractionOf({ numerator: 1, denominator: 1176 }, false)).toBe('1/1176')
  })

  it('leaves no group separator inside any fraction, bet label or ratio', () => {
    const printed = [
      formatShare(1 / 1176, 'fraction', 12),
      formatShare(1 / 3000, 'fraction', 12),
      formatBetLabel(1 / 1500, 'fraction'),
      formatRatio(1.5, 1500),
    ]

    for (const text of printed) {
      expect(text).not.toContain(NBSP)
    }
    expect(formatBetLabel(1 / 1500, 'fraction')).toBe('1/1500 банка')
    expect(formatRatio(1.5, 1500)).toBe('1:1000')
  })

  it('still groups a whole number, which is not a fraction', () => {
    expect(formatFractionOf({ numerator: 1234, denominator: 1 }, false)).toBe(`1${NBSP}234`)
    expect(formatInteger(1176)).toBe(`1${NBSP}176`)
  })
})

describe('formatFractionOf', () => {
  it('prints a worked-out fraction, marked when it stands in for another value', () => {
    expect(formatFractionOf({ numerator: 3, denominator: 11 }, false)).toBe('3/11')
    expect(formatFractionOf({ numerator: 3, denominator: 11 }, true)).toBe('≈ 3/11')
    expect(formatFractionOf({ numerator: 2, denominator: 1 }, false)).toBe('2')
    expect(formatFractionOf({ numerator: Number.NaN, denominator: 1 }, false)).toBe('—')
  })
})

describe('formatBetLabel', () => {
  it('prints the percent of the pot in percent mode', () => {
    expect(formatBetLabel(0.5, 'percent')).toBe('50% банка')
    expect(formatBetLabel(1 / 3, 'percent')).toBe('33,3% банка')
    expect(formatBetLabel(2, 'percent')).toBe('200% банка')
  })

  it('counts whole pots with the right Russian form in fraction mode', () => {
    expect(formatBetLabel(1, 'fraction')).toBe('1 банк')
    expect(formatBetLabel(2, 'fraction')).toBe('2 банка')
    expect(formatBetLabel(5, 'fraction')).toBe('5 банков')
    expect(formatBetLabel(11, 'fraction')).toBe('11 банков')
    expect(formatBetLabel(21, 'fraction')).toBe('21 банк')
    expect(formatBetLabel(22, 'fraction')).toBe('22 банка')
  })

  it('writes a part of a pot as a fraction of "банка"', () => {
    expect(formatBetLabel(0.5, 'fraction')).toBe('1/2 банка')
    expect(formatBetLabel(1 / 3, 'fraction')).toBe('1/3 банка')
    expect(formatBetLabel(1.25, 'fraction')).toBe('5/4 банка')
  })

  it('marks a bet that is only close to its fraction', () => {
    expect(formatBetLabel(0.33, 'fraction')).toBe('≈ 1/3 банка')
    expect(formatBetLabel(19 / 24, 'fraction')).toBe('≈ 4/5 банка')
    expect(formatBetLabel(5.04, 'fraction')).toBe('≈ 5 банков')
  })

  it('shows a dash for a bet that is not a number', () => {
    expect(formatBetLabel(Number.NaN, 'fraction')).toBe('—')
    expect(formatBetLabel(Number.POSITIVE_INFINITY, 'percent')).toBe('—')
  })
})

describe('formatEquation', () => {
  it('uses "=" for an exact result and keeps the sign of an approximate one', () => {
    expect(formatEquation('19 / 24', '79,2% банка')).toBe('19 / 24 = 79,2% банка')
    expect(formatEquation('19 / 24', '≈ 4/5 банка')).toBe('19 / 24 ≈ 4/5 банка')
  })
})

describe('describeRatioAccuracy', () => {
  it('reports zero error when the approximation equals the exact value', () => {
    const result = describeRatioAccuracy(3, 1, 3)
    expect(result.exactValue).toBe(3)
    expect(result.errorPercent).toBe(0)
  })

  it('reports the relative error between approximation and exact value', () => {
    const exact = (1 + 1.41) / 1.41
    const result = describeRatioAccuracy(12, 7, exact)
    expect(result.exactValue).toBeCloseTo(1.7092, 4)
    expect(result.errorPercent).toBeCloseTo(0.34, 1)
  })

  it('returns zeroed values when inputs are degenerate', () => {
    expect(describeRatioAccuracy(1, 0, 1)).toEqual({ exactValue: 0, errorPercent: 0 })
    expect(describeRatioAccuracy(1, 1, 0)).toEqual({ exactValue: 0, errorPercent: 0 })
  })
})

describe('formatExactRatio', () => {
  it('renders decimal ratios with ru-RU locale', () => {
    expect(formatExactRatio(1.709)).toBe('1,71:1')
    expect(formatExactRatio(3)).toBe('3:1')
  })
})

describe('pluralizeRu', () => {
  const parts = ['часть', 'части', 'частей'] as const

  it('picks singular for 1 and 21', () => {
    expect(pluralizeRu(1, parts)).toBe('часть')
    expect(pluralizeRu(21, parts)).toBe('часть')
  })

  it('picks paucal (2-4) form for 2, 3, 4, 22', () => {
    expect(pluralizeRu(2, parts)).toBe('части')
    expect(pluralizeRu(3, parts)).toBe('части')
    expect(pluralizeRu(4, parts)).toBe('части')
    expect(pluralizeRu(22, parts)).toBe('части')
  })

  it('picks genitive plural for 5-20 and 25', () => {
    expect(pluralizeRu(5, parts)).toBe('частей')
    expect(pluralizeRu(11, parts)).toBe('частей')
    expect(pluralizeRu(13, parts)).toBe('частей')
    expect(pluralizeRu(20, parts)).toBe('частей')
    expect(pluralizeRu(25, parts)).toBe('частей')
    expect(pluralizeRu(51, parts)).toBe('часть')
  })
})
