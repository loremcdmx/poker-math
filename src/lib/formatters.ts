import { approximateFraction, isExactFraction, type DisplayMode, type Fraction } from './pokerMath'

/** Shown instead of a number that cannot be computed (empty input, NaN, Infinity). */
const NOT_A_NUMBER = '—'

/** Marks every figure that is the nearest simple fraction rather than the value itself. */
const APPROXIMATE_PREFIX = '≈ '

const percentFormatter = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
})

const decimalFormatter = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

const integerFormatter = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
})

/**
 * A number inside a fraction or a ratio. The ru-RU integer format puts a no-break space in
 * 1176, and "1/1 176" reads as two numbers, so the digits of a fraction stay together.
 */
const fractionPartFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 0,
  useGrouping: false,
})

/** A value that rounds to zero must print as 0, never as the "-0" Intl gives for -0.001. */
function withoutNegativeZero(value: number, digits: number) {
  const scale = 10 ** digits

  return Math.round(value * scale) === 0 ? 0 : value
}

export function formatPercent(value: number) {
  if (!Number.isFinite(value)) {
    return NOT_A_NUMBER
  }

  return `${percentFormatter.format(withoutNegativeZero(value * 100, 1))}%`
}

/**
 * `n/d` for a fraction that was already worked out, with the approximation sign when it
 * only stands in for the real value.
 */
export function formatFractionOf(fraction: Fraction, approximate: boolean) {
  if (!Number.isFinite(fraction.numerator) || !Number.isFinite(fraction.denominator)) {
    return NOT_A_NUMBER
  }

  const prefix = approximate ? APPROXIMATE_PREFIX : ''

  if (fraction.denominator === 1) {
    return `${prefix}${integerFormatter.format(fraction.numerator)}`
  }

  return `${prefix}${fractionPartFormatter.format(fraction.numerator)}/${fractionPartFormatter.format(
    fraction.denominator,
  )}`
}

export function formatFraction(value: number, maxDenominator = 10) {
  if (!Number.isFinite(value)) {
    return NOT_A_NUMBER
  }

  const fraction = approximateFraction(value, maxDenominator)

  return formatFractionOf(fraction, !isExactFraction(value, fraction))
}

/**
 * Percent mode prints the value rounded to a tenth. Fraction mode prints the nearest
 * simple fraction and puts "≈" in front of it unless the value is exactly that fraction,
 * so a rounded fraction is never read as the real number.
 */
export function formatShare(value: number, mode: DisplayMode, maxDenominator = 10) {
  if (mode === 'percent') {
    return formatPercent(value)
  }

  return formatFraction(value, maxDenominator)
}

export function formatDecimal(value: number) {
  if (!Number.isFinite(value)) {
    return NOT_A_NUMBER
  }

  return decimalFormatter.format(withoutNegativeZero(value, 2))
}

export function formatInteger(value: number) {
  if (!Number.isFinite(value)) {
    return NOT_A_NUMBER
  }

  return integerFormatter.format(withoutNegativeZero(value, 0))
}

export function formatSheetPercent(value: number) {
  if (!Number.isFinite(value)) {
    return NOT_A_NUMBER
  }

  return percentFormatter.format(withoutNegativeZero(value * 100, 1))
}

export function formatSheetRoundedPercent(value: number) {
  if (!Number.isFinite(value)) {
    return NOT_A_NUMBER
  }

  return integerFormatter.format(withoutNegativeZero(value * 100, 0))
}

export function formatBetLabel(value: number, mode: DisplayMode) {
  if (!Number.isFinite(value)) {
    return NOT_A_NUMBER
  }

  if (mode === 'percent') {
    return `${percentFormatter.format(withoutNegativeZero(value * 100, 1))}% банка`
  }

  const fraction = approximateFraction(value, 10)
  const prefix = isExactFraction(value, fraction) ? '' : APPROXIMATE_PREFIX

  if (fraction.denominator === 1) {
    const wholePots = integerFormatter.format(fraction.numerator)

    return `${prefix}${wholePots} ${pluralizeRu(fraction.numerator, ['банк', 'банка', 'банков'])}`
  }

  return `${prefix}${fractionPartFormatter.format(fraction.numerator)}/${fractionPartFormatter.format(
    fraction.denominator,
  )} банка`
}

/** "left = right", or "left ≈ right" when `right` already starts with the approximation sign. */
export function formatEquation(left: string, right: string) {
  return right.startsWith(APPROXIMATE_PREFIX.trim()) ? `${left} ${right}` : `${left} = ${right}`
}

/**
 * "left:right". A pair of whole numbers is printed as it is, because that is already the
 * reduced pair the caller worked out; squeezing it into a second, coarser fraction made
 * the heading disagree with the accuracy note beside it. Any other pair is rounded to the
 * nearest simple ratio and marked with "≈" unless it is exact. `approximate` marks a pair
 * that is itself only an approximation.
 */
export function formatRatio(left: number, right: number, approximate = false) {
  if (!Number.isFinite(left) || !Number.isFinite(right) || left <= 0 || right <= 0) {
    return NOT_A_NUMBER
  }

  if (Number.isInteger(left) && Number.isInteger(right)) {
    return `${approximate ? APPROXIMATE_PREFIX : ''}${integerFormatter.format(left)}:${integerFormatter.format(right)}`
  }

  const ratio = approximateFraction(left / right, 10)
  const prefix = approximate || !isExactFraction(left / right, ratio) ? APPROXIMATE_PREFIX : ''

  return `${prefix}${fractionPartFormatter.format(ratio.numerator)}:${fractionPartFormatter.format(
    ratio.denominator,
  )}`
}

export function describeRatioAccuracy(
  approxLeft: number,
  approxRight: number,
  exactValue: number,
) {
  if (!Number.isFinite(exactValue) || exactValue <= 0 || approxRight <= 0) {
    return { exactValue: 0, errorPercent: 0 }
  }

  const approxValue = approxLeft / approxRight
  const errorPercent = (Math.abs(approxValue - exactValue) / exactValue) * 100

  return { exactValue, errorPercent }
}

export function formatExactRatio(value: number) {
  if (!Number.isFinite(value)) {
    return NOT_A_NUMBER
  }

  return `${decimalFormatter.format(value)}:1`
}

export function pluralizeRu(
  count: number,
  forms: readonly [string, string, string],
) {
  const abs = Math.abs(count) % 100

  if (abs > 10 && abs < 20) {
    return forms[2]
  }

  const tens = abs % 10

  if (tens === 1) {
    return forms[0]
  }

  if (tens >= 2 && tens <= 4) {
    return forms[1]
  }

  return forms[2]
}
