import { useState } from 'react'

/**
 * Bet sizes of the Quick drill, as exact fractions of the pot. 1/3 and 2/3 are the pot
 * fractions the "33%" and "66%" chips stand for. Every size here is exactly the fraction
 * the solution steps print (1/3 is risk 1, reward 3), so each printed equality is true.
 */
export const quickDrillSizes = [0.25, 1 / 3, 0.4, 0.5, 2 / 3, 0.75, 1, 1.25, 1.5, 2] as const

/** A miss up to this many tolerances wide is still "close". */
const NEAR_TOLERANCES = 3

export type DrillVerdict = 'hit' | 'miss' | 'near'

export function judgeDrillAnswer(difference: number, tolerance: number): DrillVerdict {
  if (difference <= tolerance) {
    return 'hit'
  }

  return difference <= tolerance * NEAR_TOLERANCES ? 'near' : 'miss'
}

export const drillVerdictLabels: Record<DrillVerdict, string> = {
  hit: 'Попал',
  miss: 'Мимо',
  near: 'Близко',
}

/**
 * Score keeping for a drill. A spot is scored once: after the first check it stays checked
 * until the next spot starts, and a second check changes nothing, so pressing the button
 * again cannot grow the streak.
 */
export function useDrillScore() {
  const [streak, setStreak] = useState(0)
  const [checked, setChecked] = useState(false)

  function check(solved: boolean) {
    if (checked) {
      return
    }

    setChecked(true)
    setStreak((currentStreak) => (solved ? currentStreak + 1 : 0))
  }

  function startNextRound() {
    setChecked(false)
  }

  return { check, checked, startNextRound, streak }
}
