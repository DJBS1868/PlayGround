import * as THREE from 'three'
import { makeCanvas, makeCropTexture, makeSignTexture, rng, clamp, rand, TAU, makeMat } from './utils.js'

export const CROPS = {
  wheat: {
    key: 'wheat', name: 'Wheat', color: '#d9b75b', accent: '#e8c970',
    price: 0.265, yield: 62, growTime: 58, height: 1.12, width: 1.92,
    description: 'Golden milling wheat'
  },
  canola: {
    key: 'canola', name: 'Canola', color: '#e5bf37', accent: '#f4d659',
    price: 0.49, yield: 47, growTime: 68, height: 1.25, width: 1.9,
    description: 'Bright oilseed canola'
  },
  corn: {
    key: 'corn', name: 'Corn', color: '#89a64d', accent: '#c9c45b',
    price: 0.205, yield: 84, growTime: 78, height: 2.05, width: 1.78,
    description: 'Tall feed corn'
  }
}

const cropTextureCache = new Map()
function getCropTexture(type) {
  if (!cropTextureCache.has(type)) {
    const tex = new THREE.CanvasTexture(makeCropTexture(type))
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    cropTextureCache.set(type, tex)
  }
  return cropTextureCache.get(type)
}

function cropGeometry() {
  // Three crossed quads with upward normals so the crop reads softly in sunlight.
  const positions = []
  const normals = []
  const uvs = []
  const indices = []
  // Each crossed card is built twice with opposite winding so both faces keep
  // the upward normal and stay lit. DoubleSide alone flips the normal on the
  // back face, which made half of the crop quads read as dark spikes.
  for (let p = 0; p < 6; p++) {
    const a = ((p % 3) / 3) * Math.PI
    const dx = Math.cos(a) * 0.5
    const dz = Math.sin(a) * 0.5
    const base = positions.length / 3
    positions.push(-dx, 0, -dz, dx, 0, dz, dx, 1, dz, -dx, 1, -dz)
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0)
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1)
    if (p < 3) indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
    else indices.push(base, base + 2, base + 1, base, base + 3, base + 2)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  return geo
}

const sharedCropGeo = cropGeometry()
let swayUniform = { value: 0 }

function makeCropMaterial(type) {
  const mat = new THREE.MeshStandardMaterial({
    map: getCropTexture(type),
    alphaTest: 0.34,
    side: THREE.FrontSide,
    roughness: 0.95,
    metalness: 0,
    color: 0xffffff
  })
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = swayUniform
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `
        vec3 transformed = vec3(position);
        #ifdef USE_INSTANCING
          vec4 cropOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float sway = sin(uTime * 1.6 + cropOrigin.x * 0.55 + cropOrigin.z * 0.43) * 0.055 * uv.y;
          transformed.x += sway;
          transformed.z += sway * 0.55;
        #endif
      `)
  }
  mat.customProgramCacheKey = () => 'crop-sway-' + type
  return mat
}

export class FarmField {
  constructor(opts) {
    this.id = opts.id
    this.name = opts.name
    this.cropKey = opts.crop
    this.crop = CROPS[opts.crop]
    this.x = opts.x
    this.z = opts.z
    this.w = opts.w
    this.d = opts.d
    this.locked = Boolean(opts.locked)
    this.price = opts.price || 0
    this.cell = 2
    this.cols = Math.round(this.w / this.cell)
    this.rows = Math.round(this.d / this.cell)
    this.n = this.cols * this.rows
    this.soil = new Uint8Array(this.n)
    this.growth = new Float32Array(this.n)
    this.fert = new Uint8Array(this.n)
    this.rotation = new Float32Array(this.n)
    this.jitterX = new Float32Array(this.n)
    this.jitterZ = new Float32Array(this.n)
    this.dirtySoil = true
    this.cropTimer = 0
    this.soilGrowthBucket = -1
    this.avgGrowth = 0
    this.seededCount = 0
    this.ripeCount = 0
    this.fertCount = 0
    this.tilledCount = 0
    this.stubbleCount = 0
    this.stats = { plowed: 0, seeded: 0, harvested: 0, fertilized: 0 }
    this.group = new THREE.Group()
    this.group.position.set(this.x, 0, this.z)
    this.group.name = 'field-' + this.id
    const r = rng(500 + this.id * 37)
    for (let i = 0; i < this.n; i++) {
      this.rotation[i] = r() * TAU
      this.jitterX[i] = (r() - 0.5) * 0.75
      this.jitterZ[i] = (r() - 0.5) * 0.75
    }
    this.initState(opts.initial)
    this.buildMesh()
    this.buildCropMesh()
    this.buildEdges()
    this.updateCropMatrices(true)
    this.redrawSoil()
    this.updateStats()
  }

  initState(initial) {
    if (initial === 'ripe') {
      for (let i = 0; i < this.n; i++) {
        this.soil[i] = 2
        this.growth[i] = 0.96 + (i % 7) * 0.005
        this.fert[i] = i % 3 === 0 ? 1 : 0
      }
    } else if (initial === 'growing') {
      for (let i = 0; i < this.n; i++) {
        this.soil[i] = 2
        this.growth[i] = 0.45 + ((i * 17) % 100) / 100 * 0.16
        this.fert[i] = i % 4 === 0 ? 1 : 0
      }
    } else {
      for (let i = 0; i < this.n; i++) this.soil[i] = 0
    }
  }

  buildMesh() {
    this.soilCanvas = makeCanvas(this.cols * 16, this.rows * 16)
    this.soilCtx = this.soilCanvas.getContext('2d')
    this.soilTexture = new THREE.CanvasTexture(this.soilCanvas)
    this.soilTexture.colorSpace = THREE.SRGBColorSpace
    this.soilTexture.anisotropy = 8
    const mat = new THREE.MeshStandardMaterial({ map: this.soilTexture, roughness: 1, metalness: 0 })
    const geo = new THREE.PlaneGeometry(this.w, this.d, 1, 1)
    this.mesh = new THREE.Mesh(geo, mat)
    this.mesh.rotation.x = -Math.PI / 2
    this.mesh.position.y = 0.025
    this.mesh.receiveShadow = true
    this.group.add(this.mesh)

    // Soft dirt lip around the field.
    const lipMat = new THREE.MeshStandardMaterial({ color: 0x5a4b32, roughness: 1 })
    for (const [w, d, x, z] of [
      [this.w + 0.5, 0.28, 0, this.d / 2 + 0.14],
      [this.w + 0.5, 0.28, 0, -this.d / 2 - 0.14],
      [0.28, this.d, this.w / 2 + 0.14, 0],
      [0.28, this.d, -this.w / 2 - 0.14, 0]
    ]) {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), lipMat)
      lip.position.set(x, 0.04, z)
      lip.receiveShadow = true
      this.group.add(lip)
    }
  }

  buildCropMesh() {
    const mat = makeCropMaterial(this.cropKey)
    this.cropMesh = new THREE.InstancedMesh(sharedCropGeo, mat, this.n)
    this.cropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.cropMesh.frustumCulled = false
    this.cropMesh.receiveShadow = false
    this.cropMesh.castShadow = false
    this.cropMesh.position.y = 0.05
    const color = new THREE.Color()
    for (let i = 0; i < this.n; i++) {
      color.setHSL(0.13, 0.15, 0.92 + (i % 5) * 0.012)
      this.cropMesh.setColorAt(i, color)
    }
    this.cropMesh.instanceColor.needsUpdate = true
    this.group.add(this.cropMesh)
  }

  buildEdges() {
    const posts = new THREE.Group()
    const postMat = new THREE.MeshStandardMaterial({ color: 0x493522, roughness: 0.9 })
    const capMat = new THREE.MeshStandardMaterial({ color: 0xd98b3b, roughness: 0.6 })
    const corners = [
      [-this.w / 2 - 0.55, -this.d / 2 - 0.55],
      [this.w / 2 + 0.55, -this.d / 2 - 0.55],
      [-this.w / 2 - 0.55, this.d / 2 + 0.55],
      [this.w / 2 + 0.55, this.d / 2 + 0.55]
    ]
    for (const [x, z] of corners) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.1, 0.15), postMat)
      post.position.set(x, 0.55, z)
      post.castShadow = true
      posts.add(post)
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), capMat)
      cap.position.set(x, 1.08, z)
      posts.add(cap)
    }
    this.group.add(posts)

    // Sign post at the south edge
    const signCanvas = makeCanvas(320, 150)
    this.signCanvas = signCanvas
    this.signCtx = signCanvas.getContext('2d')
    this.signTexture = new THREE.CanvasTexture(signCanvas)
    this.signTexture.colorSpace = THREE.SRGBColorSpace
    this.signTexture.anisotropy = 8
    this.drawSign()
    const signMat = new THREE.MeshStandardMaterial({ map: this.signTexture, roughness: 0.7 })
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.26), signMat)
    sign.position.set(0, 1.2, this.d / 2 + 0.62)
    sign.castShadow = true
    this.group.add(sign)
    for (const x of [-0.9, 0.9]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.25, 6), postMat)
      pole.position.set(x, 0.62, this.d / 2 + 0.66)
      this.group.add(pole)
    }
  }

  drawSign() {
    const ctx = this.signCtx
    const w = this.signCanvas.width, h = this.signCanvas.height
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = this.locked ? '#3e2e21' : '#2d3d2a'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = this.locked ? '#c8844a' : '#d7bd87'
    ctx.lineWidth = 4
    ctx.strokeRect(8, 8, w - 16, h - 16)
    ctx.strokeStyle = 'rgba(215,189,135,0.25)'
    ctx.lineWidth = 1
    ctx.strokeRect(15, 15, w - 30, h - 30)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#f1dfb4'
    ctx.font = '700 27px Georgia, serif'
    ctx.fillText(this.name.toUpperCase(), w / 2, 52)
    ctx.fillStyle = this.locked ? '#e0a46b' : '#cdb98d'
    ctx.font = '600 17px Arial, sans-serif'
    ctx.fillText(this.locked ? 'FOR SALE · ' + '$' + this.price.toLocaleString('en-US') : this.crop.name.toUpperCase() + ' · ' + this.w + ' × ' + this.d + ' M', w / 2, 84)
    ctx.fillStyle = 'rgba(241,223,180,.55)'
    ctx.font = '500 12px Arial, sans-serif'
    ctx.fillText(this.locked ? 'PRESS E AT THE SIGN TO BUY' : 'HARVEST VALLEY FIELDS', w / 2, 112)
    this.signTexture.needsUpdate = true
  }

  unlock() {
    this.locked = false
    this.drawSign()
  }

  redrawSoil() {
    const ctx = this.soilCtx
    const s = 16
    const r = rng(900 + this.id * 7)
    ctx.clearRect(0, 0, this.soilCanvas.width, this.soilCanvas.height)
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const i = row * this.cols + col
        const state = this.soil[i]
        let base
        if (state === 0) base = '#6b7c4b'
        else if (state === 1) base = '#5d452d'
        else if (state === 2) {
          const g = this.growth[i]
          base = g > 0.82 ? '#6b512c' : g > 0.35 ? '#4d4227' : '#493b28'
        } else base = '#8b7648'
        ctx.fillStyle = base
        ctx.fillRect(col * s, row * s, s, s)
        // Fine soil texture
        for (let k = 0; k < 16; k++) {
          const x = col * s + r() * s
          const y = row * s + r() * s
          if (state === 0) {
            ctx.fillStyle = r() > 0.5 ? 'rgba(110,135,72,0.4)' : 'rgba(69,91,47,0.35)'
            ctx.fillRect(x, y, 1.2, 1.2)
          } else if (state === 1) {
            ctx.fillStyle = r() > 0.5 ? 'rgba(119,88,54,0.38)' : 'rgba(53,37,22,0.36)'
            ctx.fillRect(x, y, 1.2, 1.2)
          } else if (state === 2) {
            ctx.fillStyle = r() > 0.45 ? 'rgba(86,107,54,0.45)' : 'rgba(43,33,19,0.35)'
            ctx.fillRect(x, y, 1, 1)
          } else {
            ctx.fillStyle = r() > 0.45 ? 'rgba(211,185,118,0.35)' : 'rgba(102,82,45,0.4)'
            ctx.fillRect(x, y, 1.5, 1)
          }
        }
        // Furrows / rows
        if (state === 1 || state === 2) {
          ctx.strokeStyle = state === 1 ? 'rgba(35,24,13,0.34)' : 'rgba(33,27,15,0.28)'
          ctx.lineWidth = 1.2
          ctx.beginPath()
          ctx.moveTo(col * s + 1, row * s + s * 0.48)
          ctx.lineTo(col * s + s - 1, row * s + s * 0.48)
          ctx.stroke()
          ctx.strokeStyle = 'rgba(145,112,67,0.18)'
          ctx.beginPath()
          ctx.moveTo(col * s + 1, row * s + s * 0.67)
          ctx.lineTo(col * s + s - 1, row * s + s * 0.67)
          ctx.stroke()
        }
        if (state === 2 && this.fert[i]) {
          ctx.fillStyle = 'rgba(120,152,72,0.12)'
          ctx.fillRect(col * s, row * s, s, s)
        }
      }
    }
    // A few wheel-track scars across the field
    ctx.strokeStyle = 'rgba(52,38,23,0.1)'
    ctx.lineWidth = 2
    for (let i = 0; i < 4; i++) {
      const y = r() * this.soilCanvas.height
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.bezierCurveTo(this.soilCanvas.width * 0.3, y + 7, this.soilCanvas.width * 0.7, y - 7, this.soilCanvas.width, y + 2)
      ctx.stroke()
    }
    this.soilTexture.needsUpdate = true
    this.dirtySoil = false
  }

  updateCropMatrices(force = false) {
    const dummy = new THREE.Object3D()
    const cw = this.w / this.cols
    const cd = this.d / this.rows
    let seeded = 0, ripe = 0, fert = 0, tilled = 0, growthSum = 0
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const i = row * this.cols + col
        const state = this.soil[i]
        if (state === 1) tilled++
        if (state === 2) {
          seeded++
          growthSum += this.growth[i]
          if (this.growth[i] >= 0.96) ripe++
          if (this.fert[i]) fert++
        }
        let sx = 0, sy = 0, sz = 0
        if (state === 2 && this.growth[i] > 0.004) {
          const g = this.growth[i]
          const wScale = this.crop.width * (0.72 + g * 0.28)
          const hScale = this.crop.height * (0.08 + Math.pow(g, 0.72) * 0.92)
          dummy.position.set(
            -this.w / 2 + (col + 0.5) * cw + this.jitterX[i],
            0.01,
            -this.d / 2 + (row + 0.5) * cd + this.jitterZ[i]
          )
          dummy.rotation.set(0, this.rotation[i], 0)
          dummy.scale.set(wScale, hScale, wScale)
          dummy.updateMatrix()
          this.cropMesh.setMatrixAt(i, dummy.matrix)
          sx = 1
        } else {
          dummy.position.set(0, -10, 0)
          dummy.scale.set(0.0001, 0.0001, 0.0001)
          dummy.rotation.set(0, 0, 0)
          dummy.updateMatrix()
          this.cropMesh.setMatrixAt(i, dummy.matrix)
        }
        if (sx === 0 && force) this.cropMesh.setMatrixAt(i, dummy.matrix)
      }
    }
    this.cropMesh.instanceMatrix.needsUpdate = true
    this.seededCount = seeded
    this.ripeCount = ripe
    this.fertCount = fert
    this.tilledCount = tilled
    this.avgGrowth = seeded ? growthSum / seeded : 0
    this.percentWorked = this.n ? (this.soil.reduce((a, v) => a + (v > 0 ? 1 : 0), 0) / this.n) : 0
  }

  updateStats() {
    let seeded = 0, ripe = 0, fert = 0, tilled = 0, stubble = 0, growthSum = 0
    for (let i = 0; i < this.n; i++) {
      const s = this.soil[i]
      if (s === 1) tilled++
      if (s === 3) stubble++
      if (s === 2) {
        seeded++
        growthSum += this.growth[i]
        if (this.growth[i] >= 0.96) ripe++
        if (this.fert[i]) fert++
      }
    }
    this.seededCount = seeded
    this.ripeCount = ripe
    this.fertCount = fert
    this.tilledCount = tilled
    this.stubbleCount = stubble
    this.avgGrowth = seeded ? growthSum / seeded : 0
  }

  update(dt, elapsed, weatherMultiplier = 1) {
    let changed = false
    let growing = 0
    for (let i = 0; i < this.n; i++) {
      if (this.soil[i] === 2 && this.growth[i] < 1) {
        const speed = (this.fert[i] ? 1.32 : 1) * weatherMultiplier / this.crop.growTime
        this.growth[i] = Math.min(1, this.growth[i] + dt * speed)
        growing++
        changed = true
      }
    }
    this.cropTimer += dt
    if (changed && this.cropTimer > 0.18) {
      this.updateStats()
      this.updateCropMatrices()
      this.cropTimer = 0
      // Repaint the soil only when the crop visibly crosses a growth step.
      const bucket = Math.floor(this.avgGrowth * 8)
      if (bucket !== this.soilGrowthBucket) {
        this.soilGrowthBucket = bucket
        if (this.avgGrowth > 0.3) this.dirtySoil = true
      }
    }
    if (this.dirtySoil) this.redrawSoil()
  }

  contains(px, pz, margin = 0) {
    return px >= this.x - this.w / 2 - margin && px <= this.x + this.w / 2 + margin &&
      pz >= this.z - this.d / 2 - margin && pz <= this.z + this.d / 2 + margin
  }

  localToCell(px, pz) {
    const col = Math.floor((px - (this.x - this.w / 2)) / this.cell)
    const row = Math.floor((pz - (this.z - this.d / 2)) / this.cell)
    return { col, row, i: row * this.cols + col }
  }

  applyTool(type, px, pz, radius, resources, stats) {
    if (this.locked) return { count: 0, reason: 'locked' }
    const halfW = this.w / 2, halfD = this.d / 2
    const cx = clamp(px, this.x - halfW, this.x + halfW)
    const cz = clamp(pz, this.z - halfD, this.z + halfD)
    const minCol = Math.max(0, Math.floor((cx - radius - (this.x - halfW)) / this.cell))
    const maxCol = Math.min(this.cols - 1, Math.floor((cx + radius - (this.x - halfW)) / this.cell))
    const minRow = Math.max(0, Math.floor((cz - radius - (this.z - halfD)) / this.cell))
    const maxRow = Math.min(this.rows - 1, Math.floor((cz + radius - (this.z - halfD)) / this.cell))
    let count = 0
    let yieldL = 0
    let reason = ''
    const r2 = radius * radius
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const x = this.x - halfW + (col + 0.5) * this.cell
        const z = this.z - halfD + (row + 0.5) * this.cell
        const dx = x - px, dz = z - pz
        if (dx * dx + dz * dz > r2) continue
        const i = row * this.cols + col
        const s = this.soil[i]
        if (type === 'plow') {
          if (s === 0 || s === 3) {
            this.soil[i] = 1
            this.growth[i] = 0
            this.fert[i] = 0
            count++
          }
        } else if (type === 'seed') {
          if (s === 1) {
            const cost = 2.1
            if (resources.seed < cost) { reason = 'seed'; break }
            resources.seed -= cost
            this.soil[i] = 2
            this.growth[i] = 0.004
            this.fert[i] = 0
            count++
            stats.seededCells++
          }
        } else if (type === 'fert') {
          if (s === 2 && this.growth[i] < 0.93 && !this.fert[i]) {
            const cost = 1.4
            if (resources.fert < cost) { reason = 'fert'; break }
            resources.fert -= cost
            this.fert[i] = 1
            count++
            stats.fertilizedCells++
          }
        } else if (type === 'harvest') {
          if (s === 2 && this.growth[i] >= 0.955) {
            if (resources.grain + yieldL + this.crop.yield > resources.grainCapacity) { reason = 'grain'; break }
            const y = this.crop.yield * (this.fert[i] ? 1.3 : 1) * (0.92 + this.growth[i] * 0.08)
            yieldL += y
            this.soil[i] = 3
            this.growth[i] = 0
            this.fert[i] = 0
            count++
            stats.harvestedCells++
          }
        }
      }
      if (reason) break
    }
    if (count) {
      this.dirtySoil = true
      this.updateStats()
      this.updateCropMatrices()
      resources.grain += yieldL
      if (yieldL) {
        stats.grainHarvested += yieldL
        const store = resources.grainByCrop || (resources.grainByCrop = {})
        store[this.cropKey] = (store[this.cropKey] || 0) + yieldL
      }
      if (type === 'plow') this.stats.plowed += count
      if (type === 'seed') this.stats.seeded += count
      if (type === 'fert') this.stats.fertilized += count
      if (type === 'harvest') this.stats.harvested += count
    }
    return { count, yieldL, reason }
  }

  statusText() {
    if (this.locked) return 'For sale · $' + this.price.toLocaleString('en-US')
    if (this.seededCount === 0 && this.tilledCount === 0) return 'Needs plowing'
    if (this.seededCount === 0 && this.tilledCount > 0) return 'Tilled · ready to seed'
    if (this.seededCount > 0 && this.ripeCount === 0) {
      if (this.avgGrowth < 0.12) return 'Sprouting'
      if (this.avgGrowth < 0.5) return 'Growing · ' + Math.round(this.avgGrowth * 100) + '%'
      if (this.avgGrowth < 0.96) return 'Ripening · ' + Math.round(this.avgGrowth * 100) + '%'
      return 'Almost ready'
    }
    if (this.ripeCount > 0) return 'Ready to harvest'
    return 'Stubble · needs plowing'
  }

  progressPercent() {
    if (this.locked) return 0
    if (this.seededCount > 0) return this.avgGrowth
    if (this.tilledCount > 0) return this.tilledCount / this.n
    return 0
  }

  estimateYield() {
    let litres = 0
    for (let i = 0; i < this.n; i++) {
      if (this.soil[i] === 2) litres += this.crop.yield * (this.fert[i] ? 1.3 : 1)
    }
    return litres
  }

  reset(initial = 'untilled') {
    this.locked = false
    this.stats = { plowed: 0, seeded: 0, harvested: 0, fertilized: 0 }
    this.initState(initial)
    this.dirtySoil = true
    this.updateStats()
    this.updateCropMatrices(true)
    this.redrawSoil()
    this.drawSign()
  }
}

export function createFields() {
  const fields = [
    new FarmField({ id: 1, name: 'North Wheat', crop: 'wheat', x: -38, z: -24, w: 36, d: 22, initial: 'ripe' }),
    new FarmField({ id: 2, name: 'Home Field', crop: 'wheat', x: -38, z: 16, w: 36, d: 22, initial: 'untilled' }),
    new FarmField({ id: 3, name: 'South Canola', crop: 'canola', x: 4, z: 42, w: 30, d: 20, initial: 'growing' }),
    new FarmField({ id: 4, name: 'East Meadow', crop: 'corn', x: 40, z: -42, w: 30, d: 20, initial: 'untilled', locked: true, price: 8500 })
  ]
  return fields
}

export function updateSway(elapsed) {
  swayUniform.value = elapsed
}

export function cropColor(type) {
  return CROPS[type].color
}
