import * as THREE from 'three'

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export const lerp = (a, b, t) => a + (b - a) * t
export const invLerp = (a, b, v) => (v - a) / (b - a)
export const smoothstep = (a, b, v) => {
  const t = clamp(invLerp(a, b, v), 0, 1)
  return t * t * (3 - 2 * t)
}
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt))
export const easeOutCubic = t => 1 - Math.pow(1 - t, 3)
export const TAU = Math.PI * 2

export function rng(seed = 1) {
  let a = seed >>> 0
  return () => {
    a += 0x6D2B79F5
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const rand = (r, a = 0, b = 1) => a + r() * (b - a)
export const pick = (r, arr) => arr[Math.floor(r() * arr.length) % arr.length]

export function makeCanvas(w, h) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas
}

export function canvasTexture(canvas, { repeatX = 1, repeatY = 1, srgb = true, filter = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas)
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  if (filter) tex.anisotropy = 8
  tex.needsUpdate = true
  return tex
}

export function makeGroundTexture(seed = 7) {
  const r = rng(seed)
  const c = makeCanvas(512, 512)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#708b4d'
  ctx.fillRect(0, 0, 512, 512)
  // Broad tonal patches
  for (let i = 0; i < 90; i++) {
    const x = r() * 512, y = r() * 512, rad = rand(r, 18, 90)
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
    const dark = r() > 0.5
    g.addColorStop(0, dark ? 'rgba(72,95,48,0.22)' : 'rgba(137,158,84,0.16)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2)
  }
  // Speckled blades / clumps
  for (let i = 0; i < 4200; i++) {
    const x = r() * 512, y = r() * 512
    const v = r()
    ctx.strokeStyle = v > 0.58 ? 'rgba(53,76,36,0.32)' : v > 0.26 ? 'rgba(149,169,92,0.24)' : 'rgba(103,124,64,0.2)'
    ctx.lineWidth = 0.6 + r() * 1.1
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (r() - 0.5) * 4, y - 2 - r() * 5)
    ctx.stroke()
  }
  // Warm dry patches
  for (let i = 0; i < 45; i++) {
    ctx.fillStyle = `rgba(171,153,91,${0.02 + r() * 0.035})`
    ctx.beginPath()
    ctx.ellipse(r() * 512, r() * 512, rand(r, 10, 44), rand(r, 6, 24), r() * Math.PI, 0, TAU)
    ctx.fill()
  }
  return c
}

export function makeGravelTexture(seed = 19) {
  const r = rng(seed)
  const c = makeCanvas(256, 256)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#8a7e65'
  ctx.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 2800; i++) {
    const x = r() * 256, y = r() * 256
    const v = 90 + r() * 100
    ctx.fillStyle = `rgba(${v | 0},${(v * 0.94) | 0},${(v * 0.78) | 0},${0.18 + r() * 0.5})`
    const s = 0.6 + r() * 2.2
    ctx.beginPath()
    ctx.ellipse(x, y, s, s * (0.6 + r() * 0.8), r() * Math.PI, 0, TAU)
    ctx.fill()
  }
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = `rgba(83,70,53,${0.15 + r() * 0.2})`
    ctx.lineWidth = 0.7
    ctx.beginPath()
    ctx.moveTo(r() * 256, 0)
    ctx.bezierCurveTo(r() * 256, 90, r() * 256, 160, r() * 256, 256)
    ctx.stroke()
  }
  return c
}

export function makeWoodTexture(seed = 31, base = [124, 66, 48]) {
  const r = rng(seed)
  const c = makeCanvas(256, 256)
  const ctx = c.getContext('2d')
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`
  ctx.fillRect(0, 0, 256, 256)
  const plank = 32
  for (let y = 0; y < 256; y += plank) {
    ctx.fillStyle = `rgba(0,0,0,${0.04 + r() * 0.06})`
    ctx.fillRect(0, y, 256, 2)
    ctx.fillStyle = `rgba(255,235,210,${0.025 + r() * 0.04})`
    ctx.fillRect(0, y + 2, 256, 1)
    for (let i = 0; i < 24; i++) {
      ctx.strokeStyle = `rgba(${base[0] * 0.68 | 0},${base[1] * 0.65 | 0},${base[2] * 0.62 | 0},${0.08 + r() * 0.12})`
      ctx.lineWidth = 0.6
      ctx.beginPath()
      const yy = y + 3 + r() * (plank - 6)
      ctx.moveTo(0, yy)
      ctx.bezierCurveTo(70, yy + (r() - .5) * 5, 180, yy + (r() - .5) * 5, 256, yy)
      ctx.stroke()
    }
  }
  // nail heads
  for (let y = 8; y < 256; y += plank) {
    for (let x = 6; x < 256; x += 58) {
      ctx.fillStyle = 'rgba(35,28,22,0.55)'
      ctx.beginPath(); ctx.arc(x + r() * 2, y + 2, 1.2, 0, TAU); ctx.fill()
    }
  }
  return c
}

export function makeMetalTexture(seed = 42) {
  const r = rng(seed)
  const c = makeCanvas(128, 128)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#b9b7a8'
  ctx.fillRect(0, 0, 128, 128)
  for (let y = 0; y < 128; y += 8) {
    ctx.fillStyle = 'rgba(255,255,255,0.18)'
    ctx.fillRect(0, y, 128, 2)
    ctx.fillStyle = 'rgba(45,48,42,0.22)'
    ctx.fillRect(0, y + 5, 128, 2)
  }
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = `rgba(60,55,45,${0.02 + r() * 0.06})`
    ctx.fillRect(r() * 128, r() * 128, 1 + r() * 2, 1)
  }
  return c
}

export function makeRoadTexture(seed = 53) {
  const r = rng(seed)
  const c = makeCanvas(256, 512)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#55554f'
  ctx.fillRect(0, 0, 256, 512)
  for (let i = 0; i < 4500; i++) {
    const v = 50 + r() * 55
    ctx.fillStyle = `rgba(${v},${v},${v * 0.93},${0.16 + r() * 0.4})`
    ctx.fillRect(r() * 256, r() * 512, 1 + r() * 2, 1 + r() * 2)
  }
  ctx.fillStyle = 'rgba(230,216,174,0.68)'
  ctx.fillRect(126, 18, 4, 76)
  ctx.fillRect(126, 128, 4, 76)
  ctx.fillRect(126, 238, 4, 76)
  ctx.fillRect(126, 348, 4, 76)
  ctx.fillStyle = 'rgba(196,188,162,0.45)'
  ctx.fillRect(8, 0, 3, 512)
  ctx.fillRect(245, 0, 3, 512)
  return c
}

export function makeStrawTexture(seed = 63) {
  const r = rng(seed)
  const c = makeCanvas(128, 128)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#c8a75a'
  ctx.fillRect(0, 0, 128, 128)
  for (let i = 0; i < 1400; i++) {
    const x = r() * 128, y = r() * 128
    ctx.strokeStyle = r() > 0.5 ? 'rgba(110,82,35,0.35)' : 'rgba(244,217,145,0.45)'
    ctx.lineWidth = 0.7
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + rand(r, -10, 10), y + rand(r, -2, 2))
    ctx.stroke()
  }
  return c
}

export function makeCropTexture(type) {
  const c = makeCanvas(128, 128)
  const ctx = c.getContext('2d')
  const r = rng(type === 'wheat' ? 101 : type === 'canola' ? 202 : 303)
  ctx.clearRect(0, 0, 128, 128)
  ctx.lineCap = 'round'
  if (type === 'wheat') {
    for (let i = 0; i < 34; i++) {
      const x = 10 + r() * 108
      const h = 58 + r() * 64
      const lean = (r() - 0.5) * 16
      ctx.strokeStyle = r() > .25 ? '#cfa84c' : '#b18c3d'
      ctx.lineWidth = 1.1 + r() * 0.8
      ctx.beginPath(); ctx.moveTo(x, 128); ctx.quadraticCurveTo(x + lean * .4, 128 - h * .62, x + lean, 128 - h); ctx.stroke()
      // Grain head
      ctx.fillStyle = r() > .4 ? '#e2bd60' : '#d1a948'
      for (let j = 0; j < 5; j++) {
        const yy = 128 - h + 4 + j * 4.5
        ctx.beginPath(); ctx.ellipse(x + lean + (j % 2 ? 2.3 : -2.3), yy, 2.2, 3.6, j % 2 ? .35 : -.35, 0, TAU); ctx.fill()
      }
      ctx.strokeStyle = 'rgba(249,223,145,0.5)'
      ctx.lineWidth = 0.6
      ctx.beginPath(); ctx.moveTo(x + lean, 128 - h - 2); ctx.lineTo(x + lean, 128 - h - 12); ctx.stroke()
    }
  } else if (type === 'canola') {
    for (let i = 0; i < 24; i++) {
      const x = 12 + r() * 104
      const h = 62 + r() * 50
      const lean = (r() - 0.5) * 20
      ctx.strokeStyle = '#719647'
      ctx.lineWidth = 1.4 + r() * .8
      ctx.beginPath(); ctx.moveTo(x, 128); ctx.quadraticCurveTo(x + lean * .4, 128 - h * .65, x + lean, 128 - h); ctx.stroke()
      ctx.strokeStyle = '#7fa34e'
      ctx.lineWidth = 0.9
      for (let l = 0; l < 3; l++) {
        const yy = 128 - h * (0.35 + l * .18)
        ctx.beginPath(); ctx.ellipse(x + lean * .4 + (l % 2 ? 6 : -6), yy, 6, 2.4, l % 2 ? -.5 : .5, 0, TAU); ctx.stroke()
      }
      const fy = 128 - h
      for (let f = 0; f < 7; f++) {
        const a = r() * TAU, rr = r() * 9
        ctx.fillStyle = r() > .35 ? '#f3cf48' : '#e8b930'
        ctx.beginPath(); ctx.arc(x + lean + Math.cos(a) * rr, fy + Math.sin(a) * rr * .7, 2.5 + r() * 2, 0, TAU); ctx.fill()
      }
      ctx.fillStyle = '#f6dc6a'
      ctx.beginPath(); ctx.arc(x + lean, fy, 3, 0, TAU); ctx.fill()
    }
  } else {
    // Corn — tall broad leaves
    for (let i = 0; i < 13; i++) {
      const x = 16 + r() * 96
      const h = 76 + r() * 50
      const lean = (r() - 0.5) * 14
      ctx.strokeStyle = '#4f7f37'
      ctx.lineWidth = 3.2
      ctx.beginPath(); ctx.moveTo(x, 128); ctx.quadraticCurveTo(x + lean * .3, 128 - h * .6, x + lean, 128 - h); ctx.stroke()
      ctx.strokeStyle = r() > .5 ? '#5c9440' : '#4b7f35'
      for (let l = 0; l < 4; l++) {
        const yy = 128 - 22 - l * (h - 30) / 4.5
        const dir = l % 2 ? 1 : -1
        ctx.lineWidth = 2.2
        ctx.beginPath(); ctx.moveTo(x + lean * .25, yy); ctx.quadraticCurveTo(x + dir * 17, yy - 9, x + dir * 27, yy - 3); ctx.stroke()
      }
      if (r() > .3) {
        ctx.fillStyle = '#d8c45e'
        ctx.beginPath(); ctx.ellipse(x + lean + 2, 128 - h + 12, 3.5, 11, .12, 0, TAU); ctx.fill()
      }
    }
  }
  return c
}

export function makeGrassTexture() {
  const c = makeCanvas(64, 64)
  const ctx = c.getContext('2d')
  const r = rng(88)
  ctx.clearRect(0, 0, 64, 64)
  ctx.lineCap = 'round'
  for (let i = 0; i < 20; i++) {
    const x = 6 + r() * 52
    const h = 22 + r() * 38
    const lean = (r() - .5) * 16
    ctx.strokeStyle = r() > .5 ? '#6e9449' : '#5e8140'
    ctx.lineWidth = 1 + r() * 1.2
    ctx.beginPath(); ctx.moveTo(x, 64); ctx.quadraticCurveTo(x + lean * .4, 64 - h * .6, x + lean, 64 - h); ctx.stroke()
  }
  return c
}

export function makeFlowerTexture(color = '#f2d36b') {
  const c = makeCanvas(64, 64)
  const ctx = c.getContext('2d')
  const r = rng(99)
  ctx.clearRect(0, 0, 64, 64)
  for (let i = 0; i < 8; i++) {
    const x = 8 + r() * 48, h = 22 + r() * 30
    ctx.strokeStyle = '#5d8341'
    ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(x, 64); ctx.lineTo(x + (r() - .5) * 7, 64 - h); ctx.stroke()
    ctx.fillStyle = color
    ctx.beginPath(); ctx.arc(x + (r() - .5) * 7, 64 - h, 2.1 + r() * 1.2, 0, TAU); ctx.fill()
    ctx.fillStyle = '#e7a93b'
    ctx.beginPath(); ctx.arc(x + (r() - .5) * 7, 64 - h, 0.8, 0, TAU); ctx.fill()
  }
  return c
}

export function makeSignTexture(lines, opts = {}) {
  const w = opts.width || 256, h = opts.height || 128
  const c = makeCanvas(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = opts.background || '#3c2c1e'
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = opts.border || '#d8bd86'
  ctx.lineWidth = 4
  ctx.strokeRect(7, 7, w - 14, h - 14)
  ctx.strokeStyle = 'rgba(216,189,134,0.35)'
  ctx.lineWidth = 1
  ctx.strokeRect(13, 13, w - 26, h - 26)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const lineHeight = h / (lines.length + 0.7)
  lines.forEach((line, i) => {
    const main = i === 0
    ctx.fillStyle = main ? (opts.color || '#f1dfb4') : (opts.subColor || '#c9b384')
    ctx.font = `${main ? '700' : '500'} ${main ? Math.min(34, w / 7.2) : Math.min(18, w / 13)}px Georgia, serif`
    ctx.fillText(line, w / 2, lineHeight * (i + 0.9), w - 30)
  })
  return c
}

export function makeLogoTexture() {
  const c = makeCanvas(256, 128)
  const ctx = c.getContext('2d')
  ctx.clearRect(0, 0, 256, 128)
  ctx.fillStyle = '#f5e8c8'
  ctx.textAlign = 'center'
  ctx.font = '700 27px Georgia, serif'
  ctx.fillText('HARVEST CO.', 128, 55)
  ctx.strokeStyle = '#e8b95f'
  ctx.lineWidth = 2
  ctx.beginPath(); ctx.moveTo(52, 69); ctx.lineTo(204, 69); ctx.stroke()
  ctx.fillStyle = '#d9c49a'
  ctx.font = '600 12px Arial, sans-serif'
  ctx.fillText('GRAIN · SEED · SUPPLY', 128, 89)
  return c
}

export function createRibbon(points, width, y = 0.04) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], y, p[1])), false, 'catmullrom', 0.12)
  const segments = Math.max(12, Math.floor(curve.getLength() / 2))
  const positions = []
  const uvs = []
  const indices = []
  const left = new THREE.Vector3(), right = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const p = curve.getPointAt(t)
    const tan = curve.getTangentAt(t).normalize()
    const side = new THREE.Vector3().crossVectors(up, tan).normalize().multiplyScalar(width / 2)
    left.copy(p).sub(side)
    right.copy(p).add(side)
    positions.push(left.x, y, left.z, right.x, y, right.z)
    uvs.push(0, t * curve.getLength() / width, 1, t * curve.getLength() / width)
    if (i < segments) {
      const a = i * 2
      indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

export function makeTextSprite(text, { color = '#f7f0dd', bg = 'rgba(20,32,23,.88)', size = 48, pad = 24 } = {}) {
  const c = makeCanvas(512, 128)
  const ctx = c.getContext('2d')
  ctx.clearRect(0, 0, 512, 128)
  ctx.fillStyle = bg
  const r = 26
  ctx.beginPath()
  ctx.roundRect(4, 20, 504, 88, r)
  ctx.fill()
  ctx.strokeStyle = 'rgba(247,240,221,.22)'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.fillStyle = color
  ctx.font = `700 ${size}px "Avenir Next", Arial, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 256, 65)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function setShadow(obj, cast = true, receive = true) {
  obj.traverse(o => {
    if (o.isMesh) {
      o.castShadow = cast
      o.receiveShadow = receive
    }
  })
  return obj
}

export function formatMoney(n, sign = false) {
  const value = Math.round(n)
  const s = '$' + Math.abs(value).toLocaleString('en-US')
  return sign ? (value >= 0 ? '+' : '−') + s : (value < 0 ? '−' + s : s)
}

export function formatLitres(n) {
  return Math.round(n).toLocaleString('en-US') + ' L'
}

export function formatTonnes(litres) {
  return (litres / 1000).toFixed(1) + ' t'
}

export function makeMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.82,
    metalness: opts.metalness ?? 0.03,
    flatShading: opts.flatShading ?? false,
    ...opts
  })
}
