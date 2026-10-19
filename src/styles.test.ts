import { describe, expect, it } from 'vitest'
import indexHtml from '../index.html?raw'
import appCss from './App.css?raw'
import indexCss from './index.css?raw'

// jsdom does no layout, so these only guard the stylesheet text against the specific
// regressions found in the UI audit. What the CSS actually does on a page (anchor landing,
// ring visible, target sizes) is measured in a real browser by tests/smoke.spec.ts.

function withoutComments(css: string) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

type Rule = { body: string; selector: string }

/** Innermost `selector { body }` blocks, including the ones inside @media. */
function rulesOf(css: string): Rule[] {
  return Array.from(withoutComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)).map((match) => ({
    body: match[2],
    selector: match[1].trim().replace(/\s+/g, ' '),
  }))
}

describe('stylesheet', () => {
  it('does not use content-visibility, which broke hero-chip anchors and page height', () => {
    expect(withoutComments(appCss)).not.toMatch(/content-visibility/)
    expect(withoutComments(appCss)).not.toMatch(/contain-intrinsic/)
    expect(withoutComments(indexCss)).not.toMatch(/content-visibility/)
  })

  it('never removes the focus outline of a control without drawing another one', () => {
    // .adv-toggle and .board-field select belong to the parked equity mode, which stays as is.
    const parked = ['.adv-toggle:focus-visible', '.board-field select:focus-visible']
    const offenders = [...rulesOf(appCss), ...rulesOf(indexCss)].filter(
      (rule) =>
        rule.selector.includes(':focus-visible') &&
        /outline(-style)?\s*:\s*(none|0)\b/.test(rule.body) &&
        !parked.some((name) => rule.selector.includes(name)),
    )

    expect(offenders.map((rule) => rule.selector)).toEqual([])
  })

  it('draws one solid focus ring of at least 2px on everything focusable', () => {
    const global = rulesOf(indexCss).find((rule) => rule.selector === ':focus-visible')

    expect(global).toBeDefined()

    const width = /outline:\s*(\d+(?:\.\d+)?)px solid/.exec(global?.body ?? '')

    expect(Number(width?.[1])).toBeGreaterThanOrEqual(2)
    expect(global?.body).toMatch(/outline-offset:\s*[1-9]/)
  })

  it('gives the focus ring a light colour on the dark felt panels', () => {
    const dark = rulesOf(indexCss).find((rule) => rule.selector.includes('.hero-focus :focus-visible'))

    expect(dark?.body).toMatch(/outline-color:\s*var\(--gold\)/)
  })

  it('loads the fonts from the document head, not through a CSS @import', () => {
    expect(indexCss).not.toMatch(/@import/)
    expect(appCss).not.toMatch(/@import/)
    expect(indexHtml).toMatch(/<link\s+rel="preconnect"\s+href="https:\/\/fonts\.googleapis\.com"\s*\/>/)
    expect(indexHtml).toMatch(
      /<link\s+rel="preconnect"\s+href="https:\/\/fonts\.gstatic\.com"\s+crossorigin\s*\/>/,
    )

    const stylesheet = /<link\s+rel="stylesheet"\s+href="([^"]+)"/.exec(indexHtml)?.[1] ?? ''

    expect(stylesheet).toContain('https://fonts.googleapis.com/css2?')
    expect(stylesheet).toContain('family=Manrope:wght@400;500;700;800')
    expect(stylesheet).toContain('family=Prata')
    expect(stylesheet).toContain('display=swap')
  })

  // The labels collide when the slider is narrow, and its width is not the viewport width:
  // 359px of scale at a 421px phone (gap 0.6px), 434px in the two-column desktop at 990px.
  // The rule follows the scale's own width; tests/smoke.spec.ts measures the real gaps.
  it('drops the minor slider labels when the slider scale itself is narrow', () => {
    const css = withoutComments(appCss)
    const scale = rulesOf(appCss).find((candidate) => candidate.selector === '.slider-scale')
    const query = /@container \(max-width: ([\d.]+)rem\)\s*\{\s*\.slider-scale-mark\.minor\s*\{([^}]*)\}/.exec(
      css,
    )

    expect(scale?.body).toMatch(/container-type:\s*inline-size/)
    expect(query?.[2]).toMatch(/display:\s*none/)
    // 448px at the default font size: 8px between "1%" and "25%" at the edge.
    expect(Number(query?.[1])).toBeGreaterThanOrEqual(28)
    expect(css).not.toMatch(/@media \(max-width: 420px\)\s*\{\s*\.slider-scale-mark\.minor/)
  })

  it('does not let a flex basis turn into the height of a drill or Igor field on a phone', () => {
    const rule = rulesOf(appCss).find(
      (candidate) =>
        candidate.selector.includes('.quick-drill-controls > .compact-field') &&
        candidate.selector.includes('.inline-fields > .compact-field'),
    )

    expect(rule?.body).toMatch(/flex:\s*0 0 auto/)
  })

  it('wraps each suit of the card picker into two rows of cells at least 40px tall on a phone', () => {
    const css = withoutComments(appCss)
    const block = /@media \(max-width: 600px\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''

    expect(block).toMatch(/\.card-picker-row\s*\{[^}]*grid-template-columns:\s*\d+px repeat\(7,/)
    expect(block).toMatch(/\.card-picker-suit\s*\{[^}]*grid-row:\s*span 2/)

    const minHeight = /\.card-picker-cell\s*\{[^}]*min-height:\s*(\d+)px/.exec(block)?.[1]

    expect(Number(minHeight)).toBeGreaterThanOrEqual(40)
  })
})
