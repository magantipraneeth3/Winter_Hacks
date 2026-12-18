import { useEffect, useRef } from 'react'

type SnowParticle = {
  x: number
  y: number
  size: number
  speed: number
  drift: number
  phase: number
  opacity: number
  depth: 0 | 1 | 2
  rotation: number
  rotationSpeed: number
}

export default function Snowfall() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return
    const drawingContext = context

    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
    let reducedMotion = motionPreference.matches
    let particles: SnowParticle[] = []
    let width = 0
    let height = 0
    let frame = 0
    let windTime = 0
    let pointerDrift = 0
    let previousTime = performance.now()
    let hidden = document.hidden

    const createParticle = (initial = false): SnowParticle => {
      const sample = Math.random()
      const depth = (sample > 0.91 ? 2 : sample > 0.56 ? 1 : 0) as 0 | 1 | 2
      const size = depth === 0
        ? 1 + Math.random() * 1.1
        : depth === 1
          ? 1.7 + Math.random() * 1.5
          : 2.8 + Math.random() * 1.8
      return {
        x: Math.random() * width,
        y: initial ? Math.random() * height : -size * 3,
        size,
        speed: depth === 0 ? 16 + Math.random() * 18 : depth === 1 ? 28 + Math.random() * 27 : 45 + Math.random() * 34,
        drift: depth === 0 ? 4 + Math.random() * 7 : depth === 1 ? 8 + Math.random() * 11 : 12 + Math.random() * 16,
        phase: Math.random() * Math.PI * 2,
        opacity: depth === 0 ? 0.36 + Math.random() * 0.24 : depth === 1 ? 0.48 + Math.random() * 0.28 : 0.62 + Math.random() * 0.3,
        depth,
        rotation: Math.random() * Math.PI,
        rotationSpeed: (Math.random() - 0.5) * (depth === 2 ? 1.1 : 0.7),
      }
    }

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      width = rect.width
      height = rect.height
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5)
      canvas.width = Math.round(width * pixelRatio)
      canvas.height = Math.round(height * pixelRatio)
      drawingContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)

      const baseCount = width < 620 ? 190 : width < 1024 ? 300 : 420
      const lowEndDevice = (navigator.hardwareConcurrency || 8) <= 4
      const count = reducedMotion
        ? 24
        : Math.round(baseCount * (lowEndDevice ? 0.68 : 1))
      particles = Array.from({ length: count }, () => createParticle(true))
    }

    const drawFlake = (particle: SnowParticle) => {
      const arms = particle.depth === 0 ? 4 : 6
      drawingContext.beginPath()
      for (let arm = 0; arm < arms; arm += 1) {
        const angle = (Math.PI * 2 * arm) / arms
        const endX = Math.cos(angle) * particle.size
        const endY = Math.sin(angle) * particle.size
        drawingContext.moveTo(0, 0)
        drawingContext.lineTo(endX, endY)

        if (particle.depth === 0) continue
        const branchX = Math.cos(angle) * particle.size * 0.62
        const branchY = Math.sin(angle) * particle.size * 0.62
        for (const direction of [-1, 1]) {
          const branchAngle = angle + direction * 0.78
          drawingContext.moveTo(branchX, branchY)
          drawingContext.lineTo(
            branchX + Math.cos(branchAngle) * particle.size * 0.34,
            branchY + Math.sin(branchAngle) * particle.size * 0.34,
          )
        }
      }
      drawingContext.stroke()
      drawingContext.beginPath()
      drawingContext.arc(0, 0, Math.max(0.45, particle.size * 0.16), 0, Math.PI * 2)
      drawingContext.fill()
    }

    function draw(time: number) {
      frame = 0
      if (hidden) return

      const elapsed = Math.min((time - previousTime) / 1000, 0.05)
      previousTime = time
      if (!reducedMotion) windTime += elapsed
      drawingContext.clearRect(0, 0, width, height)

      for (let index = 0; index < particles.length; index += 1) {
        const particle = particles[index]
        if (!reducedMotion) {
          const gust = Math.sin(windTime * 0.38 + particle.phase) * particle.drift
          const breeze = Math.sin(windTime * 0.16 + particle.phase * 1.7) * particle.drift * 0.42
          const parallax = pointerDrift * (particle.depth === 0 ? 0.12 : particle.depth === 1 ? 0.26 : 0.42)
          particle.x += (gust + breeze + parallax) * elapsed
          particle.y += particle.speed * elapsed
          particle.rotation += particle.rotationSpeed * elapsed
        }

        if (particle.y > height + particle.size * 3) {
          particles[index] = createParticle()
          continue
        }
        if (particle.x < -particle.size * 2) particle.x = width + particle.size
        if (particle.x > width + particle.size * 2) particle.x = -particle.size

        const overContent = particle.x > width * 0.2
          && particle.x < width * 0.94
          && particle.y > height * 0.12
          && particle.y < height * 0.9
        drawingContext.save()
        drawingContext.globalAlpha = particle.opacity * (overContent ? 0.76 : 1)
        drawingContext.translate(particle.x, particle.y)
        drawingContext.rotate(particle.rotation)
        drawingContext.strokeStyle = particle.depth === 2 ? '#F5F3F8' : '#DCEEFF'
        drawingContext.fillStyle = '#F5F3F8'
        drawingContext.lineWidth = Math.max(0.55, particle.size * 0.12)
        drawingContext.lineCap = 'round'
        if (particle.depth === 2) {
          drawingContext.shadowColor = 'rgba(245,243,248,.72)'
          drawingContext.shadowBlur = particle.size * 1.4
        }
        drawFlake(particle)
        drawingContext.restore()
      }

      if (!reducedMotion) frame = window.requestAnimationFrame(draw)
    }

    const handleVisibility = () => {
      hidden = document.hidden
      if (hidden) {
        window.cancelAnimationFrame(frame)
        frame = 0
      } else if (!frame) {
        previousTime = performance.now()
        frame = window.requestAnimationFrame(draw)
      }
    }

    const handleMotionPreference = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches
      resize()
      window.cancelAnimationFrame(frame)
      frame = 0
      if (!hidden) frame = window.requestAnimationFrame(draw)
    }

    const handlePointer = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') {
        pointerDrift = (event.clientX / Math.max(width, 1) - 0.5) * 12
      }
    }

    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', handlePointer, { passive: true })
    document.addEventListener('visibilitychange', handleVisibility)
    motionPreference.addEventListener('change', handleMotionPreference)
    if (!hidden) frame = window.requestAnimationFrame(draw)

    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', handlePointer)
      document.removeEventListener('visibilitychange', handleVisibility)
      motionPreference.removeEventListener('change', handleMotionPreference)
    }
  }, [])

  return <canvas ref={canvasRef} className="snowfall-canvas" aria-hidden="true" />
}
