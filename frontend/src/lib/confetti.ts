// A small canvas confetti burst for the podium reveal. No dependency: a few
// dozen particles with gravity and drag, drawn on a full-screen canvas that
// removes itself when the last particle falls off screen.

type Shape = 'rect' | 'heart'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  rotation: number
  spin: number
  color: string
  shape: Shape
}

const PALETTE = ['#4f46e5', '#f5b400', '#22c55e', '#ec4899', '#06b6d4', '#f97316']
const HEART_PALETTE = ['#ec4899', '#f43f5e', '#fb7185', '#e11d48']

export function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/** Fires a burst from (x, y), given as fractions of the window. Does nothing with reduced motion. */
export function confetti({ x = 0.5, y = 0.6, count = 140, hearts = false }: { x?: number; y?: number; count?: number; hearts?: boolean } = {}) {
  if (prefersReducedMotion()) return

  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '1000' })
  const dpr = window.devicePixelRatio || 1
  canvas.width = window.innerWidth * dpr
  canvas.height = window.innerHeight * dpr
  // Full screen puts only one element on top; attach there so the burst is visible.
  ;(document.fullscreenElement ?? document.body).appendChild(canvas)
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)

  const originX = x * window.innerWidth
  const originY = y * window.innerHeight
  const palette = hearts ? HEART_PALETTE : PALETTE
  const particles: Particle[] = Array.from({ length: count }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9
    const speed = 9 + Math.random() * 11
    return {
      x: originX,
      y: originY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: hearts ? 14 + Math.random() * 12 : 7 + Math.random() * 7,
      rotation: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.3,
      color: palette[Math.floor(Math.random() * palette.length)],
      shape: hearts ? 'heart' : 'rect',
    }
  })

  const frame = () => {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)
    let alive = 0
    for (const p of particles) {
      p.vx *= 0.985
      p.vy = p.vy * 0.985 + 0.32
      p.x += p.vx
      p.y += p.vy
      p.rotation += p.spin
      if (p.y < window.innerHeight + 40) alive++
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rotation)
      ctx.fillStyle = p.color
      if (p.shape === 'heart') drawHeart(ctx, p.size)
      else ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
      ctx.restore()
    }
    if (alive > 0) requestAnimationFrame(frame)
    else canvas.remove()
  }
  requestAnimationFrame(frame)
}

function drawHeart(ctx: CanvasRenderingContext2D, size: number) {
  const s = size / 2
  ctx.beginPath()
  ctx.moveTo(0, s * 0.6)
  ctx.bezierCurveTo(-s * 1.2, -s * 0.2, -s * 0.5, -s * 1.1, 0, -s * 0.4)
  ctx.bezierCurveTo(s * 0.5, -s * 1.1, s * 1.2, -s * 0.2, 0, s * 0.6)
  ctx.fill()
}
