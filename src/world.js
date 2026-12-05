import * as THREE from 'three'
import {
  makeCanvas, canvasTexture, makeGroundTexture, makeGravelTexture, makeWoodTexture,
  makeMetalTexture, makeRoadTexture, makeStrawTexture, makeGrassTexture, makeFlowerTexture,
  makeLogoTexture, makeSignTexture, createRibbon, rng, rand, clamp, lerp, smoothstep,
  TAU, makeMat
} from './utils.js'
import { createFields } from './fields.js'

const SKY_VERT = `
varying vec3 vWorldPosition;
void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPosition.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`
const SKY_FRAG = `
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform vec3 groundColor;
uniform vec3 sunColor;
uniform vec3 sunDir;
uniform float sunGlow;
varying vec3 vWorldPosition;
void main() {
  vec3 dir = normalize(vWorldPosition);
  float h = clamp(dir.y, -0.08, 1.0);
  float grad = pow(clamp(h, 0.0, 1.0), 0.62);
  vec3 col = mix(horizonColor, topColor, grad);
  col = mix(groundColor, col, smoothstep(-0.08, 0.025, h));
  float d = max(dot(dir, normalize(sunDir)), 0.0);
  col += sunColor * (pow(d, 18.0) * 0.18 * sunGlow + pow(d, 380.0) * 1.5 * sunGlow);
  float band = smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.12, 0.35, h));
  col += sunColor * band * 0.028 * sunGlow;
  gl_FragColor = vec4(col, 1.0);
}
`

function addBox(parent, w, h, d, mat, x = 0, y = 0, z = 0, ry = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  m.rotation.y = ry
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}

function addCyl(parent, rt, rb, h, seg, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat)
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}

function makeSky(scene) {
  const uniforms = {
    topColor: { value: new THREE.Color(0x5f90b6) },
    horizonColor: { value: new THREE.Color(0xd6d9bd) },
    groundColor: { value: new THREE.Color(0x9ba987) },
    sunColor: { value: new THREE.Color(0xffe1a3) },
    sunDir: { value: new THREE.Vector3(0.6, 0.4, -0.3).normalize() },
    sunGlow: { value: 1 }
  }
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false
  })
  const sky = new THREE.Mesh(new THREE.SphereGeometry(360, 32, 18), mat)
  sky.renderOrder = -100
  scene.add(sky)

  // Sun glow sprite
  const sc = makeCanvas(128, 128)
  const sctx = sc.getContext('2d')
  const grad = sctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255,248,210,1)')
  grad.addColorStop(0.12, 'rgba(255,232,164,.95)')
  grad.addColorStop(0.35, 'rgba(255,206,123,.32)')
  grad.addColorStop(1, 'rgba(255,190,100,0)')
  sctx.fillStyle = grad
  sctx.fillRect(0, 0, 128, 128)
  const sunTex = new THREE.CanvasTexture(sc)
  sunTex.colorSpace = THREE.SRGBColorSpace
  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: sunTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false
  }))
  sunSprite.scale.setScalar(64)
  scene.add(sunSprite)

  // Stars
  const starR = rng(811)
  const starPos = new Float32Array(900 * 3)
  for (let i = 0; i < 900; i++) {
    const theta = starR() * TAU
    const phi = Math.acos(rand(starR, 0.05, 0.95))
    const r = 330
    starPos[i * 3] = Math.cos(theta) * Math.sin(phi) * r
    starPos[i * 3 + 1] = Math.cos(phi) * r
    starPos[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * r
  }
  const starGeo = new THREE.BufferGeometry()
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
  const starMat = new THREE.PointsMaterial({
    color: 0xdfe8ff, size: 1.25, sizeAttenuation: false, transparent: true, opacity: 0,
    depthWrite: false, fog: false
  })
  const stars = new THREE.Points(starGeo, starMat)
  stars.renderOrder = -99
  scene.add(stars)

  return { sky, uniforms, sunSprite, stars, starMat }
}

function makeGround(scene) {
  const tex = canvasTexture(makeGroundTexture(), { repeatX: 32, repeatY: 32 })
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 })
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 420, 1, 1), mat)
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(ground)

  // Distant low-poly hills and treeline
  const hillR = rng(321)
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x6f8554, roughness: 1, flatShading: true })
  const hillMat2 = new THREE.MeshStandardMaterial({ color: 0x5f7752, roughness: 1, flatShading: true })
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + rand(hillR, -0.1, 0.1)
    const r = rand(hillR, 155, 230)
    const geo = new THREE.IcosahedronGeometry(1, 1)
    const hill = new THREE.Mesh(geo, i % 2 ? hillMat : hillMat2)
    hill.position.set(Math.cos(a) * r, rand(hillR, -14, -5), Math.sin(a) * r)
    hill.scale.set(rand(hillR, 32, 66), rand(hillR, 10, 28), rand(hillR, 28, 58))
    hill.rotation.y = hillR() * TAU
    hill.receiveShadow = true
    scene.add(hill)
  }

  // Far forest silhouette
  const farTreeCount = 160
  const coneGeo = new THREE.ConeGeometry(1, 1, 5)
  coneGeo.translate(0, 0.5, 0)
  const farMat = new THREE.MeshStandardMaterial({ color: 0x425d40, roughness: 1, flatShading: true })
  const farTrees = new THREE.InstancedMesh(coneGeo, farMat, farTreeCount)
  const dummy = new THREE.Object3D()
  for (let i = 0; i < farTreeCount; i++) {
    const a = (i / farTreeCount) * TAU + rand(hillR, -0.035, 0.035)
    const r = rand(hillR, 112, 150)
    const h = rand(hillR, 8, 18)
    dummy.position.set(Math.cos(a) * r, 0, Math.sin(a) * r)
    dummy.scale.set(rand(hillR, 2.2, 4.5), h, rand(hillR, 2.2, 4.5))
    dummy.rotation.y = hillR() * TAU
    dummy.updateMatrix()
    farTrees.setMatrixAt(i, dummy.matrix)
  }
  farTrees.instanceMatrix.needsUpdate = true
  scene.add(farTrees)

  return ground
}

function buildPaths(scene) {
  const gravel = canvasTexture(makeGravelTexture(), { repeatX: 1, repeatY: 1 })
  gravel.wrapS = gravel.wrapT = THREE.RepeatWrapping
  const mat = new THREE.MeshStandardMaterial({ map: gravel, roughness: 1, metalness: 0 })
  const paths = [
    { pts: [[-64, 2], [-42, 2], [-24, 3], [-12, 7], [6, 8], [26, 8], [50, 8], [70, 8], [84, 8]], w: 7 },
    { pts: [[-8, 8], [-8, -2], [-18, -8], [-27, -13]], w: 5.2 },
    { pts: [[8, 8], [10, 22], [10, 31]], w: 5 },
    { pts: [[30, 8], [36, 20], [47, 22]], w: 5.5 },
    { pts: [[32, 8], [34, -8], [34, 24], [42, 27]], w: 5 },
    { pts: [[58, 8], [68, 8], [78, 8], [86, 8]], w: 7 },
    { pts: [[30, 8], [34, -15], [38, -26], [40, -31]], w: 5.2 }
  ]
  for (const path of paths) {
    const geo = createRibbon(path.pts, path.w, 0.035)
    const mesh = new THREE.Mesh(geo, mat)
    mesh.receiveShadow = true
    scene.add(mesh)
  }
  // Farmyard apron
  const apronTex = canvasTexture(makeGravelTexture(77), { repeatX: 6, repeatY: 7 })
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(38, 44), new THREE.MeshStandardMaterial({ map: apronTex, roughness: 1 }))
  apron.rotation.x = -Math.PI / 2
  apron.position.set(48, 0.028, 13)
  apron.receiveShadow = true
  scene.add(apron)

  // Road
  const roadTex = canvasTexture(makeRoadTexture(), { repeatX: 1, repeatY: 14 })
  const road = new THREE.Mesh(new THREE.PlaneGeometry(10, 320), new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.96 }))
  road.rotation.x = -Math.PI / 2
  road.position.set(94, 0.032, 0)
  road.receiveShadow = true
  scene.add(road)
  // Verge
  for (const x of [88.2, 99.8]) {
    const verge = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 320), new THREE.MeshStandardMaterial({ color: 0x6d804a, roughness: 1 }))
    verge.rotation.x = -Math.PI / 2
    verge.position.set(x, 0.034, 0)
    verge.receiveShadow = true
    scene.add(verge)
  }

  return { gravel, mat }
}

function buildBarn(scene, colliders) {
  const group = new THREE.Group()
  group.position.set(58, 0, 20)
  group.rotation.y = -Math.PI / 2
  const wood = new THREE.MeshStandardMaterial({ map: canvasTexture(makeWoodTexture(31, [132, 63, 46]), { repeatX: 3, repeatY: 2 }), roughness: 0.92 })
  const woodDark = new THREE.MeshStandardMaterial({ map: canvasTexture(makeWoodTexture(32, [85, 43, 34]), { repeatX: 3, repeatY: 2 }), roughness: 0.94 })
  const white = new THREE.MeshStandardMaterial({ color: 0xe9e0c7, roughness: 0.8 })
  const stone = new THREE.MeshStandardMaterial({ color: 0x797565, roughness: 1, flatShading: true })
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x3f4540, roughness: 0.9, metalness: 0.05 })
  const windowMat = new THREE.MeshStandardMaterial({ color: 0xffcf7c, emissive: 0xffb955, emissiveIntensity: 0.8, roughness: 0.35 })

  // Foundation and body
  addBox(group, 11.6, 0.6, 16.6, stone, 0, 0.3, 0)
  addBox(group, 11, 6.2, 16, wood, 0, 3.5, 0)
  // Plank trim
  for (let i = -5; i <= 5; i++) {
    addBox(group, 0.08, 6.0, 16.02, white, i * 1.05, 3.5, 0)
  }
  // Gable triangles
  const triShape = new THREE.Shape()
  triShape.moveTo(-5.5, 0); triShape.lineTo(5.5, 0); triShape.lineTo(0, 3.5); triShape.lineTo(-5.5, 0)
  const triGeo = new THREE.ShapeGeometry(triShape)
  const frontGable = new THREE.Mesh(triGeo, wood)
  frontGable.position.set(0, 6.6, 8.03)
  frontGable.castShadow = true
  group.add(frontGable)
  const backGable = new THREE.Mesh(triGeo, wood)
  backGable.position.set(0, 6.6, -8.03)
  backGable.rotation.y = Math.PI
  backGable.castShadow = true
  group.add(backGable)
  // Roof panels
  const roofL = addBox(group, 6.8, 0.34, 17.1, roofMat, -2.95, 7.92, 0)
  roofL.rotation.z = 0.52
  const roofR = addBox(group, 6.8, 0.34, 17.1, roofMat, 2.95, 7.92, 0)
  roofR.rotation.z = -0.52
  // Roof ridge + trim
  addBox(group, 0.26, 0.25, 17.25, white, 0, 9.55, 0)
  addBox(group, 0.18, 0.18, 17.2, white, -5.8, 6.42, 0)
  addBox(group, 0.18, 0.18, 17.2, white, 5.8, 6.42, 0)

  // Big sliding door
  addBox(group, 5.2, 4.6, 0.18, woodDark, 0, 2.65, 8.08)
  addBox(group, 0.16, 4.6, 0.2, white, -2.66, 2.65, 8.18)
  addBox(group, 0.16, 4.6, 0.2, white, 2.66, 2.65, 8.18)
  addBox(group, 5.3, 0.16, 0.2, white, 0, 4.96, 8.18)
  const brace1 = addBox(group, 0.18, 6.0, 0.2, white, 0, 2.65, 8.2)
  brace1.rotation.z = 0.75
  const brace2 = addBox(group, 0.18, 6.0, 0.2, white, 0, 2.65, 8.2)
  brace2.rotation.z = -0.75
  // Hayloft
  addBox(group, 2.6, 2.0, 0.15, woodDark, 0, 7.25, 8.1)
  addBox(group, 2.7, 0.14, 0.22, white, 0, 8.27, 8.18)
  addBox(group, 0.14, 2.0, 0.22, white, -1.37, 7.25, 8.18)
  addBox(group, 0.14, 2.0, 0.22, white, 1.37, 7.25, 8.18)
  // Cupola
  addBox(group, 1.1, 1.0, 1.1, woodDark, 0, 10.0, 0)
  addBox(group, 1.35, 0.12, 1.35, roofMat, 0, 10.55, 0)
  const vane = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.7, 4), white)
  vane.position.set(0, 11.0, 0)
  vane.rotation.z = Math.PI
  group.add(vane)
  // Side windows / vents
  for (const side of [-1, 1]) {
    addBox(group, 0.14, 1.0, 1.8, woodDark, side * 5.53, 4.3, 2.6)
    addBox(group, 0.16, 0.1, 1.9, white, side * 5.6, 4.83, 2.6)
    addBox(group, 0.16, 0.1, 1.9, white, side * 5.6, 3.77, 2.6)
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.8), windowMat)
    win.position.set(side * 5.61, 4.3, 2.6)
    win.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2
    group.add(win)
  }

  scene.add(group)
  group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
  colliders.push({ x: 58, z: 20, r: 9.6 })
  return group
}

function buildSilo(scene, x, z, radius, height, colliders) {
  const group = new THREE.Group()
  group.position.set(x, 0, z)
  const metal = new THREE.MeshStandardMaterial({
    map: canvasTexture(makeMetalTexture(42), { repeatX: 7, repeatY: 4 }),
    color: 0xbfc0b1, roughness: 0.55, metalness: 0.55
  })
  const metalDark = new THREE.MeshStandardMaterial({ color: 0x7e8177, roughness: 0.6, metalness: 0.55 })
  const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 24), metal)
  body.position.y = height / 2
  body.castShadow = true
  body.receiveShadow = true
  group.add(body)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 8, 0, TAU, 0, Math.PI / 2), metalDark)
  dome.position.y = height
  dome.scale.y = 0.62
  dome.castShadow = true
  group.add(dome)
  // Corrugation rings
  for (let y = 2; y < height; y += 3) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.015, 0.035, 4, 24), metalDark)
    ring.rotation.x = Math.PI / 2
    ring.position.y = y
    group.add(ring)
  }
  // Ladder
  const ladder = new THREE.Group()
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, height + 0.3, 0.06), metalDark)
    rail.position.set(side * 0.28, (height + 0.3) / 2, radius + 0.08)
    ladder.add(rail)
  }
  for (let y = 0.5; y < height; y += 0.7) {
    const rung = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.05), metalDark)
    rung.position.set(0, y, radius + 0.08)
    ladder.add(rung)
  }
  group.add(ladder)
  // Top hatch
  const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.16, 12), metalDark)
  hatch.position.y = height + radius * 0.58
  group.add(hatch)
  scene.add(group)
  colliders.push({ x, z, r: radius + 1.0 })
  return group
}

function buildFarmhouse(scene, colliders) {
  const group = new THREE.Group()
  group.position.set(45, 0, -12)
  const wall = new THREE.MeshStandardMaterial({ color: 0xd8cfb4, roughness: 0.88 })
  const wallDark = new THREE.MeshStandardMaterial({ color: 0xb8a98a, roughness: 0.92 })
  const trim = new THREE.MeshStandardMaterial({ color: 0xf1e8d0, roughness: 0.75 })
  const roof = new THREE.MeshStandardMaterial({ color: 0x3d3d38, roughness: 0.88 })
  const glass = new THREE.MeshStandardMaterial({ color: 0xffd08a, emissive: 0xffb65b, emissiveIntensity: 0.55, roughness: 0.3 })
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x493226, roughness: 0.8 })

  addBox(group, 11, 4.6, 9, wall, 0, 2.3, 0)
  addBox(group, 11.4, 0.45, 9.4, wallDark, 0, 0.22, 0)
  // Gable
  const tri = new THREE.Shape()
  tri.moveTo(-5.5, 0); tri.lineTo(5.5, 0); tri.lineTo(0, 3.4); tri.lineTo(-5.5, 0)
  const triGeo = new THREE.ShapeGeometry(tri)
  const gableF = new THREE.Mesh(triGeo, wall)
  gableF.position.set(0, 4.6, 4.52)
  group.add(gableF)
  const gableB = new THREE.Mesh(triGeo, wall)
  gableB.position.set(0, 4.6, -4.52)
  gableB.rotation.y = Math.PI
  group.add(gableB)
  const roofL = addBox(group, 6.9, 0.3, 10.4, roof, -2.8, 5.8, 0)
  roofL.rotation.z = 0.55
  const roofR = addBox(group, 6.9, 0.3, 10.4, roof, 2.8, 5.8, 0)
  roofR.rotation.z = -0.55
  addBox(group, 0.16, 0.16, 10.5, trim, 0, 7.25, 0)
  // Door and porch
  addBox(group, 1.6, 3.0, 0.2, doorMat, 0.8, 1.7, 4.56)
  addBox(group, 0.18, 3.0, 0.24, trim, 0.02, 1.7, 4.66)
  addBox(group, 0.18, 3.0, 0.24, trim, 1.58, 1.7, 4.66)
  addBox(group, 2.0, 0.14, 0.24, trim, 0.8, 3.2, 4.66)
  const porch = new THREE.Group()
  porch.position.set(0.8, 0, 5.9)
  addBox(porch, 4.4, 0.22, 2.8, wallDark, 0, 0.3, 0)
  addBox(porch, 4.8, 0.16, 3.1, roof, 0, 3.35, 0)
  for (const x of [-2.0, 2.0]) {
    addBox(porch, 0.18, 3.0, 0.18, trim, x, 1.8, 1.15)
  }
  addBox(porch, 4.2, 0.12, 0.12, trim, 0, 1.1, 1.15)
  group.add(porch)
  // Windows
  const windowPositions = [
    [-3.4, 2.45, 4.56, 0], [3.2, 2.45, 4.56, 0],
    [-5.56, 2.45, -1.4, Math.PI / 2], [5.56, 2.45, -1.4, -Math.PI / 2]
  ]
  for (const [x, y, z, ry] of windowPositions) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.55), glass)
    w.position.set(x, y, z)
    w.rotation.y = ry
    group.add(w)
    // frame
    const frame = new THREE.Group()
    frame.position.set(x, y, z)
    frame.rotation.y = ry
    addBox(frame, 1.5, 0.1, 0.08, trim, 0, 0.82, 0)
    addBox(frame, 1.5, 0.1, 0.08, trim, 0, -0.82, 0)
    addBox(frame, 0.1, 1.7, 0.08, trim, -0.7, 0, 0)
    addBox(frame, 0.1, 1.7, 0.08, trim, 0.7, 0, 0)
    addBox(frame, 0.07, 1.55, 0.09, trim, 0, 0, 0)
    group.add(frame)
    // shutters
    for (const side of [-1, 1]) {
      addBox(group, 0.38, 1.55, 0.08, wallDark, x + side * 1.05, y, z + (ry === 0 ? 0.02 : 0), ry)
    }
  }
  // Chimney
  addBox(group, 0.8, 2.6, 0.8, wallDark, 3.4, 7.0, -1.6)
  addBox(group, 1.0, 0.16, 1.0, trim, 3.4, 8.32, -1.6)
  // Mailbox
  addBox(group, 0.12, 1.2, 0.12, trim, -4.4, 0.6, 5.8)
  addBox(group, 0.7, 0.4, 0.45, new THREE.MeshStandardMaterial({ color: 0x59645a, roughness: 0.6 }), -4.4, 1.35, 5.8)
  scene.add(group)
  group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
  colliders.push({ x: 45, z: -12, r: 7.4 })
  return group
}

function buildGrainElevator(scene, colliders) {
  const group = new THREE.Group()
  group.position.set(79, 0, 6)
  const metal = new THREE.MeshStandardMaterial({
    map: canvasTexture(makeMetalTexture(71), { repeatX: 6, repeatY: 5 }),
    color: 0xb8b7a8, roughness: 0.5, metalness: 0.6
  })
  const metalDark = new THREE.MeshStandardMaterial({ color: 0x74776d, roughness: 0.6, metalness: 0.55 })
  const concrete = new THREE.MeshStandardMaterial({ color: 0x9d998a, roughness: 1 })
  const office = new THREE.MeshStandardMaterial({ color: 0x8b8d78, roughness: 0.9 })
  const signMat = new THREE.MeshStandardMaterial({ map: canvasTexture(makeLogoTexture()), transparent: true, roughness: 0.7 })
  // Scale pad
  addBox(group, 16, 0.14, 10, concrete, 0, 0.07, 0)
  // Bins
  for (const [x, z, r, h] of [[-4.2, -2.2, 2.7, 13], [2.2, -3.2, 2.4, 11], [-0.6, 3.6, 2.2, 9.5]]) {
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 22), metal)
    bin.position.set(x, h / 2, z)
    bin.castShadow = true; bin.receiveShadow = true
    group.add(bin)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 22, 6, 0, TAU, 0, Math.PI / 2), metalDark)
    dome.position.set(x, h, z)
    dome.scale.y = 0.55
    group.add(dome)
    for (let y = 2; y < h; y += 2.8) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 0.02, 0.04, 4, 22), metalDark)
      ring.rotation.x = Math.PI / 2
      ring.position.set(x, y, z)
      group.add(ring)
    }
    const ladder = new THREE.Group()
    for (const s of [-1, 1]) {
      addBox(ladder, 0.05, h + 0.2, 0.05, metalDark, s * 0.22, (h + 0.2) / 2, r + 0.05)
    }
    for (let y = 0.5; y < h; y += 0.7) {
      addBox(ladder, 0.5, 0.04, 0.04, metalDark, 0, y, r + 0.05)
    }
    ladder.position.set(x, 0, z)
    group.add(ladder)
  }
  // Office / weigh station
  addBox(group, 5.2, 3.2, 4.4, office, 6.0, 1.6, 2.6)
  addBox(group, 5.6, 0.18, 4.8, metalDark, 6.0, 3.28, 2.6)
  addBox(group, 3.0, 1.8, 0.12, new THREE.MeshStandardMaterial({ color: 0x93b5ba, roughness: 0.3, metalness: 0.2 }), 6.0, 1.85, 4.82)
  // Sign
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(8.0, 4.0), signMat)
  sign.position.set(1.8, 6.2, 5.9)
  group.add(sign)
  // Conveyor
  const conveyor = addBox(group, 0.8, 0.5, 9, metalDark, -1.4, 4.2, 4.0)
  conveyor.rotation.x = -0.28
  // Lights
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffe8af, emissive: 0xffc661, emissiveIntensity: 1.2 })
  for (const x of [-4.2, 2.2, 6]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), lampMat)
    lamp.position.set(x, 4.0, 5.6)
    group.add(lamp)
  }
  scene.add(group)
  group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
  colliders.push({ x: 79, z: 6, r: 7.8 })
  return group
}

function buildFuelAndSupply(scene, colliders) {
  const group = new THREE.Group()
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd5a52e, roughness: 0.55, metalness: 0.2 })
  const yellowDark = new THREE.MeshStandardMaterial({ color: 0xa87b1e, roughness: 0.65 })
  const steel = new THREE.MeshStandardMaterial({ color: 0x6b6d63, roughness: 0.55, metalness: 0.5 })
  const concrete = new THREE.MeshStandardMaterial({ color: 0x9c998c, roughness: 1 })
  const green = new THREE.MeshStandardMaterial({ color: 0x456a3c, roughness: 0.85 })
  const roof = new THREE.MeshStandardMaterial({ color: 0x50514a, roughness: 0.8, metalness: 0.1 })
  const glass = new THREE.MeshStandardMaterial({ color: 0xffd28a, emissive: 0xffb85b, emissiveIntensity: 0.5 })

  // Fuel pad
  addBox(group, 12, 0.1, 10, concrete, 0, 0.05, 0)
  // Canopy
  for (const x of [-3.4, 3.4]) {
    for (const z of [-2.4, 2.4]) {
      addBox(group, 0.22, 4.2, 0.22, steel, x, 2.1, z)
    }
  }
  addBox(group, 8.6, 0.26, 6.4, roof, 0, 4.3, 0)
  addBox(group, 8.8, 0.12, 6.6, yellow, 0, 4.45, 0)
  // Pump
  addBox(group, 1.1, 2.2, 0.8, yellow, 0, 1.1, 0.2)
  addBox(group, 1.16, 0.35, 0.86, yellowDark, 0, 2.25, 0.2)
  const display = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.34), glass)
  display.position.set(0, 1.7, 0.62)
  group.add(display)
  const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.4, 0.12), steel)
  nozzle.position.set(0.68, 1.25, 0.2)
  group.add(nozzle)
  // Fuel tank
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 6.2, 18), steel)
  tank.rotation.z = Math.PI / 2
  tank.position.set(-4.5, 1.5, 3.4)
  tank.castShadow = true
  group.add(tank)
  for (const x of [-7.2, -1.8]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.5, 1.2), steel)
    leg.position.set(x, 0.75, 3.4)
    group.add(leg)
  }

  // Supply shed
  addBox(group, 10, 0.1, 9, concrete, 11.5, 0.05, 0.5)
  addBox(group, 8.4, 3.6, 6.4, green, 11.5, 1.8, 0.8)
  addBox(group, 9.2, 0.22, 7.2, roof, 11.5, 3.72, 0.8)
  addBox(group, 5.2, 2.6, 0.18, new THREE.MeshStandardMaterial({ color: 0x263121, roughness: 0.9 }), 11.5, 1.3, 4.0)
  // Pallets and bags
  const palletMat = new THREE.MeshStandardMaterial({ map: canvasTexture(makeWoodTexture(55, [142, 113, 72]), { repeatX: 1, repeatY: 1 }), roughness: 1 })
  const bagMat = new THREE.MeshStandardMaterial({ color: 0xd7c38c, roughness: 0.95 })
  for (let i = 0; i < 3; i++) {
    addBox(group, 1.6, 0.16, 1.2, palletMat, 9.2 + i * 1.9, 0.13, 2.2)
    addBox(group, 1.35, 0.65, 1.0, bagMat, 9.2 + i * 1.9, 0.55, 2.2)
    addBox(group, 1.35, 0.65, 1.0, bagMat, 9.2 + i * 1.9, 1.22, 2.2)
  }
  // Seed sign
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.7), new THREE.MeshStandardMaterial({
    map: canvasTexture(makeSignTexture(['SEED & SUPPLY', 'REFILL HERE'], { width: 320, height: 150 })), roughness: 0.8
  }))
  sign.position.set(11.5, 2.5, 4.12)
  group.add(sign)

  group.position.set(35, 0, 29)
  scene.add(group)
  group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
  colliders.push({ x: 33.5, z: 31.4, r: 5.2 })
  colliders.push({ x: 46.5, z: 29.5, r: 5.0 })
  return group
}

function buildWindmill(scene) {
  const group = new THREE.Group()
  group.position.set(16, 0, -44)
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a7654, roughness: 0.95 })
  const woodDark = new THREE.MeshStandardMaterial({ color: 0x5d4b35, roughness: 0.95 })
  const metal = new THREE.MeshStandardMaterial({ color: 0x6f7167, roughness: 0.7, metalness: 0.35 })
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xd8c9a4, roughness: 0.9, side: THREE.DoubleSide })
  // Four tapered legs
  for (const [x, z] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]]) {
    const leg = addBox(group, 0.22, 8.2, 0.22, wood, x * 0.55, 4.1, z * 0.55)
    leg.rotation.z = -x * 0.06
    leg.rotation.x = z * 0.06
  }
  // Cross braces
  for (const y of [1.2, 3.6, 6.2]) {
    addBox(group, 3.0, 0.14, 0.14, woodDark, 0, y, 1.1)
    addBox(group, 3.0, 0.14, 0.14, woodDark, 0, y, -1.1)
    addBox(group, 0.14, 0.14, 3.0, woodDark, 1.1, y, 0)
    addBox(group, 0.14, 0.14, 3.0, woodDark, -1.1, y, 0)
  }
  addBox(group, 2.0, 0.5, 2.0, woodDark, 0, 8.3, 0)
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.8, 10), metal)
  hub.rotation.x = Math.PI / 2
  hub.position.set(0, 8.4, 1.25)
  group.add(hub)
  const blades = new THREE.Group()
  blades.position.set(0, 8.4, 1.55)
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group()
    arm.rotation.z = (i / 4) * TAU
    const spar = addBox(arm, 0.12, 4.6, 0.08, woodDark, 0, 2.3, 0)
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 3.6), bladeMat)
    sail.position.set(0.45, 2.3, 0.02)
    arm.add(sail)
    blades.add(arm)
  }
  // Tail
  addBox(group, 0.12, 0.12, 3.3, woodDark, 0, 8.4, -2.3)
  const tail = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.8), bladeMat)
  tail.position.set(0, 8.8, -4.0)
  tail.rotation.y = Math.PI / 2
  group.add(tail)
  group.add(blades)
  scene.add(group)
  group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
  return { group, blades }
}

function buildPond(scene, colliders) {
  const group = new THREE.Group()
  group.position.set(12, 0, -6)
  const mud = new THREE.MeshStandardMaterial({ color: 0x6f6343, roughness: 1 })
  const rim = new THREE.Mesh(new THREE.CircleGeometry(7.4, 18), mud)
  rim.rotation.x = -Math.PI / 2
  rim.scale.set(1.28, 1, 1)
  rim.position.y = 0.038
  group.add(rim)
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x3f747a, roughness: 0.18, metalness: 0.35, transparent: true, opacity: 0.88
  })
  const water = new THREE.Mesh(new THREE.CircleGeometry(6.5, 18), waterMat)
  water.rotation.x = -Math.PI / 2
  water.scale.set(1.28, 1, 1)
  water.position.y = 0.055
  group.add(water)
  // Dock
  const wood = new THREE.MeshStandardMaterial({ map: canvasTexture(makeWoodTexture(83, [112, 85, 58]), { repeatX: 2, repeatY: 1 }), roughness: 1 })
  for (let i = 0; i < 4; i++) {
    addBox(group, 0.25, 0.16, 5.0, wood, -2.4, 0.4, -5.2 + i * 1.15)
  }
  for (const z of [-5.2, -3.5, -1.6]) {
    addBox(group, 0.14, 1.2, 0.14, wood, -4.1, 0.6, z)
    addBox(group, 0.14, 1.2, 0.14, wood, -0.7, 0.6, z)
  }
  // Reeds
  const reedMat = new THREE.MeshStandardMaterial({ color: 0x6f7f43, roughness: 1, side: THREE.DoubleSide })
  const reedGeo = new THREE.PlaneGeometry(0.35, 1.8)
  reedGeo.translate(0, 0.9, 0)
  for (let i = 0; i < 26; i++) {
    const a = rand(rng(11 + i), 0, TAU)
    const rr = rand(rng(17 + i), 6.5, 7.8)
    const reed = new THREE.Mesh(reedGeo, reedMat)
    reed.position.set(Math.cos(a) * rr * 1.28, 0.02, Math.sin(a) * rr)
    reed.rotation.y = rand(rng(21 + i), 0, Math.PI)
    group.add(reed)
  }
  scene.add(group)
  colliders.push({ x: 12, z: -6, r: 7.6 })
  return { group, water }
}

function buildFences(scene) {
  const postGeo = new THREE.BoxGeometry(0.14, 1.1, 0.14)
  const railGeo = new THREE.BoxGeometry(1, 0.09, 0.06)
  const mat = new THREE.MeshStandardMaterial({ color: 0xe4dcc4, roughness: 0.9 })
  const lines = [
    [32, -24, 58, -24], [32, -24, 32, -1], [58, -24, 58, -1],
    [31, 33, 53, 33], [53, 33, 53, 26],
    [20, -32, 20, -54], [20, -54, 34, -54],
    [83, -52, 83, -16], [83, 24, 83, 54]
  ]
  let postCount = 0
  const railData = []
  for (const [x1, z1, x2, z2] of lines) {
    const dx = x2 - x1, dz = z2 - z1
    const len = Math.hypot(dx, dz)
    const n = Math.max(1, Math.floor(len / 2.4))
    for (let i = 0; i <= n; i++) postCount++
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n
      railData.push({
        x: x1 + dx * (t0 + t1) / 2, z: z1 + dz * (t0 + t1) / 2,
        len: len / n, angle: Math.atan2(dz, dx)
      })
    }
  }
  const posts = new THREE.InstancedMesh(postGeo, mat, postCount)
  const rails = new THREE.InstancedMesh(railGeo, mat, railData.length * 2)
  const d = new THREE.Object3D()
  let pi = 0
  for (const [x1, z1, x2, z2] of lines) {
    const dx = x2 - x1, dz = z2 - z1
    const len = Math.hypot(dx, dz)
    const n = Math.max(1, Math.floor(len / 2.4))
    for (let i = 0; i <= n; i++) {
      const t = i / n
      d.position.set(x1 + dx * t, 0.55, z1 + dz * t)
      d.rotation.set(0, 0, 0)
      d.scale.set(1, 1, 1)
      d.updateMatrix()
      posts.setMatrixAt(pi++, d.matrix)
    }
  }
  let ri = 0
  for (const r of railData) {
    for (const y of [0.55, 0.95]) {
      d.position.set(r.x, y, r.z)
      d.rotation.set(0, -r.angle, 0)
      d.scale.set(r.len, 1, 1)
      d.updateMatrix()
      rails.setMatrixAt(ri++, d.matrix)
    }
  }
  posts.instanceMatrix.needsUpdate = true
  rails.instanceMatrix.needsUpdate = true
  posts.castShadow = true
  rails.castShadow = true
  posts.receiveShadow = true
  rails.receiveShadow = true
  scene.add(posts, rails)
}

function buildTrees(scene) {
  const r = rng(77)
  const positions = []
  const isClear = (x, z) => {
    if (Math.abs(x) < 16 && Math.abs(z) < 16) return false
    if (x > 24 && x < 86 && z > -30 && z < 35) return false
    const fields = [
      [-56, -20, -35, -13], [-56, -20, 5, 27], [-11, 19, 32, 52], [25, 55, -52, -32]
    ]
    for (const [x1, x2, z1, z2] of fields) {
      if (x > x1 - 4 && x < x2 + 4 && z > z1 - 4 && z < z2 + 4) return false
    }
    if (Math.hypot(x - 12, z + 6) < 11) return false
    if (Math.hypot(x - 94, z) < 8) return false
    return true
  }
  for (let i = 0; i < 95; i++) {
    let x, z, tries = 0
    do {
      const a = r() * TAU
      const rad = 26 + Math.sqrt(r()) * 100
      x = Math.cos(a) * rad
      z = Math.sin(a) * rad
      tries++
    } while (!isClear(x, z) && tries < 40)
    if (tries < 40) positions.push([x, z, rand(r, 0.8, 1.65)])
  }
  // Farmhouse cluster
  for (const [x, z, s] of [[31, -19, 1.2], [36, -23, 1.0], [57, -3, 1.15], [27, 1, 0.9], [64, 32, 1.3]]) {
    positions.push([x, z, s])
  }
  const n = positions.length
  const trunkGeo = new THREE.CylinderGeometry(0.2, 0.34, 2.5, 6)
  trunkGeo.translate(0, 1.25, 0)
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4430, roughness: 1, flatShading: true })
  const canopyGeo = new THREE.IcosahedronGeometry(1, 1)
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x4e7a42, roughness: 0.96, flatShading: true })
  const canopy2Mat = new THREE.MeshStandardMaterial({ color: 0x628c4c, roughness: 0.96, flatShading: true })
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n)
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, n)
  const canopies2 = new THREE.InstancedMesh(canopyGeo, canopy2Mat, n)
  const d = new THREE.Object3D()
  const color = new THREE.Color()
  for (let i = 0; i < n; i++) {
    const [x, z, s] = positions[i]
    d.position.set(x, 0, z)
    d.rotation.set(0, r() * TAU, 0)
    d.scale.set(s, s, s)
    d.updateMatrix()
    trunks.setMatrixAt(i, d.matrix)
    d.position.set(x, 2.35 * s, z)
    d.scale.set(1.55 * s, 1.75 * s, 1.55 * s)
    d.updateMatrix()
    canopies.setMatrixAt(i, d.matrix)
    color.setHSL(0.27 + r() * 0.05, 0.23 + r() * 0.1, 0.3 + r() * 0.1)
    canopies.setColorAt(i, color)
    d.position.set(x + 0.6 * s, 3.2 * s, z - 0.3 * s)
    d.scale.set(0.95 * s, 1.05 * s, 0.95 * s)
    d.updateMatrix()
    canopies2.setMatrixAt(i, d.matrix)
    color.setHSL(0.24 + r() * 0.07, 0.25, 0.36 + r() * 0.08)
    canopies2.setColorAt(i, color)
  }
  trunks.instanceMatrix.needsUpdate = true
  canopies.instanceMatrix.needsUpdate = true
  canopies2.instanceMatrix.needsUpdate = true
  canopies.instanceColor.needsUpdate = true
  canopies2.instanceColor.needsUpdate = true
  trunks.castShadow = true; trunks.receiveShadow = true
  canopies.castShadow = true; canopies.receiveShadow = true
  canopies2.castShadow = true
  scene.add(trunks, canopies, canopies2)
}

function grassGeometry() {
  const positions = [], normals = [], uvs = [], indices = []
  // Build each crossed card twice with opposite winding. Foliage cards use an
  // upward normal so they pick up the same soft ground light from either side;
  // a single DoubleSide quad would flip that normal downward on its back face
  // and render as a near-black silhouette.
  for (let p = 0; p < 4; p++) {
    const a = (p % 2) * Math.PI / 2
    const dx = Math.cos(a) * 0.5, dz = Math.sin(a) * 0.5
    const b = positions.length / 3
    positions.push(-dx, 0, -dz, dx, 0, dz, dx, 1, dz, -dx, 1, -dz)
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0)
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1)
    if (p < 2) indices.push(b, b + 1, b + 2, b, b + 2, b + 3)
    else indices.push(b, b + 2, b + 1, b, b + 3, b + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(indices)
  return g
}

function buildGrassAndFlowers(scene) {
  const r = rng(99)
  const tex = new THREE.CanvasTexture(makeGrassTexture())
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.MeshStandardMaterial({
    map: tex, alphaTest: 0.3, side: THREE.FrontSide, roughness: 1, metalness: 0
  })
  const uniform = { value: 0 }
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = uniform
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `
        vec3 transformed = vec3(position);
        #ifdef USE_INSTANCING
          vec4 origin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float sway = sin(uTime * 1.3 + origin.x * 0.31 + origin.z * 0.27) * 0.06 * uv.y;
          transformed.x += sway;
          transformed.z += sway * 0.4;
        #endif
      `)
  }
  mat.customProgramCacheKey = () => 'grass-sway'
  const geo = grassGeometry()
  const max = 4200
  const mesh = new THREE.InstancedMesh(geo, mat, max)
  const d = new THREE.Object3D()
  const color = new THREE.Color()
  let count = 0
  const isClear = (x, z) => {
    if (x > 24 && x < 86 && z > -30 && z < 35) return false
    if (Math.abs(x) < 10 && Math.abs(z) < 10) return false
    if (Math.hypot(x - 12, z + 6) < 9) return false
    if (Math.hypot(x - 94, z) < 7) return false
    const fields = [
      [-58, -18, -37, -11], [-58, -18, 3, 29], [-13, 21, 30, 54], [23, 57, -54, -30]
    ]
    for (const [x1, x2, z1, z2] of fields) {
      if (x > x1 && x < x2 && z > z1 && z < z2) return false
    }
    return true
  }
  for (let i = 0; i < max * 2 && count < max; i++) {
    const a = r() * TAU
    const rad = 6 + Math.sqrt(r()) * 108
    const x = Math.cos(a) * rad
    const z = Math.sin(a) * rad
    if (!isClear(x, z)) continue
    const s = rand(r, 0.45, 1.15)
    d.position.set(x, 0.02, z)
    d.rotation.set(0, r() * TAU, 0)
    d.scale.set(s * 0.9, s, s * 0.9)
    d.updateMatrix()
    mesh.setMatrixAt(count, d.matrix)
    color.setHSL(0.2 + r() * 0.07, 0.3 + r() * 0.15, 0.38 + r() * 0.15)
    mesh.setColorAt(count, color)
    count++
  }
  mesh.count = count
  mesh.instanceMatrix.needsUpdate = true
  mesh.instanceColor.needsUpdate = true
  mesh.receiveShadow = false
  mesh.castShadow = false
  scene.add(mesh)

  // Flowers
  const flowerTex = new THREE.CanvasTexture(makeFlowerTexture('#f0cf59'))
  flowerTex.colorSpace = THREE.SRGBColorSpace
  const flowerMat = new THREE.MeshStandardMaterial({ map: flowerTex, alphaTest: 0.3, side: THREE.FrontSide, roughness: 1 })
  const flowerMesh = new THREE.InstancedMesh(geo, flowerMat, 500)
  let fc = 0
  for (let i = 0; i < 500; i++) {
    const a = r() * TAU
    const rad = 18 + Math.sqrt(r()) * 35
    const x = Math.cos(a) * rad
    const z = Math.sin(a) * rad
    if (!isClear(x, z)) continue
    const s = rand(r, 0.5, 1.0)
    d.position.set(x, 0.03, z)
    d.rotation.set(0, r() * TAU, 0)
    d.scale.set(s, s, s)
    d.updateMatrix()
    flowerMesh.setMatrixAt(fc, d.matrix)
    color.setHSL(0.12 + r() * 0.02, 0.55, 0.62 + r() * 0.18)
    flowerMesh.setColorAt(fc, color)
    fc++
  }
  flowerMesh.count = fc
  flowerMesh.instanceMatrix.needsUpdate = true
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true
  scene.add(flowerMesh)

  return { grassMesh: mesh, grassUniform: uniform, flowerMesh }
}

function buildRocksAndBales(scene) {
  const r = rng(121)
  const rockGeo = new THREE.DodecahedronGeometry(1, 0)
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7c7c6b, roughness: 1, flatShading: true })
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 32)
  const d = new THREE.Object3D()
  for (let i = 0; i < 32; i++) {
    let x, z
    if (i < 12) {
      const a = r() * TAU
      x = 12 + Math.cos(a) * rand(r, 7.4, 8.5) * 1.28
      z = -6 + Math.sin(a) * rand(r, 7.4, 8.5)
    } else {
      const a = r() * TAU
      const rad = 60 + r() * 60
      x = Math.cos(a) * rad
      z = Math.sin(a) * rad
    }
    d.position.set(x, 0.1, z)
    d.rotation.set(r() * TAU, r() * TAU, r() * TAU)
    d.scale.set(rand(r, .3, 1.2), rand(r, .25, .8), rand(r, .3, 1.2))
    d.updateMatrix()
    rocks.setMatrixAt(i, d.matrix)
  }
  rocks.instanceMatrix.needsUpdate = true
  rocks.castShadow = true
  rocks.receiveShadow = true
  scene.add(rocks)

  // Hay bales near the barn
  const straw = canvasTexture(makeStrawTexture(), { repeatX: 2, repeatY: 1 })
  const strawMat = new THREE.MeshStandardMaterial({ map: straw, roughness: 1 })
  const bales = new THREE.Group()
  const balePositions = [[44, 27, 0], [46.2, 27, 0], [48.4, 27, 0], [44, 29, 0], [46.2, 29, 0]]
  for (const [x, z, y] of balePositions) {
    const bale = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 1.7, 14), strawMat)
    bale.rotation.z = Math.PI / 2
    bale.position.set(x, 1.2, z)
    bale.castShadow = true
    bale.receiveShadow = true
    bales.add(bale)
  }
  // Rectangular straw bales
  for (let i = 0; i < 6; i++) {
    const b = addBox(bales, 1.7, 0.9, 1.1, strawMat, 50.5 + (i % 3) * 1.8, 0.45 + Math.floor(i / 3) * 0.9, 25.5)
    b.rotation.y = (i % 2) * 0.08
  }
  scene.add(bales)

  // Crates and barrels
  const crateMat = new THREE.MeshStandardMaterial({ map: canvasTexture(makeWoodTexture(91, [137, 108, 68]), { repeatX: 1, repeatY: 1 }), roughness: 1 })
  for (let i = 0; i < 5; i++) {
    addBox(scene, 1.1, 1.0, 1.1, crateMat, 34 + i * 1.3, 0.5, 21.5)
  }
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x6b4230, roughness: 0.85 })
  for (let i = 0; i < 3; i++) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.0, 10), barrelMat)
    barrel.position.set(38 + i * 1.0, 0.5, 25.0)
    barrel.castShadow = true
    scene.add(barrel)
  }
}

function buildPoles(scene) {
  const r = rng(144)
  const wood = new THREE.MeshStandardMaterial({ color: 0x5f4c38, roughness: 1 })
  const wireMat = new THREE.LineBasicMaterial({ color: 0x33372f, transparent: true, opacity: 0.55 })
  const polePositions = []
  for (let z = -70; z <= 70; z += 22) polePositions.push([86, z])
  const wirePoints = []
  for (let i = 0; i < polePositions.length; i++) {
    const [x, z] = polePositions[i]
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 8.5, 6), wood)
    pole.position.set(x, 4.25, z)
    pole.castShadow = true
    scene.add(pole)
    addBox(scene, 2.4, 0.13, 0.13, wood, x, 7.9, z)
    addBox(scene, 0.1, 0.1, 0.8, wood, x - 1.0, 8.2, z)
    addBox(scene, 0.1, 0.1, 0.8, wood, x + 1.0, 8.2, z)
    wirePoints.push(new THREE.Vector3(x - 1.0, 8.0, z))
    if (i > 0) {
      const prev = wirePoints[wirePoints.length - 2]
      const mid = new THREE.Vector3((prev.x + x - 1.0) / 2, 7.4, (prev.z + z) / 2)
      const curve = new THREE.QuadraticBezierCurve3(prev, mid, new THREE.Vector3(x - 1.0, 8.0, z))
      const pts = curve.getPoints(12)
      const g = new THREE.BufferGeometry().setFromPoints(pts)
      scene.add(new THREE.Line(g, wireMat))
    }
  }
}

function buildClouds(scene) {
  const r = rng(155)
  const geo = new THREE.SphereGeometry(1, 7, 5)
  const mat = new THREE.MeshStandardMaterial({
    color: 0xf7f4e7, roughness: 1, flatShading: true, transparent: true, opacity: 0.78, depthWrite: false
  })
  const count = 54
  const clouds = new THREE.InstancedMesh(geo, mat, count)
  const d = new THREE.Object3D()
  for (let i = 0; i < 54; i++) {
    const cloud = Math.floor(i / 6)
    const cx = -100 + (cloud % 3) * 95 + rand(r, -20, 20)
    const cz = -90 + Math.floor(cloud / 3) * 75 + rand(r, -20, 20)
    const base = 48 + r() * 20
    const sx = rand(r, 7, 17), sy = rand(r, 3, 6), sz = rand(r, 5, 11)
    d.position.set(cx + rand(r, -9, 9), base + rand(r, -2, 3), cz + rand(r, -7, 7))
    d.scale.set(sx, sy, sz)
    d.rotation.set(0, r() * TAU, 0)
    d.updateMatrix()
    clouds.setMatrixAt(i, d.matrix)
  }
  clouds.instanceMatrix.needsUpdate = true
  clouds.frustumCulled = false
  scene.add(clouds)
  return clouds
}

function buildRain(scene) {
  const r = rng(166)
  const count = 1700
  const pos = new Float32Array(count * 3)
  const vel = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    pos[i * 3] = rand(r, -30, 30)
    pos[i * 3 + 1] = rand(r, 0, 30)
    pos[i * 3 + 2] = rand(r, -30, 30)
    vel[i] = rand(r, 18, 30)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  const mat = new THREE.PointsMaterial({
    color: 0xb9d5df, size: 0.08, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true
  })
  const points = new THREE.Points(geo, mat)
  points.visible = false
  points.frustumCulled = false
  scene.add(points)
  return { points, mat, pos, vel, count }
}

function buildBirds(scene) {
  const birds = []
  const mat = new THREE.LineBasicMaterial({ color: 0x2f352e, transparent: true, opacity: 0.75 })
  for (let i = 0; i < 7; i++) {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.35, 0, 0), new THREE.Vector3(0, 0.12, 0), new THREE.Vector3(0.35, 0, 0)
    ])
    const bird = new THREE.Line(geo, mat)
    bird.userData = {
      radius: 45 + i * 8,
      height: 22 + i * 3,
      speed: 0.08 + i * 0.008,
      phase: i * 0.7
    }
    scene.add(bird)
    birds.push(bird)
  }
  return birds
}

export function createWorld(scene) {
  const colliders = []
  const sky = makeSky(scene)
  const hemi = new THREE.HemisphereLight(0xc2d9dc, 0x5f6842, 0.75)
  scene.add(hemi)
  const ambient = new THREE.AmbientLight(0x8fa487, 0.18)
  scene.add(ambient)
  const sun = new THREE.DirectionalLight(0xffe2b4, 2.35)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 190
  sun.shadow.camera.left = -58
  sun.shadow.camera.right = 58
  sun.shadow.camera.top = 58
  sun.shadow.camera.bottom = -58
  sun.shadow.bias = -0.0008
  sun.shadow.normalBias = 0.025
  scene.add(sun)
  scene.add(sun.target)

  const ground = makeGround(scene)
  buildPaths(scene)
  const fields = createFields()
  for (const field of fields) scene.add(field.group)

  buildBarn(scene, colliders)
  buildSilo(scene, 70, 21, 2.8, 13.5, colliders)
  buildFarmhouse(scene, colliders)
  buildGrainElevator(scene, colliders)
  buildFuelAndSupply(scene, colliders)
  const windmill = buildWindmill(scene)
  const pond = buildPond(scene, colliders)
  buildFences(scene)
  buildTrees(scene)
  const grass = buildGrassAndFlowers(scene)
  buildRocksAndBales(scene)
  buildPoles(scene)
  const clouds = buildClouds(scene)
  const rain = buildRain(scene)
  const birds = buildBirds(scene)

  const world = {
    colliders,
    fields,
    sky,
    sun,
    hemi,
    ambient,
    ground,
    windmill,
    pond,
    clouds,
    rain,
    birds,
    grassUniform: grass.grassUniform,
    elapsed: 0,
    sunDir: new THREE.Vector3(),
    sellPoint: { x: 79, z: 10, r: 9.0, label: 'Grain Co. elevator' },
    fuelPoint: { x: 33.5, z: 26.5, r: 6.5, label: 'Fuel pump' },
    supplyPoint: { x: 46.5, z: 25.5, r: 6.5, label: 'Seed & supply' },
    housePoint: { x: 45, z: -4.5, r: 6.0, label: 'Farmhouse' },
    fieldDPoint: { x: 40, z: -30, r: 4.5, label: 'East Meadow sign' }
  }

  // A few useful details around the start.
  const mailbox = new THREE.Group()
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.6, 6), new THREE.MeshStandardMaterial({ color: 0xe2d8bd, roughness: 1 }))
  post.position.y = 0.8
  mailbox.add(post)
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.5), new THREE.MeshStandardMaterial({ color: 0x4d5b4e, roughness: 0.7, metalness: 0.2 }))
  box.position.set(0.2, 1.55, 0)
  box.castShadow = true
  mailbox.add(box)
  mailbox.position.set(24, 0, 2)
  mailbox.rotation.y = -0.3
  scene.add(mailbox)

  return world
}

export function updateWorld(world, dt, elapsed, { hour, rainLevel, cloudLevel, tractorPos, camera }) {
  world.elapsed = elapsed
  world.grassUniform.value = elapsed

  // Sun and sky
  const theta = ((hour - 6) / 12) * Math.PI
  const sunDir = new THREE.Vector3(Math.cos(theta), Math.sin(theta), -0.28).normalize()
  world.sunDir.copy(sunDir)
  const elev = sunDir.y
  const day = smoothstep(-0.08, 0.22, elev)
  const dusk = Math.exp(-Math.pow((elev - 0.02) / 0.16, 2))
  const night = 1 - day
  const rainDim = 1 - rainLevel * 0.38

  const topDay = new THREE.Color(0x5d90b9)
  const topNight = new THREE.Color(0x101b32)
  const horizonDay = new THREE.Color(0xd5d8bf)
  const horizonDusk = new THREE.Color(0xe9a76e)
  const horizonNight = new THREE.Color(0x263447)
  const top = topDay.clone().lerp(topNight, night)
  const horizon = horizonDay.clone().lerp(horizonDusk, dusk * 0.7).lerp(horizonNight, night * 0.85)
  if (rainLevel > 0) {
    top.lerp(new THREE.Color(0x6d7d82), rainLevel * 0.55)
    horizon.lerp(new THREE.Color(0x8b9796), rainLevel * 0.55)
  }
  world.sky.uniforms.topColor.value.copy(top)
  world.sky.uniforms.horizonColor.value.copy(horizon)
  world.sky.uniforms.groundColor.value.copy(horizon.clone().multiplyScalar(0.6))
  world.sky.uniforms.sunDir.value.copy(sunDir)
  world.sky.uniforms.sunGlow.value = day * (1 - rainLevel * 0.8) * (0.45 + dusk * 0.8)
  const sunWarm = new THREE.Color(0xffd08a).lerp(new THREE.Color(0xfff1d0), smoothstep(0.1, 0.6, elev))
  world.sky.uniforms.sunColor.value.copy(sunWarm)

  const sunSpritePos = sunDir.clone().multiplyScalar(300)
  world.sky.sunSprite.position.copy(sunSpritePos)
  world.sky.sunSprite.visible = elev > -0.02
  world.sky.sunSprite.material.opacity = smoothstep(-0.02, 0.08, elev) * (1 - rainLevel * 0.75)
  world.sky.sunSprite.scale.setScalar(52 + dusk * 26)
  world.sky.stars.visible = night > 0.05
  world.sky.starMat.opacity = night * (1 - rainLevel * 0.6) * 0.9

  world.sun.position.set(
    tractorPos.x + sunDir.x * 95,
    Math.max(4, sunDir.y * 95),
    tractorPos.z + sunDir.z * 95
  )
  world.sun.target.position.set(tractorPos.x, 0, tractorPos.z)
  world.sun.color.copy(sunWarm)
  world.sun.intensity = day * 2.5 * rainDim
  world.hemi.intensity = 0.18 + day * 0.62 * rainDim
  world.hemi.color.copy(new THREE.Color(0xc6d9dc).lerp(new THREE.Color(0x61728b), night))
  world.hemi.groundColor.set(0x5f6842)
  world.ambient.intensity = 0.08 + day * 0.12

  sceneFog(world, horizon, rainLevel)

  // Clouds drift slowly
  world.clouds.position.x = Math.sin(elapsed * 0.006) * 18
  world.clouds.position.z = Math.cos(elapsed * 0.004) * 8
  world.clouds.material.opacity = 0.35 + cloudLevel * 0.42
  world.clouds.material.color.copy(new THREE.Color(0xf7f4e7).lerp(new THREE.Color(0x7f8e94), rainLevel * 0.55).lerp(new THREE.Color(0x334052), night * 0.65))

  // Windmill
  world.windmill.blades.rotation.z += dt * (0.45 + cloudLevel * 0.25)

  // Birds
  for (const bird of world.birds) {
    const u = bird.userData
    const a = elapsed * u.speed + u.phase
    bird.position.set(Math.cos(a) * u.radius, u.height + Math.sin(elapsed * 0.6 + u.phase) * 1.5, Math.sin(a) * u.radius)
    bird.rotation.y = -a
    bird.rotation.z = Math.sin(elapsed * 4 + u.phase) * 0.16
  }

  // Rain follows the tractor
  const rain = world.rain
  rain.points.position.set(tractorPos.x, 0, tractorPos.z)
  if (rainLevel > 0.01) {
    rain.points.visible = true
    rain.mat.opacity = rainLevel * 0.55
    const positions = rain.points.geometry.attributes.position.array
    for (let i = 0; i < rain.count; i++) {
      const idx = i * 3
      positions[idx + 1] -= rain.vel[i] * dt
      positions[idx] += dt * 1.4
      if (positions[idx + 1] < 0) {
        positions[idx + 1] = 24 + Math.random() * 10
        positions[idx] = (Math.random() - 0.5) * 56
        positions[idx + 2] = (Math.random() - 0.5) * 56
      }
    }
    rain.points.geometry.attributes.position.needsUpdate = true
  } else {
    rain.points.visible = false
  }

  // Water shimmer
  world.pond.water.material.color.setHSL(0.53, 0.32, 0.27 + Math.sin(elapsed * 0.5) * 0.012 + day * 0.06)
  world.pond.water.material.roughness = 0.15 + Math.sin(elapsed * 0.3) * 0.03
}

function sceneFog(world, horizon, rainLevel) {
  // Fog is stored on the world for the renderer scene.
  if (world.scene) {
    world.scene.fog.color.copy(horizon).multiplyScalar(0.92)
    world.scene.fog.density = 0.0042 + rainLevel * 0.004
  }
}

export function setWorldScene(world, scene) {
  world.scene = scene
}
