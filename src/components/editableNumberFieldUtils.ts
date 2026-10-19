import { formatDecimal } from '../lib/formatters'
import { cleanFloat } from '../lib/pokerMath'

/**
 * What a text in a number field means.
 * - `empty`: nothing typed.
 * - `partial`: only a sign, a currency sign or a lone separator so far ("-", "$", ","),
 *   which is a number still being typed, not a mistake.
 * - `invalid`: not a number at all ("abc", "12abc", "0x10", "1e3", "1,2,3").
 * - `number`: the value. "12,500" has two readings, twelve and a half (a decimal comma, the
 *   ru convention) or twelve thousand five hundred (a thousands comma, as poker clients
 *   print it). It is read the first way and `asThousands` carries the other reading, so the
 *   field can say which one it used.
 */
export type NumberInput =
  | { kind: 'empty' }
  | { kind: 'partial' }
  | { kind: 'invalid' }
  | { kind: 'number'; value: number; asThousands?: number }

const CURRENCY_SIGNS = '$€£₽¥'
const LEADING_DECORATION = new RegExp(`^[${CURRENCY_SIGNS}]+`)
const TRAILING_DECORATION = new RegExp(`[%${CURRENCY_SIGNS}]+$`)
const PLAIN_NUMBER_DRAFT = /^[+-]?\d*([.,]\d*)?$/

/** Splits a typed or pasted text into its sign and the body, without spaces, currency signs and "%". */
function unwrapInput(rawValue: string) {
  const compact = rawValue.replace(/\s/g, '').replace(/−/g, '-')
  const sign = compact.startsWith('-') || compact.startsWith('+') ? compact[0] : ''
  const body = compact
    .slice(sign.length)
    .replace(LEADING_DECORATION, '')
    .replace(TRAILING_DECORATION, '')

  return { sign, body }
}

/** True for "1,000" and "1.000.000": a group of one to three digits, then groups of exactly three. */
function isThousandsGrouped(text: string, separator: ',' | '.') {
  const escaped = separator === '.' ? '\\.' : ','

  return new RegExp(`^\\d{1,3}(${escaped}\\d{3})+$`).test(text)
}

export function interpretNumberInput(rawValue: string): NumberInput {
  const { sign, body } = unwrapInput(rawValue)

  if (rawValue.trim() === '') {
    return { kind: 'empty' }
  }

  if (body === '' || body === '.' || body === ',') {
    return { kind: 'partial' }
  }

  if (!/^[\d.,]+$/.test(body)) {
    return { kind: 'invalid' }
  }

  const hasDot = body.includes('.')
  const hasComma = body.includes(',')
  let normalized: string
  let asThousands: number | undefined

  if (hasDot && hasComma) {
    // "1.000,50" and "1,000.50": the separator that comes last is the decimal one.
    const decimalSeparator = body.lastIndexOf('.') > body.lastIndexOf(',') ? '.' : ','
    const groupSeparator = decimalSeparator === '.' ? ',' : '.'
    const [integerPart, fractionPart, ...extra] = body.split(decimalSeparator)

    if (extra.length > 0 || !isThousandsGrouped(integerPart, groupSeparator)) {
      return { kind: 'invalid' }
    }

    normalized = `${integerPart.split(groupSeparator).join('')}.${fractionPart}`
  } else if (hasDot || hasComma) {
    const separator = hasDot ? '.' : ','
    const parts = body.split(separator)

    if (parts.length > 2) {
      // "1,000,000": only thousands groups are allowed to repeat.
      if (!isThousandsGrouped(body, separator)) {
        return { kind: 'invalid' }
      }

      normalized = parts.join('')
    } else {
      const [integerPart, fractionPart] = parts

      if (fractionPart.length === 3 && /^[1-9]\d{0,2}$/.test(integerPart)) {
        asThousands = Number(`${sign}${integerPart}${fractionPart}`)
      }

      normalized = `${integerPart === '' ? '0' : integerPart}.${fractionPart}`
    }
  } else {
    normalized = body
  }

  const value = Number(`${sign}${normalized}`)

  if (!Number.isFinite(value)) {
    return { kind: 'invalid' }
  }

  return asThousands === undefined ? { kind: 'number', value } : { kind: 'number', value, asThousands }
}

export function parseInputNumber(rawValue: string) {
  const input = interpretNumberInput(rawValue)

  return input.kind === 'number' ? input.value : null
}

/** How a number is written into a field: a decimal comma, no float noise, no digit grouping. */
export function formatFieldNumber(value: number) {
  return String(cleanFloat(value)).replace('.', ',')
}

/**
 * Cleans the text of a field while it is being typed or pasted: spaces, "%" and currency
 * signs go, thousands separators are folded away, leading zeros are dropped. A text that is
 * not a number is returned as it is so the user can see what they typed.
 */
export function normalizeInputNumberDraft(rawValue: string) {
  const trimmedValue = rawValue.trim()

  if (trimmedValue === '') {
    return ''
  }

  const { sign, body: unsignedValue } = unwrapInput(trimmedValue)

  if (!PLAIN_NUMBER_DRAFT.test(`${sign}${unsignedValue}`)) {
    const input = interpretNumberInput(trimmedValue)

    return input.kind === 'number' ? formatFieldNumber(input.value) : trimmedValue
  }

  const separatorMatch = unsignedValue.match(/[.,]/)

  if (separatorMatch === null) {
    return `${sign}${unsignedValue.replace(/^0+(?=\d)/, '')}`
  }

  const separatorIndex = separatorMatch.index ?? unsignedValue.length
  const integerPart = unsignedValue.slice(0, separatorIndex)
  const fractionalPart = unsignedValue.slice(separatorIndex + 1)
  const separator = separatorMatch[0]

  if (integerPart === '') {
    return `${sign}${unsignedValue}`
  }

  return `${sign}${integerPart.replace(/^0+(?=\d)/, '')}${separator}${fractionalPart}`
}

/** Says out loud that the number the field uses is not the number that was typed. */
export function describeAdjustment(parsed: number, applied: number, min: number, max: number) {
  if (parsed < min) {
    return `Минимум ${formatDecimal(min)} — в расчёте ${formatDecimal(applied)}`
  }

  if (parsed > max) {
    return `Максимум ${formatDecimal(max)} — в расчёте ${formatDecimal(applied)}`
  }

  if (applied !== parsed) {
    return `Только целые — в расчёте ${formatDecimal(applied)}`
  }

  return null
}

/** The comma in "12,500" was read as a decimal comma; tell the user, who may have meant thousands. */
export function describeCommaReading(text: string, asDecimal: number, asThousands: number) {
  return `«${text}» прочитано как ${formatDecimal(asDecimal)}. Если это ${formatDecimal(asThousands)}, впиши без запятой.`
}
