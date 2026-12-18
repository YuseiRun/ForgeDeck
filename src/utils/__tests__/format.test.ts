import { describe, expect, it } from 'vitest'
import { contrastText, formatCount, initials, stripMarkdown, withAlpha } from '../format'

describe('format utils', () => {
  it('formats counts', () => {
    expect(formatCount(999)).toBe('999')
    expect(formatCount(1200)).toBe('1.2k')
    expect(formatCount(42000)).toBe('42k')
  })

  it('picks readable text colors', () => {
    expect(contrastText('#ffffff')).toBe('#0b0d10')
    expect(contrastText('#000000')).toBe('#ffffff')
  })

  it('makes initials', () => {
    expect(initials('Forge Deck')).toBe('FD')
    expect(initials('chad')).toBe('CH')
    expect(initials()).toBe('??')
  })

  it('adds alpha to hex colors', () => {
    expect(withAlpha('#ff0000', 0.5)).toBe('rgba(255, 0, 0, 0.5)')
    expect(withAlpha('nope', 0.5)).toBe('nope')
  })

  it('strips markdown for previews', () => {
    expect(stripMarkdown('## Title\n\n```js\nconst x = 1\n```\nSome **bold** [link](https://x.y)')).toBe(
      'Title Some bold link',
    )
  })
})
