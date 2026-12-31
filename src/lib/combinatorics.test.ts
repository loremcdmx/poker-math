import { describe, expect, it } from 'vitest'
import {
  analyzeRange,
  expandRangeCell,
  expandWeightedRangeSelection,
  getPresetRangeCells,
  getRangeGrid,
  type CardCode,
  type RangeAnalysis,
} from './combinatorics'

const allHands = getRangeGrid()
  .flat()
  .map((cell) => cell.label)

type Slots = Array<CardCode | ''>

function board(...cards: CardCode[]): Slots {
  return [...cards, '', '', '', '', ''].slice(0, 5) as Slots
}

function countOf<TCategory extends string>(
  summaries: Array<{ category: TCategory; count: number }>,
  category: TCategory,
) {
  return summaries.find((summary) => summary.category === category)?.count ?? 0
}

/** Every category count of a breakdown, so one assertion can pin the whole panel. */
function snapshot(analysis: RangeAnalysis) {
  return {
    air: analysis.emptySummary?.count ?? 0,
    backdoors: Object.fromEntries(analysis.backdoorSummaries.map((s) => [s.category, s.count])),
    boardPlay: analysis.boardPlaySummary
      ? { [analysis.boardPlaySummary.category]: analysis.boardPlaySummary.count }
      : {},
    draws: Object.fromEntries(analysis.drawSummaries.map((s) => [s.category, s.count])),
    live: analysis.liveComboCount,
    made: Object.fromEntries(analysis.madeHandSummaries.map((s) => [s.category, s.count])),
  }
}

describe('combinatorics', () => {
  it('expands standard preflop classes into the right combo counts', () => {
    expect(expandRangeCell('AA')).toHaveLength(6)
    expect(expandRangeCell('AKs')).toHaveLength(4)
    expect(expandRangeCell('AKo')).toHaveLength(12)
  })

  it('applies board blockers to live combos', () => {
    const boardSlots = ['Ah', 'Kd', '7c', '', ''] as const

    expect(analyzeRange(['AKs'], boardSlots).liveComboCount).toBe(2)
    expect(analyzeRange(['AKo'], boardSlots).liveComboCount).toBe(7)
    expect(analyzeRange(['AA'], boardSlots).liveComboCount).toBe(3)
  })

  it('classifies made hands on the board', () => {
    const analysis = analyzeRange(['AKs', 'AKo'], ['Ah', 'Kd', '7c', '', ''])
    const twoPair = analysis.madeHandSummaries.find((summary) => summary.category === 'two_pair')

    expect(twoPair?.count).toBe(9)
  })

  it('detects straight and flush draw overlays', () => {
    const analysis = analyzeRange(['QJs'], ['Ts', '9d', '2s', '', ''])

    expect(analysis.drawSummaries.find((summary) => summary.category === 'oesd')?.count).toBe(4)
    expect(analysis.drawSummaries.find((summary) => summary.category === 'flush_draw')?.count).toBe(1)
    expect(analysis.drawSummaries.find((summary) => summary.category === 'combo_draw')?.count).toBe(1)
  })

  it('classifies wheel and broadway edge draws as one-card gutshots, not OESD', () => {
    const wheelAnalysis = analyzeRange({ A4s: 1 }, ['2h', '3d', '9c', '', ''])
    const broadwayAnalysis = analyzeRange({ QJs: 1 }, ['Ah', 'Kd', '2c', '', ''])

    expect(wheelAnalysis.drawSummaries.find((summary) => summary.category === 'oesd')).toBeUndefined()
    expect(broadwayAnalysis.drawSummaries.find((summary) => summary.category === 'oesd')).toBeUndefined()
    expect(wheelAnalysis.drawSummaries.find((summary) => summary.category === 'gutshot')?.count).toBe(4)
    expect(broadwayAnalysis.drawSummaries.find((summary) => summary.category === 'gutshot')?.count).toBe(4)
  })

  it('supports weighted ranges and reports board texture summaries', () => {
    const analysis = analyzeRange({ AKs: 0.5, AKo: 0.25 }, ['Ah', 'Kd', '7c', '', ''])

    expect(analysis.weightedRawComboCount).toBeCloseTo(5, 6)
    expect(analysis.weightedLiveComboCount).toBeCloseTo(2.75, 6)
    expect(analysis.boardTexture?.tags.map((tag) => tag.label)).toContain('A-high')
    expect(analysis.boardTexture?.pairPlusShare).toBeGreaterThan(0)
  })
})

// All expected numbers in the sections below come from an independent brute-force evaluator
// (every 5-card subset of hole + board scored from scratch, see combinatorics.oracle.test.ts)
// and, where marked, from a hand count. The convention: a combo owns a made hand, a draw or
// a backdoor only when its HOLE cards contribute.
describe('hole cards must contribute (board-only features are nobody\'s hand)', () => {
  it('paired flop 9h 9d 4c: no board-only pair, 364 truly empty hands (COMB-1, CH-01)', () => {
    const analysis = analyzeRange(allHands, board('9h', '9d', '4c'))

    expect(snapshot(analysis)).toEqual({
      air: 364,
      backdoors: { backdoor_flush: 198, backdoor_straight: 432 },
      boardPlay: {},
      draws: {},
      live: 1176,
      // Hand count: quads = the two other nines (1); full house = pocket 44 (3) + one nine and
      // one four (2 x 3 = 6) = 9; trips = a nine with anything else (2 x 44 = 88); two pair =
      // a four with anything else but a nine or a four (3 x 44 = 132) + 11 other pocket pairs
      // (66) = 198. Nothing is a "pair": a pair of nines is on the board.
      made: { full_house: 9, quads: 1, trips: 88, two_pair: 198 },
    })
    expect(countOf(analysis.madeHandSummaries, 'pair')).toBe(0)
    // 296 combos own a hand through a hole card; 880 do not.
    expect(1176 - 296).toBe(880)
  })

  it('river K-K-8-5-2: 576 empty hands, not 0 (COMB-1)', () => {
    const analysis = analyzeRange(allHands, board('Kh', 'Kd', '8c', '5s', '2d'))

    // Hand count: no card of K, 8, 5 or 2 leaves 36 cards of 9 ranks; C(36, 2) = 630 pairs of
    // them, minus the 9 x 6 = 54 pocket pairs, is 576.
    expect(analysis.emptySummary?.count).toBe(576)
    expect(snapshot(analysis).made).toEqual({
      full_house: 27,
      quads: 1,
      trips: 72,
      two_pair: 405,
    })
    expect(analysis.liveComboCount).toBe(1081)
  })

  it('flop A-A-7 and trips 7-7-7 credit only the hole cards (CH-01)', () => {
    const aces = analyzeRange(allHands, board('Ah', 'Ad', '7c'))
    const sevens = analyzeRange(allHands, board('7h', '7d', '7c'))

    // 296 and 120 combos make something with a hole card; the rest are empty or backdoors.
    const owned = (analysis: RangeAnalysis) =>
      analysis.madeHandSummaries.reduce((total, summary) => total + summary.count, 0)

    expect(owned(aces)).toBe(296)
    expect(aces.emptySummary?.count).toBe(377)
    // Hand count for 7-7-7: quads = the last seven with any card (48); full house = any of the
    // 12 other pocket pairs (12 x 6 = 72).
    expect(snapshot(sevens).made).toEqual({ full_house: 72, quads: 48 })
    expect(owned(sevens)).toBe(120)
    expect(sevens.emptySummary?.count).toBe(624)
  })

  it('keeps pocket pairs and improvers that really play on a two-pair board (trap)', () => {
    const turn = board('Kh', 'Kd', '8c', '8s')
    const river = board('Kh', 'Kd', '8c', '8s', '3d')
    const made = (cells: string[], slots: Slots) => snapshot(analyzeRange(cells, slots)).made

    // Pocket aces and queens beat the board's eights: two pair, own hand.
    expect(made(['AA'], turn)).toEqual({ two_pair: 6 })
    expect(made(['QQ'], turn)).toEqual({ two_pair: 6 })
    expect(made(['AA'], river)).toEqual({ two_pair: 6 })
    // Pocket fives and A-Q only repeat K-K-8-8: no hand of their own.
    expect(made(['55'], turn)).toEqual({})
    expect(made(['AQo'], turn)).toEqual({})
    expect(analyzeRange(['55'], turn).emptySummary?.count).toBe(6)
    expect(analyzeRange(['AQo'], river).emptySummary?.count).toBe(12)
    // All five pocket pairs above the eights (not the kings): 5 x 6 = 30 combos, nothing else.
    expect(snapshot(analyzeRange(allHands, turn)).made.two_pair).toBe(30)
  })

  it('river flush board: 338 own a better flush, 2 a straight flush, 741 play the board (COMB-1)', () => {
    const analysis = analyzeRange(allHands, board('Ks', '7s', '2s', '9s', 'Js'))

    // Hand count: 8 spades are live (A Q T 8 6 5 4 3), 340 combos hold one; Q-T and T-8 make a
    // straight flush (2), the other 338 improve the board flush. The 741 = C(39, 2) combos
    // without a spade just play the board's flush.
    expect(snapshot(analysis)).toEqual({
      air: 0,
      backdoors: {},
      boardPlay: { flush: 741 },
      draws: {},
      live: 1081,
      made: { flush: 338, straight_flush: 2 },
    })
    expect(analysis.boardPlaySummary?.examples).toHaveLength(3)
  })

  it('river straight board 5-9: only a ten improves it (178), 903 play the board (COMB-1)', () => {
    const analysis = analyzeRange(allHands, board('5h', '6d', '7c', '8s', '9h'))

    // Hand count: combos with a ten = 1081 - C(43, 2) = 178; the other 903 hold the board's
    // straight and nothing more, and they are not "empty hands" either.
    expect(snapshot(analysis)).toEqual({
      air: 0,
      backdoors: {},
      boardPlay: { straight: 903 },
      draws: {},
      live: 1081,
      made: { straight: 178 },
    })
    expect(analysis.emptySummary).toBeNull()
  })

  it('river full-house board K-K-K-7-7: 36 pairs above the sevens own a better boat (COMB-1)', () => {
    const analysis = analyzeRange(allHands, board('Kh', 'Kd', 'Kc', '7s', '7d'))

    // Hand count: pocket A, Q, J, T, 9, 8 = 6 x 6 = 36 full houses with a higher pair; the last
    // king (46 combos) and the pocket sevens (1) make quads; 1081 - 36 - 47 = 998 play the board.
    expect(snapshot(analysis)).toEqual({
      air: 0,
      backdoors: {},
      boardPlay: { full_house: 998 },
      draws: {},
      live: 1081,
      made: { full_house: 36, quads: 47 },
    })
  })

  it('a board with quads is played by everybody (turn and river)', () => {
    const river = analyzeRange(allHands, board('Kh', 'Kd', 'Kc', 'Ks', '2d'))

    expect(snapshot(river)).toEqual({
      air: 0,
      backdoors: {},
      boardPlay: { quads: 1081 },
      draws: {},
      live: 1081,
      made: {},
    })
  })

  it('flush draw needs a hole card of the suit (COMB-3)', () => {
    // Four spades on the board: 387 combos hold a spade and already have a flush (hand count:
    // C(48, 2) - C(39, 2) = 1128 - 741). Nobody has a flush DRAW.
    const analysis = analyzeRange(allHands, board('Ks', '7s', '2s', '9s'))
    const result = snapshot(analysis)

    expect(result.made.flush).toBe(387)
    expect(result.draws.flush_draw).toBeUndefined()
    expect(result.draws.combo_draw).toBeUndefined()
    // T-J (16), 8-T (16) and 6-8 (16) have two outs; the old code gave 'flush draw 741'.
    expect(result.draws).toEqual({ gutshot: 96, oesd: 48 })
    expect(result.air).toBe(243)
  })

  it('a four-straight board is nobody\'s straight draw (COMB-3)', () => {
    const analysis = analyzeRange(allHands, board('5h', '6d', '7c', '8s'))

    // Hand count: a four or a nine makes a straight (C(48, 2) - C(40, 2) = 348). A ten (and no
    // four or nine) is the only one-out draw: 182 combos with a ten - 32 that also hold a four
    // or a nine = 150. There is no open-ended draw at all; the old code listed 780.
    expect(snapshot(analysis)).toEqual({
      air: 240,
      backdoors: {},
      boardPlay: {},
      draws: { gutshot: 150 },
      live: 1128,
      made: { pair: 378, straight: 348, trips: 12, two_pair: 54 },
    })
    expect(analyzeRange(['AA'], board('5h', '6d', '7c', '8s')).drawSummaries).toEqual([])
  })

  it('still finds a real flush draw: two spades in hand and two on the board', () => {
    // K-s 7-s 2-d with As-5s.
    const analysis = analyzeRange({ A5s: 1 }, board('Ks', '7s', '2d'))

    expect(countOf(analysis.drawSummaries, 'flush_draw')).toBe(1)
  })

  it('backdoors need a hole card: a monotone flop gives no backdoor flush (COMB-4)', () => {
    const analysis = analyzeRange(allHands, board('Ks', '7s', '2s'))
    const result = snapshot(analysis)

    // Hand count: one spade + one other card = 10 x 39 = 390 flush draws; two spades = C(10, 2)
    // = 45 flushes. No spade in the hand means no backdoor.
    expect(result.backdoors.backdoor_flush).toBeUndefined()
    expect(result.draws.flush_draw).toBe(390)
    expect(result.made.flush).toBe(45)
    expect(result.air).toBe(162)
  })

  it('72o on A-K-Q is pure air, not a backdoor (COMB-4)', () => {
    const analysis = analyzeRange({ '72o': 1 }, board('Ah', 'Kd', 'Qc'))

    expect(analysis.backdoorSummaries).toEqual([])
    expect(analysis.emptySummary?.count).toBe(12)
    expect(analysis.emptySummary?.share).toBe(1)
  })

  it('a connected flop 9-T-J is no backdoor straight for hands that ignore it (COMB-4, NEW-1)', () => {
    const analysis = analyzeRange(allHands, board('9h', 'Td', 'Jc'))
    const result = snapshot(analysis)

    // The row means "needs BOTH runners". The first fix flagged every window with exactly
    // three of the hand's ranks and a hole rank in it: 1008. Three groups of that are not
    // backdoors of the hole cards:
    //  - 180 combos whose hole card only repeats a board rank (9, T or J with a 2-5, the pairs
    //    99 TT JJ, and 9-T, 9-J, T-J): 12 classes x 9 + 12 x 3 + 9 + 21 + 6 = 180. The three
    //    ranks of the window are the board's own, so the hole cards add nothing.
    //  - 106 combos whose only window is 6-T (a 6 with a 2-5 or a 6, or a 6 beside a 9, T or J:
    //    4 x 12 + 4 x 4 + 6 + 3 x 9 + 3 x 3 = 106). The 7 and 8 that fill it also hand the
    //    board a J-high straight 7-J, which beats the T-high straight the 6 builds.
    //  - 584 combos that already hold a straight (32) or a one-card straight draw (552): one of
    //    their two "missing" ranks alone already makes the straight, so they do not need both.
    // 1008 - 180 - 106 - 584 = 138 = 122 hands with nothing else + 16 hands with a one-card
    // draw AND a second window that really needs both cards. The expected number comes from
    // an independent oracle that played every two-card runout of every combo on all 22 100
    // flops (written separately from the app and from this file), not from this formula.
    expect(result.backdoors.backdoor_straight).toBe(138)
    expect(result.backdoors.backdoor_flush).toBe(198)
    expect(result.draws).toEqual({ gutshot: 276, oesd: 324 })
    // Air is unaffected by the stricter row: hands dropped from it hold a straight or a draw
    // anyway. Of the 106 above, the empty hands are 62o-65o (4 x 12 = 48) and the spade-spade
    // combo of each of 62s-65s (4; the other suited sixes keep a backdoor flush with a board
    // card). The rest pair a card (66, 96, T6, J6). 78 + 48 + 4 = 130.
    expect(result.air).toBe(130)
  })

  it('T-2 offsuit on 9-T-J: the T only repeats the board T, so there is no backdoor (NEW-1)', () => {
    const analysis = analyzeRange({ T2o: 1 }, board('9h', 'Td', 'Jc'))

    // 3 tens x 3 other-suit twos = 9 combos. The window 7-J holds 9, T, J (all on the board)
    // and the 2 is in no window with them; the 7-8 or Q-K that finish it complete the board's
    // own straight. The old panel printed "Бекдор-стрит 9 комбо · 100%".
    expect(analysis.liveComboCount).toBe(9)
    expect(analysis.backdoorSummaries).toEqual([])
    expect(countOf(analysis.madeHandSummaries, 'pair')).toBe(9)
  })

  it('broadways on Q-J-T: no broadway adds a rank to a window with exactly three (NEW-1)', () => {
    const analysis = analyzeRange(getPresetRangeCells('broadways'), board('Qh', 'Jd', 'Tc'))

    // A broadway hole card is T, J or Q (already on the board, in no new window) or K or A,
    // and with the board's T-J-Q every window it joins (9-K, T-A) holds four ranks or five.
    // The old panel printed 108 of 136 combos (79,4%).
    expect(analysis.liveComboCount).toBe(136)
    expect(analysis.backdoorSummaries.map((summary) => summary.category)).not.toContain(
      'backdoor_straight',
    )
  })

  it('6-2 offsuit on 9-T-J is an empty hand: the only window it fills hands the board a better straight (NEW-1)', () => {
    const analysis = analyzeRange({ '62o': 1 }, board('9h', 'Td', 'Jc'))

    // The 6 sits in the window 6-T (6, 9, T). It needs a 7 and an 8, and then the board itself
    // is 7-8-9-T-J, a J-high straight that beats the T-high one. The 2 reaches nothing.
    expect(analysis.liveComboCount).toBe(12)
    expect(analysis.backdoorSummaries).toEqual([])
    expect(analysis.emptySummary?.count).toBe(12)
  })

  it('A-2 offsuit on 9-T-J is a real backdoor: Q-K gives an ace-high straight the board lacks (NEW-1)', () => {
    const analysis = analyzeRange({ A2o: 1 }, board('9h', 'Td', 'Jc'))

    // Window T-A holds T, J (board) and the hole ace; Q and K make T-J-Q-K-A, while the board
    // alone would only be 9-T-J-Q-K. All 12 combos, no draw, so no air.
    expect(countOf(analysis.backdoorSummaries, 'backdoor_straight')).toBe(12)
    expect(analysis.emptySummary).toBeNull()
  })

  it('the wheel is a window too: A-7 offsuit on 2-3-9 backdoors to a five-high straight (NEW-1)', () => {
    const analysis = analyzeRange({ A7o: 1 }, board('2c', '3d', '9h'))

    // Window A-5 holds the ace, the 2 and the 3; the 4 and 5 make the wheel, and the board
    // 2-3-4-5-9 has no straight. The 7 reaches no other three-rank window.
    expect(countOf(analysis.backdoorSummaries, 'backdoor_straight')).toBe(12)
    expect(analysis.emptySummary).toBeNull()
  })

  it('connected flops: backdoor straight and air agree with the brute-force count (NEW-1)', () => {
    // Every number: an independent oracle played all two-card runouts of all live combos and
    // counted a combo only when it needs BOTH cards for a straight the hole cards take part in
    // (no straight yet, neither card alone makes one). "Все руки", live 1176 each; draws and
    // made hands are the numbers of the first fix.
    const cases = [
      { air: 130, backdoor: 138, flop: ['9h', 'Td', 'Jc'] as const },
      { air: 130, backdoor: 138, flop: ['5h', '6d', '7c'] as const },
      { air: 135, backdoor: 138, flop: ['2s', '3s', '4s'] as const },
      { air: 195, backdoor: 0, flop: ['Qh', 'Jd', 'Tc'] as const },
      { air: 198, backdoor: 96, flop: ['Qs', 'Ks', 'As'] as const },
    ]

    for (const { air, backdoor, flop } of cases) {
      const result = snapshot(analyzeRange(allHands, board(...flop)))

      expect(result.live, flop.join(' ')).toBe(1176)
      // A row with no combos is not printed at all, so the key is absent when the count is 0.
      expect(result.backdoors.backdoor_straight ?? 0, flop.join(' ')).toBe(backdoor)
      expect(result.air, flop.join(' ')).toBe(air)
    }
  })

  it('still flags real backdoor flushes: two suited hole cards or one hole card with two on board', () => {
    // 8-7 suited on K-s 2-d 3-c: the spade, diamond and club combos each have two suited hole
    // cards and one board card of the suit (3); the heart combo has no board card of its suit.
    const suited = analyzeRange({ '87s': 1 }, board('Ks', '2d', '3c'))

    expect(countOf(suited.backdoorSummaries, 'backdoor_flush')).toBe(3)
    expect(suited.emptySummary?.count).toBe(1)
    // A-5 offsuit on K-s 7-s 2-d: A-s with a non-spade five (3) or 5-s with a non-spade ace (3).
    expect(countOf(analyzeRange({ A5o: 1 }, board('Ks', '7s', '2d')).backdoorSummaries, 'backdoor_flush')).toBe(6)
  })

  it('keeps the unpaired control flop exactly as before', () => {
    const analysis = analyzeRange(allHands, board('Ah', 'Kd', '7c'))

    expect(snapshot(analysis)).toEqual({
      air: 78,
      backdoors: { backdoor_flush: 198, backdoor_straight: 718 },
      boardPlay: {},
      draws: { gutshot: 48 },
      live: 1176,
      made: { pair: 420, trips: 9, two_pair: 27 },
    })
  })
})

describe('one denominator for every row (COMB-2, UI-01)', () => {
  it('shares of the default broadways range on A-K-7 are shares of the 153 live combos', () => {
    const analysis = analyzeRange(getPresetRangeCells('broadways'), board('Ah', 'Kd', '7c'))
    const pair = analysis.madeHandSummaries.find((summary) => summary.category === 'pair')

    expect(analysis.weightedLiveComboCount).toBe(153)
    expect(pair?.count).toBe(90)
    expect(pair?.share).toBeCloseTo(90 / 153, 12)
    expect(analysis.madeHandSummaries.find((s) => s.category === 'two_pair')?.share).toBeCloseTo(9 / 153, 12)
    expect(analysis.madeHandSummaries.find((s) => s.category === 'trips')?.share).toBeCloseTo(6 / 153, 12)
    expect(analysis.drawSummaries[0]?.share).toBeCloseTo(48 / 153, 12)
    // 106 of the 153 need both runners for a straight (an independent every-runout oracle);
    // the other 153 - 106 = 47 hold a straight or a one-card draw, or no route at all.
    expect(analysis.backdoorSummaries.find((s) => s.category === 'backdoor_straight')?.share).toBeCloseTo(
      106 / 153,
      12,
    )
  })

  it('all hands on A-K-7 flop: 420 / 1176, not 92%', () => {
    const analysis = analyzeRange(allHands, board('As', 'Kd', '7c'))
    const share = (category: string) =>
      analysis.madeHandSummaries.find((summary) => summary.category === category)?.share

    expect(share('pair')).toBeCloseTo(420 / 1176, 12)
    expect(share('two_pair')).toBeCloseTo(27 / 1176, 12)
    expect(share('trips')).toBeCloseTo(9 / 1176, 12)
    expect(analysis.emptySummary?.share).toBeCloseTo(78 / 1176, 12)
  })

  it('on a river the made hands, the hands that play the board and the empty hands add up to 100%', () => {
    for (const slots of [
      board('As', 'Kd', '7c', '2h', '9c'),
      board('Ks', '7s', '2s', '9s', 'Js'),
      board('5h', '6d', '7c', '8s', '9h'),
      board('9h', '9d', '4c', '4s', '2d'),
    ]) {
      const analysis = analyzeRange(allHands, slots)
      const total =
        analysis.madeHandSummaries.reduce((sum, summary) => sum + summary.share, 0) +
        (analysis.boardPlaySummary?.share ?? 0) +
        (analysis.emptySummary?.share ?? 0)

      expect(total).toBeCloseTo(1, 12)
    }

    // 528 / 1081 pairs on A-K-7-2-9, not 83.4%.
    const river = analyzeRange(allHands, board('As', 'Kd', '7c', '2h', '9c'))
    expect(river.madeHandSummaries.find((s) => s.category === 'pair')?.share).toBeCloseTo(528 / 1081, 12)
    expect(river.emptySummary?.count).toBe(448)
  })

  it('weighted combos keep the same denominator', () => {
    // 83o has no pair, draw or backdoor on a rainbow A-K-7, so all of it is empty.
    const analysis = analyzeRange({ AKs: 0.5, AKo: 0.25, QQ: 1, '83o': 0.5 }, board('Ah', 'Kd', '7c'))
    const live = analysis.weightedLiveComboCount

    // 2.75 (AKs, AKo) + 6 (QQ) + 12 x 0.5 (83o) = 14.75
    expect(live).toBeCloseTo(14.75, 6)
    expect(analysis.emptySummary?.count).toBeCloseTo(6, 6)
    expect(analysis.emptySummary?.share).toBeCloseTo(6 / 14.75, 12)
    for (const summary of analysis.madeHandSummaries) {
      expect(summary.share).toBeCloseTo(summary.count / live, 12)
    }
  })
})

describe('board texture summary follows the hole-card convention (COMB-12)', () => {
  it('counts only hands with their own pair or better on a paired flop', () => {
    const texture = analyzeRange(allHands, board('9h', '9d', '4c')).boardTexture

    expect(texture?.pairPlusShare).toBeCloseTo(296 / 1176, 12)
    expect(texture?.airShare).toBeCloseTo(364 / 1176, 12)
    // Strong made hands: everything owned here is trips or better, or two pair: 296 combos.
    expect(texture?.strongMadeHandShare).toBeCloseTo(296 / 1176, 12)
  })

  it('reads the wheel and low-straight boards as connected', () => {
    const tags = (cards: CardCode[]) =>
      analyzeRange(['AA'], board(...cards)).boardTexture?.tags.map((tag) => tag.label)

    expect(tags(['Ah', '2d', '3c'])).toEqual(['A-high', 'радужный', 'неспаренный', 'связный'])
    expect(tags(['Ah', '5d', '4c'])).toEqual(['A-high', 'радужный', 'неспаренный', 'связный'])
    expect(tags(['2h', '3d', '4c', 'Ks'])).toEqual([
      'broadway-high',
      'радужный',
      'неспаренный',
      'связный',
    ])
    // A-K-7 stays half-connected and a dry K-7-2 stays dry.
    expect(tags(['Ah', 'Kd', '7c'])?.[3]).toBe('полусвязный')
    expect(tags(['Kh', '7d', '2c'])?.[3]).toBe('сухой по стритам')
  })

  it('does not call quads on the board "trips"', () => {
    const tags = analyzeRange(['AA'], board('Kh', 'Kd', 'Kc', 'Ks')).boardTexture?.tags.map(
      (tag) => tag.label,
    )

    expect(tags).toContain('каре на борде')
    expect(tags).not.toContain('трипс на борде')
    expect(
      analyzeRange(['AA'], board('Kh', 'Kd', 'Kc')).boardTexture?.tags.map((tag) => tag.label),
    ).toContain('трипс на борде')
  })
})

describe('range and board validation (COMB-10)', () => {
  it('rejects labels the range grid never produces', () => {
    for (const label of ['AAs', 'AAo', 'ZZ', 'aks', 'AKs ', 'AKoo', 'KAs', 'AK', 'AKx', '', 'A', '1Ys']) {
      expect(() => expandRangeCell(label), label).toThrow('Invalid range cell label')
    }
  })

  it('still accepts every label of the grid', () => {
    const labels = allHands

    expect(labels).toHaveLength(169)
    expect(labels.flatMap((label) => expandRangeCell(label))).toHaveLength(1326)
    expect(expandWeightedRangeSelection(labels)).toHaveLength(1326)
  })

  it('counts a class once when an array names it twice', () => {
    const analysis = analyzeRange(['AA', 'AA'], ['', '', '', '', ''])

    expect(analysis.rawComboCount).toBe(6)
    expect(analysis.selectedCellCount).toBe(1)
  })

  it('rejects invalid, repeated and surplus board cards', () => {
    const range = ['AKs']

    expect(() => analyzeRange(range, ['Xx' as CardCode, 'Kd', '7c', '', ''])).toThrow('Invalid board')
    expect(() => analyzeRange(range, ['ah' as CardCode, 'Kd', '7c', '', ''])).toThrow('Invalid board')
    expect(() => analyzeRange(range, ['Ah', 'Ah', '7c', '', ''])).toThrow('Invalid board')
    expect(() => analyzeRange(range, ['Ah', 'Kd', '7c', '2s', '3s', '4s'])).toThrow('Invalid board')
    expect(analyzeRange(range, ['Ah', 'Kd', '7c', '', '']).board).toEqual(['Ah', 'Kd', '7c'])
  })
})
