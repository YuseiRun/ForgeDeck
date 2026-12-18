import { describe, expect, it } from 'vitest'
import { resolveSwipe } from '../gestures'

const WIDTH = 800

describe('resolveSwipe', () => {
  it('goes back when swiping inward from the left edge', () => {
    expect(resolveSwipe({ x: 10, y: 200 }, { x: 120, y: 215 }, WIDTH)).toBe('back')
  })

  it('tolerates vertical drift on an edge swipe', () => {
    expect(resolveSwipe({ x: 5, y: 100 }, { x: 90, y: 150 }, WIDTH)).toBe('back')
  })

  it('goes forward when swiping inward from the right edge', () => {
    expect(resolveSwipe({ x: 790, y: 200 }, { x: 680, y: 205 }, WIDTH)).toBe('forward')
  })

  it('ignores short edge touches', () => {
    expect(resolveSwipe({ x: 10, y: 200 }, { x: 40, y: 200 }, WIDTH)).toBeNull()
  })

  it('handles plain horizontal swipes anywhere', () => {
    expect(resolveSwipe({ x: 300, y: 200 }, { x: 420, y: 205 }, WIDTH)).toBe('back')
    expect(resolveSwipe({ x: 500, y: 200 }, { x: 380, y: 205 }, WIDTH)).toBe('forward')
  })

  it('leaves vertical scrolling alone', () => {
    expect(resolveSwipe({ x: 400, y: 100 }, { x: 420, y: 300 }, WIDTH)).toBeNull()
  })
})
