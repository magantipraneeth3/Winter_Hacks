import { useEffect, useRef } from 'react'

export default function SantaFlight() {
  const flightRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const flight = flightRef.current
    if (!flight) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    let pauseTimer = 0
    let startTime = performance.now()
    let lastFrameTime = startTime
    let progressAtPause = 0
    let flightDuration = 20_000 + Math.random() * 4_000
    let pauseUntil = 0
    let paused = document.hidden
    let viewportWidth = window.innerWidth
    let startX = getFlightStart()

    function getFlightStart() {
      return -window.innerWidth * 0.28
    }

    const setFlightPosition = (progress: number) => {
      const eased = progress * progress * (3 - 2 * progress)
      const x = startX + eased * (viewportWidth + 24 - startX)
      const y = Math.sin(progress * Math.PI * 2) * 11 + Math.sin(progress * Math.PI * 4) * 3
      const rotation = Math.sin(progress * Math.PI * 2) * 1.35 - Math.cos(progress * Math.PI) * 0.35
      const scale = 0.96 + Math.sin(progress * Math.PI) * 0.06

      flight.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${rotation}deg) scale(${scale})`
      flight.style.opacity = String(0.82 + Math.sin(progress * Math.PI) * 0.16)
    }

    const animate = (time: number) => {
      frame = 0
      if (paused) return

      lastFrameTime = time

      const progress = Math.min((time - startTime) / flightDuration, 1)
      setFlightPosition(progress)
      if (progress === 1) {
        progressAtPause = 0
        flight.style.opacity = '0'
        flight.style.transform = `translate3d(${-viewportWidth * 0.22}px, 0, 0) rotate(0deg) scale(.96)`
        const pauseDuration = 2_000 + Math.random() * 2_000
        pauseUntil = time + pauseDuration
        pauseTimer = window.setTimeout(() => {
          pauseTimer = 0
          pauseUntil = 0
          startTime = performance.now()
          lastFrameTime = startTime
          flightDuration = 20_000 + Math.random() * 4_000
          if (!paused) frame = window.requestAnimationFrame(animate)
        }, pauseDuration)
        return
      }

      frame = window.requestAnimationFrame(animate)
    }

    const resize = () => {
      viewportWidth = window.innerWidth
      startX = getFlightStart()
    }

    const onVisibilityChange = () => {
      paused = document.hidden
      if (paused) {
        if (pauseUntil === 0) progressAtPause = Math.min((performance.now() - startTime) / flightDuration, 1)
        window.cancelAnimationFrame(frame)
        window.clearTimeout(pauseTimer)
        frame = 0
        pauseTimer = 0
        return
      }
      lastFrameTime = performance.now()
      if (pauseUntil > lastFrameTime) {
        pauseTimer = window.setTimeout(() => {
          pauseTimer = 0
          pauseUntil = 0
          startTime = performance.now()
          flightDuration = 20_000 + Math.random() * 4_000
          if (!paused) frame = window.requestAnimationFrame(animate)
        }, pauseUntil - lastFrameTime)
      } else {
        startTime = lastFrameTime - progressAtPause * flightDuration
        frame = window.requestAnimationFrame(animate)
      }
    }

    if (reducedMotion) {
      flight.classList.add('santa-flight--still')
      return () => flight.classList.remove('santa-flight--still')
    }

    setFlightPosition(0)
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', onVisibilityChange)
    if (!paused) frame = window.requestAnimationFrame(animate)

    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(pauseTimer)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  return (
    <div ref={flightRef} className="santa-flight" aria-hidden="true">
      <span className="sleigh-magic-trail" />
      <svg className="sleigh-art" viewBox="0 0 520 180" fill="none">
        <defs>
          <linearGradient id="sleigh-body" x1="42" y1="105" x2="270" y2="158" gradientUnits="userSpaceOnUse">
            <stop stopColor="#B82032" />
            <stop offset="1" stopColor="#102C4A" />
          </linearGradient>
          <linearGradient id="sleigh-gold" x1="30" y1="145" x2="286" y2="145" gradientUnits="userSpaceOnUse">
            <stop stopColor="#B99549" />
            <stop offset=".48" stopColor="#F4DF9F" />
            <stop offset="1" stopColor="#B99549" />
          </linearGradient>
        </defs>
        <g className="sleigh-reindeer" stroke="#E8C879" strokeLinecap="round" strokeLinejoin="round">
          <path d="M351 93c13-8 35-8 48 1l17 12-13 9-30-4-17 8-7-8 12-8-10-10Z" fill="#102C4A" strokeWidth="2" />
          <path d="m404 95 5-18 10-10m-9 14 12-3m-44 36-4 19m21-17 7 18m-49-34-12-8m3 2 3-13 7-7m-6 10-10-2m4 8-6 8" strokeWidth="2.4" />
          <circle cx="414" cy="93" r="1.8" fill="#E8C879" stroke="none" />
          <path d="M435 90c10-7 24-7 33 0l11 9-10 7-20-3-11 7-5-7 8-7-6-6Z" fill="#102C4A" strokeWidth="1.8" />
          <path d="m472 91 5-15 9-8m-8 12 11-2m-42 30-3 15m18-13 5 14m-45-32-10-7m3 1 3-11 6-6m-5 9-9-2" strokeWidth="2" />
          <circle cx="480" cy="89" r="1.5" fill="#E8C879" stroke="none" />
        </g>
        <path d="M44 107h213l-20 27c-8 11-20 17-38 17H97c-29 0-48-14-57-40l4-9Z" fill="url(#sleigh-body)" stroke="#E8C879" strokeWidth="2" />
        <path d="M47 108h209M31 143c15 17 42 23 81 23h86c29 0 48-10 58-26m-211 0c-13 4-23 2-31-5" stroke="url(#sleigh-gold)" strokeWidth="4" strokeLinecap="round" />
        <path d="M67 110c-9-18-1-31 13-38l11 5c-10 9-13 18-10 33" stroke="#E8C879" strokeWidth="4" strokeLinecap="round" />
        <g>
          <path d="M94 77h48v32H94z" fill="#0D6847" stroke="#E8C879" strokeWidth="1.5" />
          <path d="M114 77h8v32h-8zM94 88h48v6H94z" fill="#E8C879" />
          <path d="M156 68h39v41h-39z" fill="#B82032" stroke="#E8C879" strokeWidth="1.5" />
          <path d="M172 68h7v41h-7zM156 82h39v6h-39z" fill="#E8C879" />
          <path d="M107 76c-8-8 3-14 10-3 7-11 18-5 10 3m51-9c-7-8 2-13 7-3 6-10 15-4 8 3" stroke="#E8C879" strokeWidth="2" />
        </g>
        <g className="sleigh-santa">
          <path d="M191 62c-1-16 10-26 24-26 13 0 22 11 20 26l-7 20h-27l-10-20Z" fill="#F4FAFF" />
          <path d="M188 59c2-20 16-31 33-27 10 2 17 11 17 21-12-1-19-6-23-14-5 10-15 17-27 20Z" fill="#B82032" />
          <path d="M211 30c-3-7 3-12 9-10 6 2 5 9 0 11" fill="#F4FAFF" />
          <path d="M193 65c4 11 11 16 22 17 10-2 17-8 20-18-2 19-9 31-20 33-12-2-19-13-22-32Z" fill="#F4FAFF" />
          <path d="M194 78c-13 5-20 15-20 27h57c0-15-8-24-19-28-5 4-12 4-18 1Z" fill="#B82032" />
          <path d="M185 84c-11 5-16 15-13 22h12l12-16m31-5c13 4 19 12 19 21h-14l-11-12" fill="#F4FAFF" />
          <path d="M187 109h15l-3 8h-17c-4 0-5-5-1-7l6-1Zm30 0h15l7 3c4 2 2 6-2 6h-21l1-9Z" fill="#102C4A" />
          <path d="M207 58h2m12 0h2" stroke="#071426" strokeWidth="2.4" strokeLinecap="round" />
        </g>
        <path d="M261 112c24 0 43-6 59-15m-4 0 10 2-4 8m-7-10 3-9" stroke="#E8C879" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    </div>
  )
}
