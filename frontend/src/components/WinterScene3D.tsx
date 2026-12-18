import { useEffect, useRef } from 'react'
import * as THREE from 'three'

type WinterScene3DProps = {
  onReady: () => void
  onFallback: () => void
}

type Twinkle = {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>
  phase: number
}

type SnowLayer = {
  positions: Float32Array
  angles: Float32Array
  speeds: Float32Array
  drifts: Float32Array
  phases: Float32Array
  spins: Float32Array
  geometry: THREE.BufferGeometry
  positionAttribute: THREE.BufferAttribute
  rotationAttribute: THREE.BufferAttribute
}

function disposeObjectResources(objects: THREE.Object3D[]) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  for (const object of objects) {
    if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
      geometries.add(object.geometry)
      const objectMaterials = Array.isArray(object.material) ? object.material : [object.material]
      objectMaterials.forEach((material) => materials.add(material))
    }
  }
  geometries.forEach((geometry) => geometry.dispose())
  materials.forEach((material) => material.dispose())
}

function makeHill(width: number, height: number, base: number, peaks: number[], color: THREE.ColorRepresentation, z: number) {
  const shape = new THREE.Shape()
  shape.moveTo(0, 0)
  shape.lineTo(width, 0)
  shape.lineTo(width, base)
  for (let index = peaks.length - 1; index >= 0; index -= 1) {
    shape.lineTo((width * index) / (peaks.length - 1), base + peaks[index] * height)
  }
  shape.lineTo(0, base)
  shape.closePath()
  const mesh = new THREE.Mesh(
    new THREE.ShapeGeometry(shape, 20),
    new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0 }),
  )
  mesh.position.z = z
  return mesh
}

function addTree(scene: THREE.Scene, x: number, base: number, width: number, height: number, z: number) {
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(width * 0.08, width * 0.12, height * 0.13, 7),
    new THREE.MeshStandardMaterial({ color: '#111329', roughness: 1 }),
  )
  trunk.position.set(x, base + height * 0.06, z)
  scene.add(trunk)

  const greens = [
    new THREE.MeshStandardMaterial({ color: '#174B3B', roughness: 0.88 }),
    new THREE.MeshStandardMaterial({ color: '#123A30', roughness: 0.9 }),
  ]
  const snow = new THREE.MeshStandardMaterial({
    color: '#DCEEFF',
    roughness: 0.72,
    metalness: 0.02,
    transparent: true,
    opacity: 0.76,
  })

  for (let index = 0; index < 4; index += 1) {
    const layerHeight = height * (0.32 - index * 0.025)
    const layerWidth = width * (0.39 - index * 0.065)
    const layerY = base + height * (0.2 + index * 0.18)
    const branches = new THREE.Mesh(
      new THREE.ConeGeometry(layerWidth, layerHeight, 9, 1),
      greens[index % greens.length],
    )
    branches.position.set(x, layerY, z)
    scene.add(branches)

    const snowCap = new THREE.Mesh(
      new THREE.ConeGeometry(layerWidth * 0.84, layerHeight * 0.82, 9, 1),
      snow,
    )
    snowCap.position.set(x, layerY + layerHeight * 0.065, z + 0.03)
    scene.add(snowCap)
  }

  const lightMaterial = new THREE.MeshBasicMaterial({ color: '#E8C879' })
  const ornamentMaterials = [
    new THREE.MeshStandardMaterial({ color: '#B82032', metalness: 0.38, roughness: 0.36 }),
    new THREE.MeshStandardMaterial({ color: '#E8C879', metalness: 0.58, roughness: 0.3 }),
    new THREE.MeshStandardMaterial({ color: '#174B3B', metalness: 0.32, roughness: 0.42 }),
  ]
  for (let index = 0; index < 16; index += 1) {
    const progress = (index + 0.4) / 16
    const angle = index * 2.37
    const radius = width * (0.31 * (1 - progress * 0.75))
    const y = base + height * (0.12 + progress * 0.74)
    const light = new THREE.Mesh(new THREE.SphereGeometry(Math.max(1.7, width * 0.025), 7, 6), lightMaterial)
    light.position.set(x + Math.cos(angle) * radius, y, z + 0.45)
    scene.add(light)

    if (index % 4 === 1) {
      const ornament = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(2.2, width * 0.036), 8, 7),
        ornamentMaterials[index % ornamentMaterials.length],
      )
      ornament.position.set(x + Math.cos(angle + 0.9) * radius * 0.8, y - height * 0.035, z + 0.6)
      scene.add(ornament)
    }
  }

  const star = new THREE.Mesh(
    new THREE.OctahedronGeometry(Math.max(9, width * 0.12), 0),
    new THREE.MeshBasicMaterial({ color: '#E8C879' }),
  )
  star.position.set(x, base + height * 1.01, z + 0.5)
  scene.add(star)

  const glow = new THREE.PointLight('#E8C879', 15, height * 1.2, 2)
  glow.position.set(x, base + height * 0.84, z + 8)
  scene.add(glow)
}

function addGift(scene: THREE.Scene, x: number, base: number, size: number, z: number, color: string) {
  const box = new THREE.Group()
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(size, size * 0.72, size * 0.68),
    new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.12 }),
  )
  body.position.y = size * 0.36
  box.add(body)

  const ribbonMaterial = new THREE.MeshStandardMaterial({ color: '#E8C879', roughness: 0.28, metalness: 0.45 })
  const verticalRibbon = new THREE.Mesh(new THREE.BoxGeometry(size * 0.13, size * 0.74, size * 0.7), ribbonMaterial)
  verticalRibbon.position.y = size * 0.37
  box.add(verticalRibbon)
  const horizontalRibbon = new THREE.Mesh(new THREE.BoxGeometry(size * 1.02, size * 0.12, size * 0.72), ribbonMaterial)
  horizontalRibbon.position.y = size * 0.69
  box.add(horizontalRibbon)

  for (const rotation of [-0.62, 0.62]) {
    const bow = new THREE.Mesh(
      new THREE.TorusGeometry(size * 0.15, size * 0.035, 6, 12),
      ribbonMaterial,
    )
    bow.position.set(size * 0.04, size * 0.84, 0)
    bow.rotation.z = rotation
    box.add(bow)
  }

  box.position.set(x, base, z)
  scene.add(box)
}

export default function WinterScene3D({ onReady, onFallback }: WinterScene3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: false,
        powerPreference: 'low-power',
      })
    } catch {
      onFallback()
      return
    }
    renderer.setClearColor('#080B18', 0)

    const scene = new THREE.Scene()
    scene.fog = new THREE.FogExp2('#111329', 0.00072)
    const camera = new THREE.OrthographicCamera(0, 1, 1, 0, 0.1, 400)
    camera.position.set(0.5, 0.5, 220)
    camera.lookAt(0.5, 0.5, 0)
    const ambient = new THREE.AmbientLight('#DCEEFF', 1.55)
    const moonLight = new THREE.DirectionalLight('#DCEEFF', 1.2)
    moonLight.position.set(-0.2, 1, 1)
    const warmLight = new THREE.PointLight('#E8C879', 24, 1100, 2)
    scene.add(ambient, moonLight, warmLight)

    const twinkles: Twinkle[] = []
    const snowLayers: SnowLayer[] = []
    let frame = 0
    let width = 0
    let height = 0
    let pointerX = 0
    let pointerY = 0
    let scrollOffset = 0
    let hidden = document.hidden
    let previousTime = performance.now()
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const makeScene = () => {
      const oldObjects = scene.children.slice(3)
      oldObjects.forEach((object) => scene.remove(object))
      disposeObjectResources(oldObjects)
      twinkles.length = 0
      snowLayers.length = 0

      width = window.innerWidth
      height = window.innerHeight
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5)
      renderer.setPixelRatio(ratio)
      renderer.setSize(width, height, false)
      camera.left = -width / 2
      camera.right = width / 2
      camera.top = height / 2
      camera.bottom = -height / 2
      camera.position.set(width / 2, height / 2, 220)
      camera.lookAt(width / 2, height / 2, 0)
      camera.updateProjectionMatrix()
      warmLight.position.set(width * 0.74, height * 0.13, 45)

      scene.add(
        makeHill(width, height * 0.14, height * 0.08, [0.35, 0.7, 0.44, 0.88, 0.5, 0.7, 0.35], '#1B1D36', -30),
        makeHill(width, height * 0.11, height * 0.055, [0.3, 0.78, 0.38, 0.66, 0.28, 0.8, 0.3], '#12162C', -10),
        makeHill(width, height * 0.08, height * 0.025, [0.45, 0.88, 0.52, 0.72, 0.35, 0.79, 0.42], '#080B18', 2),
      )

      const treeScale = Math.min(width, height)
      const sidebarWidth = width > 800 ? width <= 1050 ? 222 : 252 : 0
      const contentWidth = width - sidebarWidth
      addTree(scene, sidebarWidth + contentWidth * 0.05, height * 0.02, treeScale * 0.1, treeScale * 0.24, 12)
      addTree(scene, sidebarWidth + contentWidth * 0.53, height * 0.015, treeScale * 0.15, treeScale * 0.35, 16)
      addTree(scene, sidebarWidth + contentWidth * 0.85, height * 0.018, treeScale * 0.075, treeScale * 0.2, -5)
      addGift(scene, sidebarWidth + contentWidth * 0.81, height * 0.012, treeScale * 0.075, 19, '#9B7AE8')
      addGift(scene, sidebarWidth + contentWidth * 0.91, height * 0.012, treeScale * 0.061, 18, '#B82032')
      addGift(scene, sidebarWidth + contentWidth * 0.055, height * 0.012, treeScale * 0.055, 14, '#174B3B')

      const starGeometry = new THREE.SphereGeometry(1.25, 6, 5)
      for (let index = 0; index < 72; index += 1) {
        const material = new THREE.MeshBasicMaterial({
          color: index % 8 === 0 ? '#E8C879' : '#DCEEFF',
          transparent: true,
          opacity: 0.28 + Math.random() * 0.48,
        })
        const star = new THREE.Mesh(starGeometry, material)
        star.position.set(Math.random() * width, height * (0.3 + Math.random() * 0.68), -24 + Math.random() * 12)
        scene.add(star)
        twinkles.push({ mesh: star, phase: Math.random() * Math.PI * 2 })
      }

      const glowGeometry = new THREE.CircleGeometry(Math.max(18, treeScale * 0.055), 20)
      for (const [x, color] of [[width * 0.85, '#E8C879'], [width * 0.065, '#E8C879'], [width * 0.91, '#E8C879']] as const) {
        const glow = new THREE.Mesh(
          glowGeometry,
          new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.075, depthWrite: false }),
        )
        glow.position.set(x, height * 0.02, 4)
        glow.scale.set(1.8, 0.5, 1)
        scene.add(glow)
      }

      const particleTotal = width < 620 ? 330 : width < 1024 ? 470 : 720
      const lowEndDevice = (navigator.hardwareConcurrency || 8) <= 4
      const adjustedTotal = Math.round(particleTotal * (lowEndDevice ? 0.72 : 1))
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5)
      const layerSpecs = [
        { fraction: 0.5, minSize: 2, maxSize: 3.8, minSpeed: 22, maxSpeed: 38, drift: 9, z: 43, minAlpha: 0.46, maxAlpha: 0.68, shade: 0.86 },
        { fraction: 0.34, minSize: 3.8, maxSize: 6.5, minSpeed: 34, maxSpeed: 58, drift: 17, z: 63, minAlpha: 0.58, maxAlpha: 0.8, shade: 0.95 },
        { fraction: 0.16, minSize: 7, maxSize: 12, minSpeed: 48, maxSpeed: 82, drift: 27, z: 83, minAlpha: 0.7, maxAlpha: 0.92, shade: 1 },
      ]

      for (const spec of layerSpecs) {
        const count = Math.round(adjustedTotal * spec.fraction)
        const positions = new Float32Array(count * 3)
        const sizes = new Float32Array(count)
        const opacities = new Float32Array(count)
        const angles = new Float32Array(count)
        const colors = new Float32Array(count * 3)
        const speeds = new Float32Array(count)
        const drifts = new Float32Array(count)
        const phases = new Float32Array(count)
        const spins = new Float32Array(count)

        for (let index = 0; index < count; index += 1) {
          positions[index * 3] = Math.random() * width
          positions[index * 3 + 1] = Math.random() * height
          positions[index * 3 + 2] = spec.z + Math.random() * 8
          sizes[index] = (spec.minSize + Math.random() * (spec.maxSize - spec.minSize)) * pixelRatio
          opacities[index] = spec.minAlpha + Math.random() * (spec.maxAlpha - spec.minAlpha)
          angles[index] = Math.random() * Math.PI * 2
          colors[index * 3] = spec.shade
          colors[index * 3 + 1] = spec.shade * 1.02
          colors[index * 3 + 2] = 1
          speeds[index] = spec.minSpeed + Math.random() * (spec.maxSpeed - spec.minSpeed)
          drifts[index] = spec.drift * (0.6 + Math.random() * 0.8)
          phases[index] = Math.random() * Math.PI * 2
          spins[index] = (Math.random() - 0.5) * 1.2
        }

        const geometry = new THREE.BufferGeometry()
        const positionAttribute = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage)
        const rotationAttribute = new THREE.BufferAttribute(angles, 1).setUsage(THREE.DynamicDrawUsage)
        geometry.setAttribute('position', positionAttribute)
        geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
        geometry.setAttribute('aOpacity', new THREE.BufferAttribute(opacities, 1))
        geometry.setAttribute('aRotation', rotationAttribute)
        geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))

        const material = new THREE.ShaderMaterial({
          vertexShader: `
            attribute float aSize;
            attribute float aOpacity;
            attribute float aRotation;
            attribute vec3 aColor;
            varying float vOpacity;
            varying float vRotation;
            varying vec3 vColor;
            void main() {
              vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
              gl_Position = projectionMatrix * viewPosition;
              gl_PointSize = aSize;
              vOpacity = aOpacity;
              vRotation = aRotation;
              vColor = aColor;
            }
          `,
          fragmentShader: `
            varying float vOpacity;
            varying float vRotation;
            varying vec3 vColor;
            float segmentDistance(vec2 point, vec2 start, vec2 end) {
              vec2 segment = end - start;
              float progress = clamp(dot(point - start, segment) / dot(segment, segment), 0.0, 1.0);
              return length(point - start - segment * progress);
            }
            void main() {
              vec2 point = gl_PointCoord - 0.5;
              float sine = sin(vRotation);
              float cosine = cos(vRotation);
              point = vec2(
                point.x * cosine - point.y * sine,
                point.x * sine + point.y * cosine
              );

              float distanceToFlake = 1.0;
              for (int arm = 0; arm < 6; arm++) {
                float angle = float(arm) * 1.04719755;
                vec2 axis = vec2(cos(angle), sin(angle));
                vec2 side = vec2(-axis.y, axis.x);
                distanceToFlake = min(distanceToFlake, segmentDistance(point, vec2(0.0), axis * 0.46));
                for (int branch = 0; branch < 2; branch++) {
                  float branchStart = branch == 0 ? 0.17 : 0.29;
                  vec2 start = axis * branchStart;
                  for (int direction = -1; direction <= 1; direction += 2) {
                    vec2 end = start + axis * 0.12 + side * float(direction) * 0.095;
                    distanceToFlake = min(distanceToFlake, segmentDistance(point, start, end));
                  }
                }
              }

              float crystal = 1.0 - smoothstep(0.018, 0.043, distanceToFlake);
              float glow = exp(-dot(point, point) * 24.0) * 0.2;
              gl_FragColor = vec4(vColor, max(crystal, glow) * vOpacity);
            }
          `,
          transparent: true,
          depthWrite: false,
          blending: THREE.NormalBlending,
          toneMapped: false,
        })

        const points = new THREE.Points(geometry, material)
        points.frustumCulled = false
        scene.add(points)
        snowLayers.push({ positions, angles, speeds, drifts, phases, spins, geometry, positionAttribute, rotationAttribute })
      }

      renderer.render(scene, camera)
    }

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      pointerX = (event.clientX / Math.max(width, 1) - 0.5) * 14
      pointerY = (event.clientY / Math.max(height, 1) - 0.5) * 8
    }
    const onScroll = () => {
      scrollOffset = Math.min(window.scrollY, height) * 0.008
    }
    const onVisibilityChange = () => {
      hidden = document.hidden
      if (hidden) {
        window.cancelAnimationFrame(frame)
        frame = 0
      } else if (!reducedMotion && !frame) {
        previousTime = performance.now()
        frame = window.requestAnimationFrame(renderFrame)
      }
    }
    const onContextLost = (event: Event) => {
      event.preventDefault()
      window.cancelAnimationFrame(frame)
      frame = 0
      onFallback()
    }
    const resize = () => {
      makeScene()
      if (reducedMotion && !hidden) renderer.render(scene, camera)
    }

    const renderFrame = (time: number) => {
      frame = 0
      if (hidden) return
      const elapsed = Math.min((time - previousTime) / 1000, 0.05)
      previousTime = time

      for (const { mesh, phase } of twinkles) {
        mesh.material.opacity = 0.3 + (Math.sin(time * 0.0015 + phase) + 1) * 0.2
      }

      for (const layer of snowLayers) {
        for (let index = 0; index < layer.speeds.length; index += 1) {
          const xIndex = index * 3
          const yIndex = xIndex + 1
          const gust = Math.sin(time * 0.00038 + layer.phases[index]) * layer.drifts[index]
            + Math.sin(time * 0.00016 + layer.phases[index] * 1.7) * layer.drifts[index] * 0.36
          layer.positions[xIndex] += gust * elapsed
          layer.positions[yIndex] -= layer.speeds[index] * elapsed
          layer.angles[index] += layer.spins[index] * elapsed

          if (layer.positions[yIndex] < -18) {
            layer.positions[yIndex] = height + Math.random() * 36
            layer.positions[xIndex] = Math.random() * width
          } else if (layer.positions[xIndex] < -18) {
            layer.positions[xIndex] = width + 12
          } else if (layer.positions[xIndex] > width + 18) {
            layer.positions[xIndex] = -12
          }
        }
        layer.positionAttribute.needsUpdate = true
        layer.rotationAttribute.needsUpdate = true
      }

      camera.position.x = width / 2 + pointerX
      camera.position.y = height / 2 - pointerY - scrollOffset
      camera.lookAt(width / 2 + pointerX, height / 2 - pointerY - scrollOffset, 0)
      renderer.render(scene, camera)

      frame = window.requestAnimationFrame(renderFrame)
    }

    canvas.addEventListener('webglcontextlost', onContextLost, false)
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    document.addEventListener('visibilitychange', onVisibilityChange)

    try {
      makeScene()
      onReady()
      if (!reducedMotion && !hidden) {
        frame = window.requestAnimationFrame(renderFrame)
      }
    } catch {
      onFallback()
    }

    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      canvas.removeEventListener('webglcontextlost', onContextLost)
      disposeObjectResources(scene.children)
      renderer.dispose()
    }
  }, [onFallback, onReady])

  return <canvas ref={canvasRef} className="winter-scene-canvas" aria-hidden="true" />
}
