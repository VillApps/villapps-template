import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { USDLoader } from 'three/addons/loaders/USDLoader.js'

// The 3D viewer for a scan. It lives in its own chunk (`lazy` in `ScanView`): three is heavy and only whoever opens one downloads it. It renders
// on demand, with no animation loop: an idle viewer costs nothing.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any

const FOV = 45

const texturesOf = (object: Any): Any[] => {
  const materials: Any[] = Array.isArray(object.material) ? object.material : object.material ? [object.material] : []
  return materials.flatMap((m) => Object.values(m).filter((v) => (v as Any)?.isTexture))
}

function dispose(model: Any): void {
  model.traverse((o: Any) => {
    o.geometry?.dispose()
    for (const texture of texturesOf(o)) texture.dispose()
    for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) m.dispose()
  })
}

/** Mounts the model in `box`; throws if there is nothing to render. Returns how to remove it. */
function mount(box: HTMLElement, bytes: ArrayBuffer): () => void {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  let model: Any = null
  let controls: Any = null
  let observer: ResizeObserver | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let alive = true
  const unmount = () => {
    if (!alive) return
    alive = false
    if (timer) clearTimeout(timer)
    observer?.disconnect()
    controls?.dispose()
    if (model) dispose(model)
    renderer.dispose()
    renderer.forceContextLoss()
    renderer.domElement.remove()
  }
  try {
    renderer.setClearColor(0x000000, 0)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    const scene = new THREE.Scene()
    scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2))
    const sun = new THREE.DirectionalLight(0xffffff, 2)
    sun.position.set(3, 5, 4)
    scene.add(sun)
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 1000)

    model = new USDLoader().parse(bytes)
    let meshes = 0
    model.traverse((o: Any) => {
      if (o.isMesh && o.geometry) meshes += 1
    })
    if (meshes === 0) throw new Error('The scan has nothing to show.')
    scene.add(model)

    const bounds = new THREE.Box3().setFromObject(model)
    const center = bounds.getCenter(new THREE.Vector3())
    const diagonal = bounds.getSize(new THREE.Vector3()).length()
    if (!Number.isFinite(diagonal) || diagonal <= 0) throw new Error('The scan has no size.')
    camera.near = diagonal / 500
    camera.far = diagonal * 100
    const direction = new THREE.Vector3(0.55, 0.4, 0.75).normalize()
    // It fits whole by the smaller of the two fields of view.
    const frame = () => {
      const vertical = (FOV * Math.PI) / 360
      const horizontal = Math.atan(Math.tan(vertical) * camera.aspect)
      const distance = (diagonal / 2 / Math.tan(Math.min(vertical, horizontal))) * 1.15
      camera.position.copy(center).add(direction.clone().multiplyScalar(distance))
      camera.lookAt(center)
    }
    box.appendChild(renderer.domElement)
    const paint = () => {
      if (alive) renderer.render(scene, camera)
    }
    let moved = false
    controls = new OrbitControls(camera, renderer.domElement)
    controls.target.copy(center)
    controls.enableDamping = false
    controls.minDistance = diagonal * 0.05
    controls.maxDistance = diagonal * 20
    controls.addEventListener('change', paint)
    controls.addEventListener('start', () => {
      moved = true
    })
    const resize = () => {
      const width = Math.max(1, box.clientWidth)
      const height = Math.max(1, box.clientHeight)
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      // As long as the person has not moved it, every size change frames it again.
      if (!moved) {
        frame()
        controls.update()
      }
      paint()
    }
    observer = new ResizeObserver(resize)
    observer.observe(box)
    resize()

    // Textures arrive later: it repaints until none is missing (about 5 s at most).
    const missing = () => {
      let n = 0
      model.traverse((o: Any) => (n += texturesOf(o).filter((x) => !x.image).length))
      return n
    }
    let tries = 0
    const wait = () => {
      timer = null
      paint()
      if (alive && missing() > 0 && ++tries < 50) timer = setTimeout(wait, 100)
    }
    if (missing() > 0) timer = setTimeout(wait, 100)
    return unmount
  } catch (error) {
    unmount()
    throw error
  }
}

export default function ScanModel({ bytes, label, onShown, onFailed }: { bytes: ArrayBuffer; label: string; onShown: () => void; onFailed: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const tell = useRef({ onShown, onFailed })
  tell.current = { onShown, onFailed }
  useEffect(() => {
    let unmount: (() => void) | undefined
    try {
      unmount = mount(box.current!, bytes)
      tell.current.onShown()
    } catch {
      // Damaged, from a variant three cannot read, or without WebGL: whoever opened it says so and offers the copy.
      tell.current.onFailed()
    }
    return () => unmount?.()
  }, [bytes])
  return <div ref={box} className="scan-model" role="img" aria-label={label} />
}
