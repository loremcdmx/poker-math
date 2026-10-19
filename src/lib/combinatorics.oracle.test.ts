import { describe, expect, it } from 'vitest'
import { analyzeRange, getRangeGrid, type CardCode } from './combinatorics'

// A brute-force cross-check of the Combinatorics breakdown. The evaluator below shares no code
// with combinatorics.ts: it scores every 5-card hand from scratch and finds the best hand of a
// combo by trying all 5-card subsets of hole + board. It also cross-checked 60 000 random
// 5-7 card hands against pokersolver (same category every time) when it was written.
//
// Convention (a combo owns something only when its HOLE cards contribute):
//   made hand     best hand of hole + board is a higher category than the best hand of the board
//                 alone, or the same category with a different defining part (pair rank, top two
//                 pairs, trips, full-house ranks, top straight card, flush cards). Kickers do not count.
//   plays board   no made hand of its own, on a board that is a straight or better
//   flush draw    no flush yet, exactly four cards of a suit, at least one of them a hole card
//   straight draw no straight yet; a rank is an out when the best straight of hole + board + rank
//                 is higher than the best straight of board + rank (2+ outs oesd, 1 gutshot)
//   backdoors     flop only. Flush: exactly three of a suit, one a hole card. Straight: a 5-rank
//                 window (ace low or high) holding exactly three of the hand's ranks, one a hole rank
const RANK_CHARS = '23456789TJQKA'
const SUIT_CHARS = 'shdc'
const DECK: string[] = []

for (const rank of 'AKQJT98765432') {
  for (const suit of SUIT_CHARS) {
    DECK.push(rank + suit)
  }
}

const CATEGORIES = [
  'high_card',
  'pair',
  'two_pair',
  'trips',
  'straight',
  'flush',
  'full_house',
  'quads',
  'straight_flush',
] as const

type Score = { cat: number; kickers: number[]; primary: number[] }

const value = (card: string) => RANK_CHARS.indexOf(card[0]) + 2

function score(cards: string[]): Score {
  const values = cards.map(value).sort((a, b) => b - a)
  const groups = new Map<number, number>()

  for (const v of values) {
    groups.set(v, (groups.get(v) ?? 0) + 1)
  }

  const ordered = [...groups.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])
  const counts = ordered.map((group) => group[1])
  const isFive = cards.length === 5
  const isFlush = isFive && new Set(cards.map((card) => card[1])).size === 1
  let straightTop = 0

  if (isFive && groups.size === 5) {
    if (values[0] - values[4] === 4) {
      straightTop = values[0]
    } else if (values[0] === 14 && values[1] === 5) {
      straightTop = 5
    }
  }

  const rest = (skip: number[]) => values.filter((v) => !skip.includes(v))

  if (isFlush && straightTop) return { cat: 8, kickers: [], primary: [straightTop] }
  if (counts[0] === 4) return { cat: 7, kickers: rest([ordered[0][0]]), primary: [ordered[0][0]] }
  if (counts[0] === 3 && counts[1] === 2) {
    return { cat: 6, kickers: [], primary: [ordered[0][0], ordered[1][0]] }
  }
  if (isFlush) return { cat: 5, kickers: [], primary: values }
  if (straightTop) return { cat: 4, kickers: [], primary: [straightTop] }
  if (counts[0] === 3) return { cat: 3, kickers: rest([ordered[0][0]]), primary: [ordered[0][0]] }
  if (counts[0] === 2 && counts[1] === 2) {
    return {
      cat: 2,
      kickers: rest([ordered[0][0], ordered[1][0]]),
      primary: [ordered[0][0], ordered[1][0]],
    }
  }
  if (counts[0] === 2) return { cat: 1, kickers: rest([ordered[0][0]]), primary: [ordered[0][0]] }

  return { cat: 0, kickers: values, primary: [] }
}

function compareLists(a: number[], b: number[]) {
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0)

    if (difference !== 0) return difference
  }

  return 0
}

const compareScores = (a: Score, b: Score) =>
  a.cat - b.cat || compareLists(a.primary, b.primary) || compareLists(a.kickers, b.kickers)

function fiveCardSubsets(cards: string[]) {
  const subsets: string[][] = []
  const chosen: string[] = []
  const walk = (start: number) => {
    if (chosen.length === 5) {
      subsets.push([...chosen])
      return
    }

    for (let index = start; index < cards.length; index += 1) {
      chosen.push(cards[index])
      walk(index + 1)
      chosen.pop()
    }
  }

  walk(0)

  return subsets
}

function bestHand(cards: string[]) {
  if (cards.length <= 5) return score(cards)

  return fiveCardSubsets(cards)
    .map(score)
    .reduce((top, current) => (compareScores(current, top) > 0 ? current : top))
}

function ownedHand(hole: string[], boardCards: string[]) {
  const hand = bestHand([...hole, ...boardCards])
  const boardHand = bestHand(boardCards)

  if (hand.cat > boardHand.cat) return CATEGORIES[hand.cat]
  if (hand.cat === boardHand.cat && compareLists(hand.primary, boardHand.primary) !== 0) {
    return CATEGORIES[hand.cat]
  }

  return null
}

function straightTopOf(cards: string[]) {
  if (cards.length < 5) return 0

  return Math.max(
    0,
    ...fiveCardSubsets(cards)
      .map(score)
      .filter((hand) => hand.cat === 4 || hand.cat === 8)
      .map((hand) => hand.primary[0]),
  )
}

const suitCount = (cards: string[], suit: string) => cards.filter((card) => card[1] === suit).length

function drawFlags(hole: string[], boardCards: string[]) {
  const none = { flush: false, gutshot: false, oesd: false }

  if (boardCards.length < 3 || boardCards.length >= 5) return none

  const all = [...hole, ...boardCards]
  const flush =
    [...SUIT_CHARS].every((suit) => suitCount(all, suit) < 5) &&
    [...SUIT_CHARS].some((suit) => suitCount(all, suit) === 4 && suitCount(hole, suit) >= 1)
  let outs = 0

  if (straightTopOf(all) === 0) {
    const ranksInPlay = new Set(all.map((card) => card[0]))

    for (const rank of 'AKQJT98765432') {
      if (ranksInPlay.has(rank)) continue

      // 'x' is a suit nobody holds, so the extra card can never build a flush.
      if (straightTopOf([...all, `${rank}x`]) > straightTopOf([...boardCards, `${rank}x`])) {
        outs += 1
      }
    }
  }

  return { flush, gutshot: outs === 1, oesd: outs >= 2 }
}

function backdoorFlags(hole: string[], boardCards: string[]) {
  if (boardCards.length !== 3) return { flush: false, straight: false }

  const all = [...hole, ...boardCards]
  const flush = [...SUIT_CHARS].some((suit) => suitCount(all, suit) === 3 && suitCount(hole, suit) >= 1)
  const present = new Set(all.map(value))
  const fromHole = new Set(hole.map(value))

  if (present.has(14)) present.add(1)
  if (fromHole.has(14)) fromHole.add(1)

  let straight = false

  for (let low = 1; low <= 10; low += 1) {
    const window = [low, low + 1, low + 2, low + 3, low + 4]

    if (
      window.filter((v) => present.has(v)).length === 3 &&
      window.some((v) => fromHole.has(v))
    ) {
      straight = true
    }
  }

  return { flush, straight }
}

const PLAYED_BY_EVERYBODY = new Set(['straight', 'flush', 'full_house', 'quads', 'straight_flush'])

const allLabels = getRangeGrid()
  .flat()
  .map((cell) => cell.label)

/** Every class of the grid as concrete hole cards, labelled the way the grid labels them. */
const allCombos = (() => {
  const combos: Array<{ cards: [string, string]; label: string }> = []

  for (let first = 0; first < DECK.length; first += 1) {
    for (let second = first + 1; second < DECK.length; second += 1) {
      const a = DECK[first]
      const b = DECK[second]
      const high = value(a) >= value(b) ? a : b
      const low = high === a ? b : a
      const label =
        value(a) === value(b) ? high[0] + low[0] : high[0] + low[0] + (a[1] === b[1] ? 's' : 'o')

      combos.push({ cards: [a, b], label })
    }
  }

  return combos
})()

function oracleBreakdown(boardCards: string[]) {
  const dead = new Set(boardCards)
  const boardHand = CATEGORIES[bestHand(boardCards).cat]
  const result = {
    air: 0,
    backdoors: {} as Record<string, number>,
    boardPlay: {} as Record<string, number>,
    draws: {} as Record<string, number>,
    live: 0,
    made: {} as Record<string, number>,
  }
  const add = (target: Record<string, number>, key: string) => {
    target[key] = (target[key] ?? 0) + 1
  }

  for (const combo of allCombos) {
    if (combo.cards.some((card) => dead.has(card))) continue

    result.live += 1

    const hole = [...combo.cards]
    const owned = ownedHand(hole, boardCards)
    const playsBoard = owned === null && PLAYED_BY_EVERYBODY.has(boardHand)
    const draw = drawFlags(hole, boardCards)
    const backdoor = backdoorFlags(hole, boardCards)

    if (owned !== null) add(result.made, owned)
    if (playsBoard) add(result.boardPlay, boardHand)
    if (draw.flush) add(result.draws, 'flush_draw')
    if (draw.oesd) add(result.draws, 'oesd')
    if (draw.gutshot) add(result.draws, 'gutshot')
    if (draw.flush && (draw.oesd || draw.gutshot)) add(result.draws, 'combo_draw')
    if (backdoor.flush) add(result.backdoors, 'backdoor_flush')
    if (backdoor.straight) add(result.backdoors, 'backdoor_straight')

    if (
      owned === null &&
      !playsBoard &&
      !draw.flush &&
      !draw.oesd &&
      !draw.gutshot &&
      !backdoor.flush &&
      !backdoor.straight
    ) {
      result.air += 1
    }
  }

  return result
}

function libraryBreakdown(boardCards: string[]) {
  const slots = [...boardCards, '', '', '', '', ''].slice(0, 5) as Array<CardCode | ''>
  const analysis = analyzeRange(allLabels, slots)
  const toRecord = (summaries: Array<{ category: string; count: number }>) =>
    Object.fromEntries(summaries.map((summary) => [summary.category, summary.count]))

  return {
    air: analysis.emptySummary?.count ?? 0,
    backdoors: toRecord(analysis.backdoorSummaries),
    boardPlay: analysis.boardPlaySummary
      ? { [analysis.boardPlaySummary.category]: analysis.boardPlaySummary.count }
      : {},
    draws: toRecord(analysis.drawSummaries),
    live: analysis.liveComboCount,
    made: toRecord(analysis.madeHandSummaries),
  }
}

// The boards the audit found wrong, plus the corners of each rule (paired, trips, quads, two
// pair, board flush, board straight, wheel, broadway, four to a flush or a straight on the
// turn, monotone and connected flops) and a seeded handful of random boards per street.
const FIXED_BOARDS: string[][] = [
  ['9h', '9d', '4c'],
  ['Kh', 'Kd', '8c', '5s', '2d'],
  ['Ks', '7s', '2s', '9s', 'Js'],
  ['5h', '6d', '7c', '8s', '9h'],
  ['Kh', 'Kd', 'Kc', '7s', '7d'],
  ['Ah', 'Ad', '7c'],
  ['7h', '7d', '7c'],
  ['Ks', '7s', '2s'],
  ['Ks', '7s', '2s', '9s'],
  ['5h', '6d', '7c', '8s'],
  ['9h', 'Td', 'Jc'],
  ['Ah', 'Kd', '7c'],
  ['Kh', 'Kd', '8c', '8s'],
  ['Kh', 'Kd', 'Kc', 'Ks', '2d'],
  ['Ah', '2d', '3c'],
  ['Ah', '2d', '3c', '4s'],
  ['Ah', '2d', '3c', '4s', '5h'],
  ['2h', '3d', '4c', 'Ks'],
  ['6h', '7h', '8h', '9h', 'Th'],
  ['Ts', 'Js', 'Qs', 'Ks', '2d'],
  ['2s', '3s', '4s', '5s', '9d'],
  ['Kh', 'Kd', '8c', '8s', '5d'],
]

function randomBoards() {
  let seed = 424242
  const next = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296

    return seed / 4294967296
  }
  const boards: string[][] = []

  for (const size of [3, 4, 5]) {
    for (let count = 0; count < 4; count += 1) {
      const pool = [...DECK]
      const cards: string[] = []

      for (let index = 0; index < size; index += 1) {
        cards.push(pool.splice(Math.floor(next() * pool.length), 1)[0])
      }

      boards.push(cards)
    }
  }

  return boards
}

describe('analyzeRange against a brute-force evaluator', () => {
  it('builds all 1326 combos in 169 classes and knows the two-pair trap', () => {
    expect(allCombos).toHaveLength(1326)
    expect(new Set(allCombos.map((combo) => combo.label)).size).toBe(169)
    expect(ownedHand(['Ah', 'Ad'], ['Kh', 'Kd', '8c', '8s'])).toBe('two_pair')
    expect(ownedHand(['5h', '5d'], ['Kh', 'Kd', '8c', '8s'])).toBeNull()
  })

  it.each([...FIXED_BOARDS, ...randomBoards()].map((cards) => [cards.join(' '), cards] as const))(
    'matches on every class for board %s',
    (_name, boardCards) => {
      expect(libraryBreakdown([...boardCards])).toEqual(oracleBreakdown([...boardCards]))
    },
    120_000,
  )
})
