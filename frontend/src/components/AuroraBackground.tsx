import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import SantaFlight from './SantaFlight'
import Snowfall from './Snowfall'

const WinterScene3D = lazy(() => import('./WinterScene3D'))

const starPositions = [
  'aurora-star--one',
  'aurora-star--two',
  'aurora-star--three',
  'aurora-star--four',
  'aurora-star--five',
  'aurora-star--six',
  'aurora-star--seven',
  'aurora-star--eight',
]

function WinterTree({ className }: { className: string }) {
  return (
    <svg className={`winter-tree ${className}`} viewBox="0 0 200 330" aria-hidden="true">
      <path d="M92 264h16l8 57H84l8-57Z" fill="#111329" />
      <path d="m100 25-28 60 15-5-35 54 18-5-38 53 24-5-41 56 65-10v57h40v-57l65 10-41-56 24 5-38-53 18 5-35-54 15 5-28-60Z" fill="#111329" />
      <path d="m100 45-22 52 13-5-28 45 15-4-31 45 20-5-35 48 53-8v48h30v-48l53 8-35-48 20 5-31-45 15 4-28-45 13 5-22-52Z" fill="#1D5A46" />
      <path d="m100 66-16 39 12-4-22 37 13-3-24 34 16-4-28 37 49-7v30h20v-30l49 7-28-37 16 4-24-34 13 3-22-37 12 4-16-39Z" fill="#1D5A46" opacity=".9" />
      <path d="M74 89c13 6 24 8 26-4 3 13 15 12 27 5M63 139c14 8 31 11 37-3 7 15 25 11 37 4M49 190c18 9 37 11 51-4 14 15 34 12 51 4M36 241c20 8 43 11 64-5 21 16 44 13 64 5" fill="none" stroke="#DCEEFF" strokeLinecap="round" strokeLinejoin="round" strokeWidth="5" opacity=".8" />
      <path d="M57 147c19-15 45-17 88 0s28 30-7 32-65 0-91 14-18 25 18 29 60 0 88 12" fill="none" stroke="#E8C879" strokeLinecap="round" strokeWidth="2" opacity=".78" />
      <circle className="tree-light tree-light--gold" cx="70" cy="142" r="3.3" />
      <circle className="tree-light tree-light--warm" cx="116" cy="137" r="3" />
      <circle className="tree-light tree-light--gold" cx="96" cy="177" r="3.4" />
      <circle className="tree-light tree-light--red" cx="58" cy="202" r="3.2" />
      <circle className="tree-light tree-light--warm" cx="143" cy="198" r="3.2" />
      <circle className="tree-light tree-light--gold" cx="89" cy="220" r="3.3" />
      <circle className="tree-light tree-light--red" cx="135" cy="235" r="3.3" />
      <circle className="tree-light tree-light--warm" cx="69" cy="245" r="3" />
      <circle cx="80" cy="119" r="4.3" fill="#B82032" stroke="#E8C879" strokeWidth="1.5" />
      <circle cx="130" cy="166" r="4.5" fill="#E8C879" stroke="#F4FAFF" strokeWidth="1.5" />
      <circle cx="68" cy="179" r="4" fill="#102C4A" stroke="#DCEEFF" strokeWidth="1.3" />
      <circle cx="119" cy="207" r="4.2" fill="#B82032" stroke="#E8C879" strokeWidth="1.5" />
      <path d="m100 8 5 11 12 1-9 8 3 12-11-7-11 7 3-12-9-8 12-1 5-11Z" fill="#E8C879" />
      <circle cx="100" cy="25" r="16" fill="#E8C879" opacity=".22" />
    </svg>
  )
}

function FloatingGift({ className, color }: { className: string; color: string }) {
  return (
    <svg className={`floating-gift ${className}`} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M11 24h42v32H11z" fill={color} stroke="#E8C879" strokeOpacity=".64" strokeWidth="1.5" />
      <path d="M8 17h48v10H8z" fill={color} stroke="#E8C879" strokeOpacity=".75" strokeWidth="1.5" />
      <path d="M28 17h8v39h-8zM11 34h42v5H11z" fill="#E8C879" />
      <path d="M32 17c-8-12-19-8-15-1 2 4 10 4 15 3Zm0 0c8-12 19-8 15-1-2 4-10 4-15 3Z" fill="none" stroke="#E8C879" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" />
      <circle cx="32" cy="18" r="2.5" fill="#F5F3F8" />
    </svg>
  )
}

export default function AuroraBackground() {
  const backgroundRef = useRef<HTMLDivElement>(null)
  const [renderMode, setRenderMode] = useState<'fallback' | 'webgl'>('fallback')
  const setWebGLReady = useCallback(() => setRenderMode('webgl'), [])
  const setFallback = useCallback(() => setRenderMode('fallback'), [])

  useEffect(() => {
    let animationFrame = 0
    let pointerX = window.innerWidth / 2
    let pointerY = window.innerHeight / 3

    const handleVisibility = () => {
      backgroundRef.current?.classList.toggle('scene-paused', document.hidden)
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      if (event.pointerType !== 'mouse') return
      pointerX = event.clientX
      pointerY = event.clientY
      if (animationFrame) return
      animationFrame = window.requestAnimationFrame(() => {
        backgroundRef.current?.style.setProperty('--pointer-x', `${pointerX}px`)
        backgroundRef.current?.style.setProperty('--pointer-y', `${pointerY}px`)
        animationFrame = 0
      })
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    document.addEventListener('visibilitychange', handleVisibility)
    handleVisibility()
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      document.removeEventListener('visibilitychange', handleVisibility)
      window.cancelAnimationFrame(animationFrame)
    }
  }, [])

  return (
    <div ref={backgroundRef} className="aurora-background" aria-hidden="true">
      <div className="aurora-light-field" />
      <div className="aurora-wave aurora-wave--green" />
      <div className="aurora-wave aurora-wave--blue" />
      <div className="aurora-wave aurora-wave--gold" />
      <div className="aurora-pointer-light" />
      <div className="winter-moon" />
      <div className="winter-gift-field">
        <FloatingGift className="floating-gift--one" color="#9B7AE8" />
        <FloatingGift className="floating-gift--two" color="#B82032" />
        <FloatingGift className="floating-gift--three" color="#6B5795" />
      </div>
      <div className="winter-forest">
        <WinterTree className="winter-tree--distant winter-tree--left" />
        <WinterTree className="winter-tree--middle winter-tree--inner-left" />
        <WinterTree className="winter-tree--foreground winter-tree--inner-right" />
        <WinterTree className="winter-tree--foreground winter-tree--right" />
      </div>
      {renderMode === 'fallback' && <Snowfall />}
      {renderMode === 'fallback' && (
        <div className="winter-scene-fallback">
          <div className="winter-landscape">
            <div className="winter-mountains winter-mountains--far" />
            <div className="winter-mountains winter-mountains--middle" />
            <div className="winter-mountains winter-mountains--near" />
            <div className="winter-snowbank winter-snowbank--far" />
            <div className="winter-snowbank winter-snowbank--near" />
            <div className="winter-lantern winter-lantern--left"><span /><i /></div>
            <div className="winter-lantern winter-lantern--right"><span /><i /></div>
          </div>
          <div className="aurora-stars">
            {starPositions.map((star) => <span className={`aurora-star ${star}`} key={star} />)}
          </div>
        </div>
      )}
      <Suspense fallback={null}>
        <WinterScene3D onReady={setWebGLReady} onFallback={setFallback} />
      </Suspense>
      <SantaFlight />
    </div>
  )
}
