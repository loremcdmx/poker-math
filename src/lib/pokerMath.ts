export type DisplayMode = 'percent' | 'fraction'
export type PotInputMode = 'clean' | 'client'
export type IgorInventoryMode = 'value' | 'bluff'
export type LineStreet = 'Флоп' | 'Тёрн' | 'Ривер'

export type Fraction = {
  numerator: number
  denominator: number
}

export type MultiStreetLineStep = {
  active: boolean
  betMultiple: number
  betPercent: number
  betSize: number
  cumulativeInvestment: number
  metrics: ReturnType<typeof calculateMetrics> | null
  potAfterCall: number
  potBefore: number
  street: LineStreet
}

export const quickPresetSizes = [0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1, 1.25, 1.5, 2]
export const igorLadderBets = [10, 20, 25, 33, 40, 50, 66, 70, 75, 100, 125, 150, 175, 200, 250]
export const lineStreetLabels = ['Флоп', 'Тёрн', 'Ривер'] as const

/** Smallest amount the calculators accept for a pot or a bet (the math is ratio-only). */
export const MIN_AMOUNT = 0.01
/** Largest amount accepted by the Igor money fields. The math is scale-free, so this only has to be generous. */
export const MAX_AMOUNT = 1_000_000_000
/** The line builder clamps every street to this many percent of the pot. */
export const MAX_LINE_BET_PERCENT = 500

/** Two values closer than this are the same number once float noise is ignored. */
const EXACT_TOLERANCE = 1e-9

function greatestCommonDivisor(a: number, b: number) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    return 1
  }

  let x = Math.abs(a)
  let y = Math.abs(b)

  while (y !== 0) {
    const next = x % y
    x = y
    y = next
  }

  return x || 1
}

/** Drops float noise such as 3.3000000000000003 without touching real digits. */
export function cleanFloat(value: number) {
  return Number.isFinite(value) ? Number(value.toPrecision(12)) : value
}

export function simplifyFraction(numerator: number, denominator: number): Fraction {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator)) {
    return { numerator: Number.NaN, denominator: Number.NaN }
  }

  const safeDenominator = denominator || 1
  const divisor = greatestCommonDivisor(numerator, safeDenominator)

  return {
    numerator: numerator / divisor,
    denominator: safeDenominator / divisor,
  }
}

/** True when `fraction` is `value` itself, not just the closest simple fraction to it. */
export function isExactFraction(value: number, fraction: Fraction) {
  return (
    Number.isFinite(value) &&
    Number.isFinite(fraction.numerator) &&
    Number.isFinite(fraction.denominator) &&
    Math.abs(value - fraction.numerator / fraction.denominator) <=
      EXACT_TOLERANCE * Math.max(1, Math.abs(value))
  )
}

/** The k that makes 1/k closest to `value` (0 < value <= 1). */
function closestUnitParts(value: number) {
  const lower = Math.max(1, Math.floor(1 / value))

  return Math.abs(value - 1 / lower) <= Math.abs(value - 1 / (lower + 1)) ? lower : lower + 1
}

/**
 * Closest fraction with a denominator up to `maxDenominator`. Values below 1 may also be
 * answered with a unit fraction 1/k, or for values above one half with its complement
 * (k-1)/k, whenever that is closer than anything on the grid: 6% is 1/17, not 1/10, and
 * 95,2% is 20/21, not 1.
 */
export function approximateFraction(value: number, maxDenominator = 16): Fraction {
  if (!Number.isFinite(value)) {
    return { numerator: Number.NaN, denominator: Number.NaN }
  }

  let best = simplifyFraction(Math.round(value), 1)
  let smallestError = Math.abs(value - best.numerator / best.denominator)

  for (let denominator = 1; denominator <= maxDenominator; denominator += 1) {
    const numerator = Math.round(value * denominator)

    if (numerator === 0) {
      continue
    }

    const error = Math.abs(value - numerator / denominator)

    if (error < smallestError) {
      smallestError = error
      best = simplifyFraction(numerator, denominator)
    }
  }

  if (value > 0 && value < 1) {
    const unitParts = closestUnitParts(value)
    const unitError = Math.abs(value - 1 / unitParts)

    if (unitError < smallestError) {
      smallestError = unitError
      best = simplifyFraction(1, unitParts)
    }

    if (value > 0.5) {
      const complementParts = Math.max(2, closestUnitParts(1 - value))
      const complementError = Math.abs(value - (complementParts - 1) / complementParts)

      if (complementError < smallestError) {
        best = simplifyFraction(complementParts - 1, complementParts)
      }
    }
  }

  return best
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

export function sanitizeNumber(value: number, fallback: number, min = 0.01, max = 100000) {
  if (Number.isNaN(value) || !Number.isFinite(value)) {
    return fallback
  }

  return clamp(value, min, max)
}

export function calculateMetrics(betMultiple: number) {
  const safeBetMultiple = Math.max(0.0001, betMultiple)
  const betFraction = approximateFraction(safeBetMultiple, 10)
  const breakEvenFe = safeBetMultiple / (1 + safeBetMultiple)
  const bluffShare = safeBetMultiple / (1 + 2 * safeBetMultiple)
  const mdf = 1 / (1 + safeBetMultiple)
  const { numerator, denominator } = betFraction

  return {
    betFraction,
    // False when the bet is only close to betFraction (33% is not 1/3). Every fraction
    // below is built from betFraction, so they are approximate in the same cases.
    betFractionExact: isExactFraction(safeBetMultiple, betFraction),
    breakEvenFe,
    bluffShare,
    mdf,
    // Exact counterparts of valueToBluff, for a bet of B pots: value per bluff (1 + B) / B,
    // and its inverse, bluffs per value B / (1 + B), which is also breakEvenFe.
    valuePerBluff: (1 + safeBetMultiple) / safeBetMultiple,
    bluffPerValue: breakEvenFe,
    feFraction: simplifyFraction(numerator, denominator + numerator),
    mdfFraction: simplifyFraction(denominator, denominator + numerator),
    bluffShareFraction: simplifyFraction(numerator, denominator + 2 * numerator),
    valueToBluff: simplifyFraction(denominator + numerator, numerator),
  }
}

/** Equity a caller needs against a bet B into a pot P: B / (P + 2B). Also the river bluff share. */
export function requiredCallEquity(pot: number, bet: number) {
  return bet / (pot + bet + bet)
}

/**
 * Value/bluff arithmetic for one bet. `potInput` is the clean pot before the bet, or in
 * client mode the pot the room shows, which already holds the bet. The number the user
 * typed is never rewritten: the clean pot is derived from it (clean = client - bet). When
 * the client pot is not above the bet there is no clean pot, `isValid` is false and every
 * derived number is NaN, so no screen can show a plausible-looking result for it.
 */
export function calculateIgorInventory(
  potInput: number,
  bet: number,
  potInputMode: PotInputMode,
  knownMode: IgorInventoryMode,
  knownCount: number,
) {
  const safeBet = Math.max(MIN_AMOUNT, bet)
  const safePotInput = Math.max(MIN_AMOUNT, potInput)
  const cleanPot = potInputMode === 'client' ? cleanFloat(safePotInput - safeBet) : safePotInput
  const isValid = Number.isFinite(cleanPot) && Number.isFinite(safeBet) && cleanPot > 0
  const safePot = isValid ? cleanPot : Number.NaN
  const safeCount = Math.max(0, knownCount)
  const bluffPerValue = safeBet / (safePot + safeBet)
  const valuePerBluff = (safePot + safeBet) / safeBet
  const oddsPercent = requiredCallEquity(safePot, safeBet)
  const bluffShareTotal = requiredCallEquity(safePot, safeBet)
  const valueCount = knownMode === 'value' ? safeCount : safeCount * valuePerBluff
  const bluffCount = knownMode === 'bluff' ? safeCount : safeCount * bluffPerValue

  return {
    isValid,
    safePotInput,
    safePot,
    safeBet,
    safeCount,
    clientPot: potInputMode === 'client' ? safePotInput : safePot + safeBet,
    bluffPerValue,
    valuePerBluff,
    oddsPercent,
    bluffShareTotal,
    valueCount,
    bluffCount,
    betPercentOfPot: safeBet / safePot,
  }
}

export function calculateRaiseMetrics(potBefore: number, villainBet: number, heroRaiseTotal: number) {
  const safePotBefore = Math.max(0.01, potBefore)
  const safeVillainBet = Math.max(0.01, villainBet)
  const safeRaiseTotal = Math.max(safeVillainBet, heroRaiseTotal)
  const callAmount = Math.max(0, safeRaiseTotal - safeVillainBet)
  const immediateWin = safePotBefore + safeVillainBet
  const finalPotIfCall = safePotBefore + safeRaiseTotal + safeRaiseTotal
  const feNeeded = safeRaiseTotal / (safePotBefore + safeVillainBet + safeRaiseTotal)
  const callerEqRequired = callAmount / finalPotIfCall

  return {
    safePotBefore,
    safeVillainBet,
    safeRaiseTotal,
    callAmount,
    feNeeded,
    callerEqRequired,
    immediateWin,
    finalPotIfCall,
  }
}

export function calculateBluffWithEquity(pot: number, bet: number, equityPercent: number) {
  const safePot = Math.max(0.01, pot)
  const safeBet = Math.max(0.01, bet)
  const safeEquity = clamp(equityPercent / 100, 0, 1)
  const calledEv = safeEquity * (safePot + safeBet + safeBet) - safeBet
  const pureFe = safeBet / (safePot + safeBet)
  const feWithEquityRaw = calledEv >= 0 ? 0 : -calledEv / (safePot - calledEv)
  const feWithEquity = clamp(feWithEquityRaw, 0, 1)
  const savedFe = Math.max(0, pureFe - feWithEquity)
  const noFoldEquity = requiredCallEquity(safePot, safeBet)

  return {
    safeEquity,
    calledEv,
    pureFe,
    feWithEquity,
    savedFe,
    noFoldEquity,
  }
}

export function buildMultiStreetLine(startPot: number, betPercents: number[]) {
  const safeStartPot = Math.max(0.01, startPot)
  let runningPot = safeStartPot
  let cumulativeInvestment = 0

  const steps = lineStreetLabels.map((street, index) => {
    const betPercent = clamp(betPercents[index] ?? 0, 0, MAX_LINE_BET_PERCENT)
    const active = betPercent > 0
    const betMultiple = active ? betPercent / 100 : 0
    const potBefore = runningPot
    const betSize = active ? potBefore * betMultiple : 0

    if (active) {
      cumulativeInvestment += betSize
      runningPot = potBefore + betSize * 2
    }

    return {
      active,
      betMultiple,
      betPercent,
      betSize,
      cumulativeInvestment,
      metrics: active ? calculateMetrics(betMultiple) : null,
      potAfterCall: runningPot,
      potBefore,
      street,
    } satisfies MultiStreetLineStep
  })

  return {
    finalPotIfCalled: runningPot,
    safeStartPot,
    steps,
    totalInvestment: cumulativeInvestment,
  }
}
