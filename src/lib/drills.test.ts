import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { drillVerdictLabels, judgeDrillAnswer, quickDrillSizes, useDrillScore } from './drills'
import { calculateMetrics } from './pokerMath'

describe('judgeDrillAnswer', () => {
  it('calls an answer inside the tolerance a hit, up to three tolerances close, then a miss', () => {
    expect(judgeDrillAnswer(0, 1.5)).toBe('hit')
    expect(judgeDrillAnswer(1.5, 1.5)).toBe('hit')
    expect(judgeDrillAnswer(1.51, 1.5)).toBe('near')
    expect(judgeDrillAnswer(4.5, 1.5)).toBe('near')
    expect(judgeDrillAnswer(4.51, 1.5)).toBe('miss')
    expect(judgeDrillAnswer(39.8, 1.5)).toBe('miss')
  })

  it('has a label for every verdict', () => {
    expect(drillVerdictLabels).toEqual({ hit: 'Попал', miss: 'Мимо', near: 'Близко' })
  })
})

describe('quickDrillSizes', () => {
  // Hand-written risk : reward for each size. A bet of risk/reward pots needs
  // risk / (risk + reward) folds.
  const expected = [
    { size: 0.25, risk: 1, reward: 4 },
    { size: 1 / 3, risk: 1, reward: 3 },
    { size: 0.4, risk: 2, reward: 5 },
    { size: 0.5, risk: 1, reward: 2 },
    { size: 2 / 3, risk: 2, reward: 3 },
    { size: 0.75, risk: 3, reward: 4 },
    { size: 1, risk: 1, reward: 1 },
    { size: 1.25, risk: 5, reward: 4 },
    { size: 1.5, risk: 3, reward: 2 },
    { size: 2, risk: 2, reward: 1 },
  ]

  it('lists exactly the ten sizes of the drill', () => {
    expect([...quickDrillSizes]).toEqual(expected.map((row) => row.size))
  })

  it.each(expected)(
    'reads $size as risk $risk, reward $reward, so the printed fraction is the exact FE',
    ({ size, risk, reward }) => {
      const metrics = calculateMetrics(size)

      expect(metrics.betFraction).toEqual({ numerator: risk, denominator: reward })
      expect(metrics.betFractionExact).toBe(true)
      expect(metrics.breakEvenFe).toBeCloseTo(risk / (risk + reward), 12)
    },
  )
})

describe('useDrillScore', () => {
  it('counts a spot once: a second check of the same spot changes nothing', () => {
    const { result } = renderHook(() => useDrillScore())

    act(() => result.current.check(true))
    act(() => result.current.check(true))
    act(() => result.current.check(true))

    expect(result.current.streak).toBe(1)
    expect(result.current.checked).toBe(true)
  })

  it('does not let a later correct check repair a missed spot', () => {
    const { result } = renderHook(() => useDrillScore())

    act(() => result.current.check(true))
    act(() => result.current.startNextRound())
    act(() => result.current.check(false))
    act(() => result.current.check(true))

    expect(result.current.streak).toBe(0)
  })

  it('grows the streak across spots and resets it on a miss', () => {
    const { result } = renderHook(() => useDrillScore())

    for (let round = 0; round < 3; round += 1) {
      act(() => result.current.check(true))
      act(() => result.current.startNextRound())
    }

    expect(result.current.streak).toBe(3)
    expect(result.current.checked).toBe(false)

    act(() => result.current.check(false))

    expect(result.current.streak).toBe(0)
  })
})
