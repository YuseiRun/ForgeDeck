export type SwipeAction = 'back' | 'forward' | null

export interface SwipePoint {
  x: number
  y: number
}

/** How close to the screen edge a touch must start to count as an edge swipe. */
export const EDGE_ZONE = 48

const EDGE_THRESHOLD = 45
const SWIPE_THRESHOLD = 70

/**
 * Decides what a touch drag means:
 * - swiping inward from the left edge goes back,
 * - swiping inward from the right edge goes forward,
 * - a plain horizontal swipe anywhere goes back (right) or forward (left).
 * Vertical scrolling always wins over short/diagonal drags.
 */
export const resolveSwipe = (start: SwipePoint, end: SwipePoint, width: number): SwipeAction => {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const absX = Math.abs(dx)
  const absY = Math.abs(dy)

  const fromLeftEdge = start.x <= EDGE_ZONE
  const fromRightEdge = start.x >= width - EDGE_ZONE

  if (fromLeftEdge && dx > 0 && absX >= EDGE_THRESHOLD && absX > absY * 0.7) return 'back'
  if (fromRightEdge && dx < 0 && absX >= EDGE_THRESHOLD && absX > absY * 0.7) return 'forward'

  if (absX < SWIPE_THRESHOLD || absX < absY * 1.5) return null
  return dx > 0 ? 'back' : 'forward'
}
