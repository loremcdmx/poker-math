import { describe, expect, it } from 'vitest'
import {
  approximateFraction,
  buildMultiStreetLine,
  calculateBluffWithEquity,
  calculateIgorInventory,
  calculateMetrics,
  calculateRaiseMetrics,
  clamp,
  cleanFloat,
  isExactFraction,
  sanitizeNumber,
  simplifyFraction,
} from './pokerMath'

describe('poker math helpers', () => {
  it('computes the standard 1/2 pot numbers', () => {
    const result = calculateMetrics(0.5)

    expect(result.breakEvenFe).toBeCloseTo(1 / 3, 6)
    expect(result.bluffShare).toBeCloseTo(0.25, 6)
    expect(result.mdf).toBeCloseTo(2 / 3, 6)
    expect(result.valueToBluff).toEqual({ numerator: 3, denominator: 1 })
  })

  it('converts client-pot input into clean-pot math', () => {
    // Client pot 150 holds the 50 bet, so the clean pot is 100. Hand check: a bet of 50
    // into 100 gives call odds 50 / 200 = 1/4, bluffs per value 50 / 150 = 1/3, so 15 value
    // carry 5 bluffs, and the bet is 50% of the clean pot.
    const result = calculateIgorInventory(150, 50, 'client', 'value', 15)

    expect(result.isValid).toBe(true)
    expect(result.safePotInput).toBe(150)
    expect(result.safePot).toBe(100)
    expect(result.clientPot).toBe(150)
    expect(result.oddsPercent).toBeCloseTo(0.25, 12)
    expect(result.bluffPerValue).toBeCloseTo(1 / 3, 12)
    expect(result.bluffCount).toBeCloseTo(5, 12)
    expect(result.betPercentOfPot).toBeCloseTo(0.5, 12)
  })

  it('computes raise-vs-callbot math from the Igor example', () => {
    const result = calculateRaiseMetrics(8, 5, 23)

    expect(result.callAmount).toBe(18)
    expect(result.finalPotIfCall).toBe(54)
    expect(result.feNeeded).toBeCloseTo(23 / 36, 6)
    expect(result.callerEqRequired).toBeCloseTo(1 / 3, 6)
  })

  it('keeps value:bluff sane for small bets below the usual fraction grid', () => {
    const result = calculateMetrics(0.02)

    expect(result.betFraction).toEqual({ numerator: 1, denominator: 50 })
    expect(result.valueToBluff).toEqual({ numerator: 51, denominator: 1 })
    expect(result.breakEvenFe).toBeCloseTo(1 / 51, 6)
  })

  it('falls back to 1/round(1/value) when the denominator grid rounds to zero', () => {
    expect(approximateFraction(0.02)).toEqual({ numerator: 1, denominator: 50 })
    expect(approximateFraction(0.01)).toEqual({ numerator: 1, denominator: 100 })
  })

  it('reduces required fold equity when the bluff has 25% equity', () => {
    const result = calculateBluffWithEquity(100, 50, 25)

    expect(result.pureFe).toBeCloseTo(1 / 3, 6)
    expect(result.noFoldEquity).toBeCloseTo(0.25, 6)
    expect(result.feWithEquity).toBe(0)
    expect(result.savedFe).toBeCloseTo(1 / 3, 6)
  })

  it('builds a multi-street line from percentage bets', () => {
    const line = buildMultiStreetLine(40, [33, 75, 125])

    expect(line.steps[0].betSize).toBeCloseTo(13.2, 6)
    expect(line.steps[0].potAfterCall).toBeCloseTo(66.4, 6)
    expect(line.steps[1].betSize).toBeCloseTo(49.8, 6)
    expect(line.steps[2].betSize).toBeCloseTo(207.5, 6)
    expect(line.finalPotIfCalled).toBeCloseTo(581, 6)
    expect(line.totalInvestment).toBeCloseTo(270.5, 6)
  })
})

describe('approximateFraction', () => {
  // Expected values come from a brute-force search (scratch oracle.mjs): every n/d with
  // d <= 10, every 1/k and, above one half, every (k-1)/k, closest to the value wins.
  it.each([
    [0.05, 1, 20],
    [0.06, 1, 17],
    [0.07, 1, 14],
    [0.08, 1, 13],
    [0.09, 1, 11],
    [0.1, 1, 10],
    [0.11, 1, 9],
    [0.12, 1, 8],
    [0.37, 3, 8],
    [0.25, 1, 4],
    [0.9, 9, 10],
    [0.9434, 17, 18],
    [0.9524, 20, 21],
    [0.99, 99, 100],
    [2.12, 17, 8],
  ])('maps %d to %d/%d with a denominator limit of 10', (value, numerator, denominator) => {
    expect(approximateFraction(value, 10)).toEqual({ numerator, denominator })
  })

  it('does not snap the 6-9% bets onto 1/10', () => {
    for (const percent of [6, 7, 8, 9]) {
      expect(approximateFraction(percent / 100, 10).denominator).toBeGreaterThan(10)
    }
  })

  it('is never worse than a brute-force search over the whole 0.001 to 3 range', () => {
    const gridError = (value: number, maxDenominator: number) => {
      let smallest = Math.abs(value - Math.round(value))

      for (let denominator = 1; denominator <= maxDenominator; denominator += 1) {
        const numerator = Math.round(value * denominator)

        if (numerator > 0) {
          smallest = Math.min(smallest, Math.abs(value - numerator / denominator))
        }
      }

      if (value < 1) {
        for (let parts = 1; parts <= 5000; parts += 1) {
          smallest = Math.min(smallest, Math.abs(value - 1 / parts))

          if (value > 0.5 && parts >= 2) {
            smallest = Math.min(smallest, Math.abs(value - (parts - 1) / parts))
          }
        }
      }

      return smallest
    }

    for (let thousandths = 1; thousandths <= 3000; thousandths += 1) {
      const value = thousandths / 1000
      const fraction = approximateFraction(value, 10)
      const error = Math.abs(value - fraction.numerator / fraction.denominator)

      expect(error).toBeLessThanOrEqual(gridError(value, 10) + 1e-12)
    }
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'returns at once with a non-number for %s instead of looping',
    (value) => {
      const fraction = approximateFraction(value, 10)

      expect(Number.isFinite(fraction.numerator)).toBe(false)
      expect(Number.isFinite(fraction.denominator)).toBe(false)
      expect(Number.isFinite(simplifyFraction(value, 3).numerator)).toBe(false)
    },
  )

  it('tells an exact fraction from a nearby one', () => {
    expect(isExactFraction(0.25, { numerator: 1, denominator: 4 })).toBe(true)
    expect(isExactFraction(1 / 3, { numerator: 1, denominator: 3 })).toBe(true)
    expect(isExactFraction(0.33, { numerator: 1, denominator: 3 })).toBe(false)
    expect(isExactFraction(19 / 24, { numerator: 4, denominator: 5 })).toBe(false)
    expect(isExactFraction(Number.NaN, { numerator: 1, denominator: 2 })).toBe(false)
  })
})

describe('calculateMetrics', () => {
  // Hand check for a bet of B pots: FE = B / (1 + B), MDF = 1 / (1 + B),
  // bluff share = B / (1 + 2B), value per bluff = (1 + B) / B.
  it('gives the 1/4-pot numbers: FE 1/5, MDF 4/5, bluffs 1/6, value:bluff 5:1', () => {
    const result = calculateMetrics(0.25)

    expect(result.betFraction).toEqual({ numerator: 1, denominator: 4 })
    expect(result.betFractionExact).toBe(true)
    expect(result.breakEvenFe).toBeCloseTo(1 / 5, 12)
    expect(result.mdf).toBeCloseTo(4 / 5, 12)
    expect(result.bluffShare).toBeCloseTo(1 / 6, 12)
    expect(result.valueToBluff).toEqual({ numerator: 5, denominator: 1 })
    expect(result.valuePerBluff).toBeCloseTo(5, 12)
    expect(result.bluffPerValue).toBeCloseTo(1 / 5, 12)
  })

  it('gives the 5/4-pot numbers: FE 5/9, MDF 4/9, bluffs 5/14, value:bluff 9:5', () => {
    const result = calculateMetrics(1.25)

    expect(result.feFraction).toEqual({ numerator: 5, denominator: 9 })
    expect(result.mdfFraction).toEqual({ numerator: 4, denominator: 9 })
    expect(result.bluffShareFraction).toEqual({ numerator: 5, denominator: 14 })
    expect(result.valueToBluff).toEqual({ numerator: 9, denominator: 5 })
    expect(result.breakEvenFe).toBeCloseTo(5 / 9, 12)
    expect(result.bluffShare).toBeCloseTo(5 / 14, 12)
  })

  it('treats a bet of exactly 1/3 pot as 1/3, with FE 1/4 and value:bluff 4:1', () => {
    const result = calculateMetrics(1 / 3)

    expect(result.betFractionExact).toBe(true)
    expect(result.breakEvenFe).toBeCloseTo(1 / 4, 12)
    expect(result.mdfFraction).toEqual({ numerator: 3, denominator: 4 })
    expect(result.bluffShareFraction).toEqual({ numerator: 1, denominator: 5 })
    expect(result.valueToBluff).toEqual({ numerator: 4, denominator: 1 })
  })

  it('does not mistake a 33% bet for 1/3: the fraction is flagged as rounded', () => {
    const result = calculateMetrics(0.33)

    expect(result.betFraction).toEqual({ numerator: 1, denominator: 3 })
    expect(result.betFractionExact).toBe(false)
    // exact: FE 33/133, value per bluff 133/33
    expect(result.breakEvenFe).toBeCloseTo(33 / 133, 12)
    expect(result.valuePerBluff).toBeCloseTo(133 / 33, 12)
  })

  it('gives a 6% bet a fraction that fits it: 1/17, FE 1/18, value:bluff 18:1', () => {
    const result = calculateMetrics(0.06)

    expect(result.betFraction).toEqual({ numerator: 1, denominator: 17 })
    expect(result.feFraction).toEqual({ numerator: 1, denominator: 18 })
    expect(result.mdfFraction).toEqual({ numerator: 17, denominator: 18 })
    expect(result.valueToBluff).toEqual({ numerator: 18, denominator: 1 })
    // exact: FE 3/53 = 5,66%, value per bluff 53/3 = 17,67
    expect(result.breakEvenFe).toBeCloseTo(3 / 53, 12)
    expect(result.valuePerBluff).toBeCloseTo(53 / 3, 12)
    expect(result.betFractionExact).toBe(false)
  })

  it('builds every mnemonic fraction from the one bet fraction (37% -> 3/8)', () => {
    const result = calculateMetrics(0.37)

    expect(result.betFraction).toEqual({ numerator: 3, denominator: 8 })
    expect(result.feFraction).toEqual({ numerator: 3, denominator: 11 })
    expect(result.mdfFraction).toEqual({ numerator: 8, denominator: 11 })
    expect(result.bluffShareFraction).toEqual({ numerator: 3, denominator: 14 })
    expect(result.valueToBluff).toEqual({ numerator: 11, denominator: 3 })
    expect(result.breakEvenFe).toBeCloseTo(37 / 137, 12)
  })

  it('keeps an overbet exact when its fraction is exact (190% = 19/10, value:bluff 29:19)', () => {
    const result = calculateMetrics(1.9)

    expect(result.betFractionExact).toBe(true)
    expect(result.valueToBluff).toEqual({ numerator: 29, denominator: 19 })
    expect(result.valuePerBluff).toBeCloseTo(29 / 19, 12)
  })

  it('keeps FE and MDF fractions adding up to exactly 1 for every whole percent', () => {
    for (let percent = 1; percent <= 300; percent += 1) {
      const result = calculateMetrics(percent / 100)
      const total =
        result.feFraction.numerator / result.feFraction.denominator +
        result.mdfFraction.numerator / result.mdfFraction.denominator

      expect(total).toBeCloseTo(1, 12)
    }
  })

  it('stays close to the exact value:bluff for every whole percent (worst: 18% at 6,8%)', () => {
    for (let percent = 1; percent <= 300; percent += 1) {
      const result = calculateMetrics(percent / 100)
      const shown = result.valueToBluff.numerator / result.valueToBluff.denominator
      const exact = (100 + percent) / percent

      expect(Math.abs(shown - exact) / exact).toBeLessThan(0.07)
    }
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY])('terminates for %s', (value) => {
    expect(Number.isFinite(calculateMetrics(value).breakEvenFe)).toBe(false)
  })
})

describe('calculateIgorInventory', () => {
  it('turns known bluffs into value: 4 bluffs at bet 50 into 100 carry 12 value', () => {
    // value per bluff = (100 + 50) / 50 = 3
    const result = calculateIgorInventory(100, 50, 'clean', 'bluff', 4)

    expect(result.valuePerBluff).toBeCloseTo(3, 12)
    expect(result.valueCount).toBeCloseTo(12, 12)
    expect(result.bluffCount).toBe(4)
    expect(result.oddsPercent).toBeCloseTo(0.25, 12)
    expect(result.bluffShareTotal).toBeCloseTo(0.25, 12)
  })

  it('gives the default Igor spot: pot 24, bet 19, 88 value', () => {
    // call odds 19 / (24 + 38) = 19/62, value per bluff 43/19, bluffs 88 * 19/43
    const result = calculateIgorInventory(24, 19, 'clean', 'value', 88)

    expect(result.oddsPercent).toBeCloseTo(19 / 62, 12)
    expect(result.bluffShareTotal).toBeCloseTo(19 / 62, 12)
    expect(result.valuePerBluff).toBeCloseTo(43 / 19, 12)
    expect(result.bluffPerValue).toBeCloseTo(19 / 43, 12)
    expect(result.bluffCount).toBeCloseTo((88 * 19) / 43, 12)
    expect(result.betPercentOfPot).toBeCloseTo(19 / 24, 12)
    expect(result.clientPot).toBe(43)
  })

  it('handles bets below 1: pot 0,75, bet 0,5 is a 66,7% bet, call odds 2/7, 35,2 bluffs', () => {
    const result = calculateIgorInventory(0.75, 0.5, 'clean', 'value', 88)

    expect(result.safeBet).toBe(0.5)
    expect(result.betPercentOfPot).toBeCloseTo(2 / 3, 12)
    expect(result.oddsPercent).toBeCloseTo(2 / 7, 12)
    expect(result.bluffCount).toBeCloseTo(35.2, 10)
  })

  it('handles chip-count sized pots: 250 000 and 150 000 are a 60% bet with 33 bluffs', () => {
    const result = calculateIgorInventory(250000, 150000, 'clean', 'value', 88)

    expect(result.betPercentOfPot).toBeCloseTo(0.6, 12)
    expect(result.oddsPercent).toBeCloseTo(3 / 11, 12)
    expect(result.bluffCount).toBeCloseTo(33, 10)
  })

  it('never rewrites the client pot that was typed: it derives the clean pot from it', () => {
    const result = calculateIgorInventory(150, 50, 'client', 'value', 88)

    expect(result.safePotInput).toBe(150)
    expect(result.safePot).toBe(100)
    expect(result.bluffCount).toBeCloseTo(88 / 3, 10)
  })

  it('reads the same spot the same way in either mode', () => {
    const clean = calculateIgorInventory(100, 50, 'clean', 'value', 12)
    const client = calculateIgorInventory(150, 50, 'client', 'value', 12)

    // Only the echo of what was typed differs: 100 in one mode, 150 in the other.
    expect({ ...client, safePotInput: 0 }).toEqual({ ...clean, safePotInput: 0 })
    expect(clean.safePotInput).toBe(100)
    expect(client.safePotInput).toBe(150)
  })

  it('removes float noise when it subtracts the bet from the client pot', () => {
    // 3.3 - 1.1 is 2.1999999999999997 in floating point
    const result = calculateIgorInventory(3.3, 1.1, 'client', 'value', 10)

    expect(result.safePot).toBe(2.2)
  })

  it.each([
    [50, 50],
    [10, 19],
    [0.01, 5],
  ])('has no result when the client pot %d is not above the bet %d', (pot, bet) => {
    const result = calculateIgorInventory(pot, bet, 'client', 'value', 88)

    expect(result.isValid).toBe(false)
    expect(result.safePotInput).toBe(Math.max(0.01, pot))
    expect(Number.isNaN(result.oddsPercent)).toBe(true)
    expect(Number.isNaN(result.bluffCount)).toBe(true)
    expect(Number.isNaN(result.betPercentOfPot)).toBe(true)
  })

  it('treats a negative known count as none', () => {
    const result = calculateIgorInventory(24, 19, 'clean', 'value', -5)

    expect(result.safeCount).toBe(0)
    expect(result.bluffCount).toBe(0)
    expect(result.valueCount).toBe(0)
  })

  it('has no result for a pot that is not a number', () => {
    expect(calculateIgorInventory(Number.NaN, 5, 'clean', 'value', 1).isValid).toBe(false)
  })
})

describe('calculateRaiseMetrics', () => {
  it('computes the Igor raise example: immediate win 13, final pot 54, call 18', () => {
    const result = calculateRaiseMetrics(8, 5, 23)

    expect(result.immediateWin).toBe(13)
    expect(result.finalPotIfCall).toBe(54)
    expect(result.feNeeded).toBeCloseTo(23 / 36, 12)
    expect(result.callerEqRequired).toBeCloseTo(1 / 3, 12)
  })

  it('treats a raise total below the villain bet as a call', () => {
    // total clamped to 5: call 0, FE 5 / (8 + 5 + 5) = 5/18
    const result = calculateRaiseMetrics(8, 5, 3)

    expect(result.safeRaiseTotal).toBe(5)
    expect(result.callAmount).toBe(0)
    expect(result.feNeeded).toBeCloseTo(5 / 18, 12)
    expect(result.callerEqRequired).toBe(0)
    expect(result.immediateWin).toBe(13)
  })
})

describe('calculateBluffWithEquity', () => {
  it('lowers the needed folds when the bluff has equity but is not yet free', () => {
    // pot 100, bet 100, 10% equity: called EV = 0,1 * 300 - 100 = -70,
    // f * 100 + (1 - f) * -70 = 0 gives f = 70 / 170 = 7/17
    const result = calculateBluffWithEquity(100, 100, 10)

    expect(result.calledEv).toBeCloseTo(-70, 10)
    expect(result.feWithEquity).toBeCloseTo(7 / 17, 12)
    expect(result.pureFe).toBeCloseTo(0.5, 12)
    expect(result.savedFe).toBeCloseTo(0.5 - 7 / 17, 12)
    expect(result.noFoldEquity).toBeCloseTo(1 / 3, 12)
  })

  it('solves a second point: pot 100, bet 50, 10% equity needs 3/13 folds', () => {
    // called EV = 0,1 * 200 - 50 = -30, f = 30 / 130
    const result = calculateBluffWithEquity(100, 50, 10)

    expect(result.feWithEquity).toBeCloseTo(3 / 13, 12)
    expect(result.savedFe).toBeCloseTo(1 / 3 - 3 / 13, 12)
  })

  it('needs no folds once the called bluff already wins money', () => {
    const result = calculateBluffWithEquity(24, 19, 40)

    expect(result.calledEv).toBeCloseTo(5.8, 10)
    expect(result.feWithEquity).toBe(0)
    expect(result.savedFe).toBeCloseTo(result.pureFe, 12)
  })

  it('caps the equity at 100%', () => {
    expect(calculateBluffWithEquity(100, 50, 150).safeEquity).toBe(1)
    expect(calculateBluffWithEquity(100, 50, -5).safeEquity).toBe(0)
  })
})

describe('buildMultiStreetLine edge cases', () => {
  it('caps every street at 500% of the pot', () => {
    const line = buildMultiStreetLine(100, [600, 0, 0])

    expect(line.steps[0].betPercent).toBe(500)
    expect(line.steps[0].betSize).toBe(500)
    expect(line.finalPotIfCalled).toBe(1100)
    expect(line.steps[1].active).toBe(false)
    expect(line.totalInvestment).toBe(500)
  })

  it('keeps a fractional street percent as typed', () => {
    const line = buildMultiStreetLine(40, [33.5, 0, 0])

    expect(line.steps[0].betPercent).toBe(33.5)
    expect(line.steps[0].betSize).toBeCloseTo(13.4, 10)
    expect(line.finalPotIfCalled).toBeCloseTo(66.8, 10)
  })

  it('grows the pot 14,525 times on the default line', () => {
    const line = buildMultiStreetLine(40, [33, 75, 125])

    expect(line.finalPotIfCalled / line.safeStartPot).toBeCloseTo(14.525, 10)
  })
})

describe('number guards', () => {
  it('keeps a number inside its limits', () => {
    expect(sanitizeNumber(5000, 7, 1, 300)).toBe(300)
    expect(sanitizeNumber(0.2, 7, 1, 300)).toBe(1)
    expect(sanitizeNumber(50, 7, 1, 300)).toBe(50)
    expect(sanitizeNumber(0.001, 7)).toBe(0.01)
    expect(sanitizeNumber(1e6, 7)).toBe(100000)
  })

  it('falls back for NaN and Infinity instead of passing them on', () => {
    expect(sanitizeNumber(Number.NaN, 7, 1, 300)).toBe(7)
    expect(sanitizeNumber(Number.POSITIVE_INFINITY, 7, 1, 300)).toBe(7)
    expect(sanitizeNumber(Number.NEGATIVE_INFINITY, 7, 1, 300)).toBe(7)
  })

  it('clamps both ends', () => {
    expect(clamp(5, 1, 3)).toBe(3)
    expect(clamp(-5, 1, 3)).toBe(1)
    expect(clamp(2, 1, 3)).toBe(2)
  })

  it('cleans float noise but leaves real digits alone', () => {
    expect(cleanFloat(3.3000000000000003)).toBe(3.3)
    expect(cleanFloat(33.33333333333333)).toBeCloseTo(33.33333333333, 10)
    expect(cleanFloat(0.125)).toBe(0.125)
    expect(Number.isNaN(cleanFloat(Number.NaN))).toBe(true)
  })
})
