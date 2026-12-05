import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { makeMat, TAU } from './utils.js'

const C = {
  green: 0x2f6f39,
  greenDark: 0x1f4c28,
  greenLight: 0x3f8a48,
  cream: 0xeadfbd,
  gold: 0xd7ad4c,
  tire: 0x1a1b18,
  steel: 0x77786e,
  darkSteel: 0x34362f,
  glass: 0xaed5d8,
  red: 0xc84c37,
  yellow: 0xe0a932
}

function box(w, h, d, mat, x = 0, y = 0, z = 0, r = 0.06) {
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2))
  const m = new THREE.Mesh(g, mat)
  m.position.set(x, y, z)
  return m
}

function makeWheel(radius, width, { lugs = 14, rimColor = C.gold } = {}) {
  const wheel = new THREE.Group()
  const tireMat = new THREE.MeshStandardMaterial({ color: C.tire, roughness: 0.96, metalness: 0.0 })
  const rimMat = new THREE.MeshStandardMaterial({ color: rimColor, roughness: 0.48, metalness: 0.35 })
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x4d4d43, roughness: 0.5, metalness: 0.4 })

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 20, 1), tireMat)
  tire.rotation.z = Math.PI / 2
  tire.castShadow = true
  tire.receiveShadow = true
  wheel.add(tire)

  const shoulder = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.83, radius * 0.13, 8, 20), tireMat)
  shoulder.rotation.y = Math.PI / 2
  shoulder.scale.z = width / (radius * 1.7)
  wheel.add(shoulder)

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, width * 1.04, 16), rimMat)
  rim.rotation.z = Math.PI / 2
  rim.castShadow = true
  wheel.add(rim)

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width * 1.12, 12), hubMat)
  hub.rotation.z = Math.PI / 2
  wheel.add(hub)

  // Tread lugs
  const lugMat = new THREE.MeshStandardMaterial({ color: 0x242521, roughness: 1 })
  for (let i = 0; i < lugs; i++) {
    const a = (i / lugs) * TAU
    const lug = new THREE.Mesh(new THREE.BoxGeometry(width * 0.94, 0.1, radius * 0.2), lugMat)
    lug.position.set(0, Math.sin(a) * radius, Math.cos(a) * radius)
    lug.rotation.x = -a
    wheel.add(lug)
  }

  // Rim bolts
  const boltMat = new THREE.MeshStandardMaterial({ color: 0x2c2b25, roughness: 0.8 })
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, width * 1.15, 6), boltMat)
    bolt.rotation.z = Math.PI / 2
    bolt.position.set(0, Math.sin(a) * radius * 0.31, Math.cos(a) * radius * 0.31)
    wheel.add(bolt)
  }
  return wheel
}

function addHeadlight(parent, x, y, z) {
  const housing = box(0.22, 0.16, 0.08, new THREE.MeshStandardMaterial({ color: 0x24251f, roughness: 0.4, metalness: 0.4 }), x, y, z)
  parent.add(housing)
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xfff1c0,
    emissive: 0xffdda0,
    emissiveIntensity: 2.2,
    roughness: 0.2
  })
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 12), lensMat)
  lens.rotation.x = Math.PI / 2
  lens.position.set(x, y, z + 0.05)
  parent.add(lens)
  return lens
}

export function buildTractor() {
  const group = new THREE.Group()
  group.name = 'tractor'
  const body = new THREE.Group()
  group.add(body)

  const greenMat = new THREE.MeshStandardMaterial({ color: C.green, roughness: 0.46, metalness: 0.08 })
  const greenDarkMat = new THREE.MeshStandardMaterial({ color: C.greenDark, roughness: 0.56, metalness: 0.06 })
  const creamMat = new THREE.MeshStandardMaterial({ color: C.cream, roughness: 0.65 })
  const goldMat = new THREE.MeshStandardMaterial({ color: C.gold, roughness: 0.45, metalness: 0.3 })
  const darkMat = new THREE.MeshStandardMaterial({ color: C.darkSteel, roughness: 0.7, metalness: 0.3 })
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x141511, roughness: 0.85 })
  const glassMat = new THREE.MeshStandardMaterial({
    color: C.glass, roughness: 0.08, metalness: 0.22, transparent: true, opacity: 0.38,
    side: THREE.DoubleSide, depthWrite: false
  })
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x26271f, roughness: 0.95 })

  // Chassis and transmission
  body.add(box(1.32, 0.34, 3.2, darkMat, 0, 0.73, 0.05, 0.08))
  body.add(box(1.1, 0.3, 1.1, darkMat, 0, 0.78, -1.0, 0.06))

  // Engine hood
  const hood = box(1.32, 0.72, 1.55, greenMat, 0, 1.17, 0.9, 0.12)
  body.add(hood)
  body.add(box(1.38, 0.1, 1.58, greenDarkMat, 0, 1.54, 0.9, 0.04))
  body.add(box(1.37, 0.12, 0.14, creamMat, 0, 1.19, 1.68, 0.02))
  // Grille
  const grille = box(1.16, 0.46, 0.08, new THREE.MeshStandardMaterial({ color: 0x26271f, roughness: 0.55, metalness: 0.4 }), 0, 1.16, 1.7, 0.03)
  body.add(grille)
  for (let i = -2; i <= 2; i++) {
    body.add(box(0.06, 0.34, 0.02, blackMat, i * 0.18, 1.16, 1.745, 0.01))
  }
  // Front bumper and weights
  body.add(box(1.4, 0.22, 0.18, darkMat, 0, 0.78, 1.72, 0.04))
  for (let i = -3; i <= 3; i++) {
    body.add(box(0.16, 0.28, 0.16, blackMat, i * 0.19, 0.7, 1.86, 0.02))
  }

  // Cab floor + fenders
  body.add(box(1.62, 0.18, 1.72, greenDarkMat, 0, 1.23, -0.65, 0.07))
  body.add(box(0.58, 0.42, 1.55, greenMat, -0.87, 1.36, -0.82, 0.11))
  body.add(box(0.58, 0.42, 1.55, greenMat, 0.87, 1.36, -0.82, 0.11))

  // Cab frame
  const cab = new THREE.Group()
  cab.position.set(0, 1.34, -0.62)
  body.add(cab)
  const pillarMat = greenDarkMat
  const pillarPositions = [
    [-0.68, 0.66, 0.66], [0.68, 0.66, 0.66], [-0.68, 0.66, -0.66], [0.68, 0.66, -0.66]
  ]
  for (const [x, y, z] of pillarPositions) {
    cab.add(box(0.085, 1.12, 0.085, pillarMat, x, y, z, 0.02))
  }
  // Roof
  const roof = box(1.58, 0.16, 1.55, greenDarkMat, 0, 1.28, 0, 0.1)
  cab.add(roof)
  cab.add(box(1.4, 0.05, 1.36, new THREE.MeshStandardMaterial({ color: 0x2a2b25, roughness: 0.9 }), 0, 1.37, 0, 0.04))
  // Glass: windshield, rear, sides
  const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 1.0), glassMat)
  frontGlass.position.set(0, 0.68, 0.675)
  cab.add(frontGlass)
  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 1.0), glassMat)
  rearGlass.position.set(0, 0.68, -0.675)
  rearGlass.rotation.y = Math.PI
  cab.add(rearGlass)
  const sideGlassL = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.0), glassMat)
  sideGlassL.position.set(-0.69, 0.68, 0)
  sideGlassL.rotation.y = -Math.PI / 2
  cab.add(sideGlassL)
  const sideGlassR = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.0), glassMat)
  sideGlassR.position.set(0.69, 0.68, 0)
  sideGlassR.rotation.y = Math.PI / 2
  cab.add(sideGlassR)
  // Cab trim
  cab.add(box(1.36, 0.06, 0.06, creamMat, 0, 1.2, 0.72, 0.02))
  // Door handles
  cab.add(box(0.16, 0.04, 0.05, goldMat, -0.71, 0.48, 0.15, 0.01))
  cab.add(box(0.16, 0.04, 0.05, goldMat, 0.71, 0.48, 0.15, 0.01))

  // Interior
  const interior = new THREE.Group()
  interior.position.set(0, 0.3, 0)
  cab.add(interior)
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x332b22, roughness: 0.9 })
  interior.add(box(0.46, 0.14, 0.46, seatMat, 0, 0.06, -0.2, 0.06))
  interior.add(box(0.46, 0.62, 0.12, seatMat, 0, 0.38, -0.43, 0.05))
  const wheelColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.42, 8), darkMat)
  wheelColumn.position.set(0, 0.24, 0.36)
  wheelColumn.rotation.x = -0.55
  interior.add(wheelColumn)
  const steering = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 6, 16), blackMat)
  steering.position.set(0, 0.4, 0.28)
  steering.rotation.x = 1.05
  interior.add(steering)

  // Exhaust stack
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.92, 8), darkMat)
  exhaust.position.set(0.55, 1.95, 1.35)
  body.add(exhaust)
  const exhaustCap = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 8), blackMat)
  exhaustCap.position.set(0.55, 2.42, 1.35)
  body.add(exhaustCap)

  // Air pre-cleaner
  const airCleaner = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.38, 8), darkMat)
  airCleaner.position.set(-0.56, 1.82, 1.42)
  body.add(airCleaner)
  const airTop = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.1, 10), blackMat)
  airTop.position.set(-0.56, 2.04, 1.42)
  body.add(airTop)

  // Beacon
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0xff9a2e, emissive: 0xff7a00, emissiveIntensity: 1.2, roughness: 0.35 })
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.14, 8), beaconMat)
  beacon.position.set(-0.48, 1.43, -1.25)
  cab.add(beacon)

  // Headlights and tail lights
  const leftLamp = addHeadlight(body, -0.5, 1.38, 1.67)
  const rightLamp = addHeadlight(body, 0.5, 1.38, 1.67)
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff5535, emissive: 0xaa1a0a, emissiveIntensity: 1.4 })
  for (const x of [-0.58, 0.58]) {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.04), tailMat)
    tail.position.set(x, 1.0, -1.7)
    body.add(tail)
  }

  // Mirrors
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 5), blackMat)
    arm.position.set(side * 0.86, 1.84, 0.5)
    arm.rotation.z = side * 0.9
    body.add(arm)
    const mirror = box(0.2, 0.14, 0.04, blackMat, side * 1.01, 1.9, 0.5, 0.02)
    body.add(mirror)
  }

  // Steps
  for (const side of [-1, 1]) {
    body.add(box(0.34, 0.06, 0.48, darkMat, side * 0.98, 0.9, -0.45, 0.02))
    body.add(box(0.34, 0.06, 0.48, darkMat, side * 0.98, 1.08, -0.2, 0.02))
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.65, 5), blackMat)
    rail.position.set(side * 1.12, 1.24, -0.3)
    rail.rotation.x = -0.25
    body.add(rail)
  }

  // Hitch and PTO
  body.add(box(0.62, 0.18, 0.26, darkMat, 0, 0.58, -1.72, 0.03))
  const hitchPin = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.34, 8), blackMat)
  hitchPin.position.set(0, 0.46, -1.82)
  body.add(hitchPin)
  const pto = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.2, 8), goldMat)
  pto.rotation.x = Math.PI / 2
  pto.position.set(0.25, 0.58, -1.8)
  body.add(pto)

  // Side stripe
  body.add(box(0.02, 0.09, 1.1, creamMat, -0.675, 1.22, 0.86, 0.01))
  body.add(box(0.02, 0.09, 1.1, creamMat, 0.675, 1.22, 0.86, 0.01))

  // Wheels
  const rearWheels = []
  const frontWheels = []
  const frontPivots = []
  for (const side of [-1, 1]) {
    const rear = makeWheel(0.92, 0.62, { lugs: 16 })
    rear.position.set(side * 0.97, 0.92, -0.88)
    group.add(rear)
    rearWheels.push(rear)

    const pivot = new THREE.Group()
    pivot.position.set(side * 0.86, 0.63, 1.17)
    group.add(pivot)
    const front = makeWheel(0.63, 0.42, { lugs: 12, rimColor: 0xc9a848 })
    pivot.add(front)
    frontPivots.push(pivot)
    frontWheels.push(front)
  }

  // Headlight spotlights
  const spotL = new THREE.SpotLight(0xffe2a8, 0, 42, 0.5, 0.55, 1.2)
  spotL.position.set(-0.5, 1.38, 1.76)
  spotL.target.position.set(-0.5, 0.1, 16)
  body.add(spotL, spotL.target)
  const spotR = new THREE.SpotLight(0xffe2a8, 0, 42, 0.5, 0.55, 1.2)
  spotR.position.set(0.5, 1.38, 1.76)
  spotR.target.position.set(0.5, 0.1, 16)
  body.add(spotR, spotR.target)

  // Soft contact shadow
  const contact = new THREE.Mesh(
    new THREE.CircleGeometry(1.9, 24),
    new THREE.MeshBasicMaterial({ color: 0x081008, transparent: true, opacity: 0.22, depthWrite: false })
  )
  contact.rotation.x = -Math.PI / 2
  contact.scale.set(1.1, 1.5, 1)
  contact.position.y = 0.03
  group.add(contact)

  group.traverse(o => {
    if (o.isMesh && o !== contact) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })
  frontGlass.castShadow = false
  sideGlassL.castShadow = false
  sideGlassR.castShadow = false
  rearGlass.castShadow = false

  return {
    group,
    body,
    cab,
    wheels: [...rearWheels, ...frontWheels],
    rearWheels,
    frontWheels,
    frontPivots,
    headlights: [spotL, spotR],
    headlightLenses: [leftLamp, rightLamp],
    beacon,
    beaconMat,
    exhaust,
    contact,
    _wheelSpin: 0
  }
}

function buildPlow() {
  const g = new THREE.Group()
  const steel = new THREE.MeshStandardMaterial({ color: 0x6c6f66, roughness: 0.52, metalness: 0.55 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a3d36, roughness: 0.62, metalness: 0.4 })
  const orange = new THREE.MeshStandardMaterial({ color: 0xc26a32, roughness: 0.58, metalness: 0.22 })
  g.add(box(5.0, 0.16, 0.18, dark, 0, 0.58, -0.8, 0.04))
  g.add(box(0.18, 0.16, 1.0, dark, 0, 0.58, -0.2, 0.04))
  for (const side of [-1, 1]) {
    g.add(box(0.14, 0.14, 1.0, dark, side * 1.4, 0.58, -0.25, 0.03))
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 10), new THREE.MeshStandardMaterial({ color: 0x1e1f1a, roughness: 0.95 }))
    wheel.rotation.z = Math.PI / 2
    wheel.position.set(side * 2.35, 0.32, -0.9)
    g.add(wheel)
  }
  // Three-point hitch
  g.add(box(0.18, 0.7, 0.18, dark, 0, 0.9, 0.1, 0.03))
  g.add(box(1.0, 0.12, 0.16, dark, 0, 0.72, 0.12, 0.03))
  // Discs / shanks
  for (let i = 0; i < 5; i++) {
    const x = -1.9 + i * 0.95
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.82, 6), steel)
    stem.position.set(x, 0.68, -1.1)
    stem.rotation.x = 0.24
    g.add(stem)
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.055, 14), steel)
    disc.rotation.z = Math.PI / 2
    disc.rotation.x = 0.28
    disc.position.set(x + 0.12, 0.33, -1.32)
    g.add(disc)
    const board = box(0.32, 0.38, 0.08, orange, x + 0.32, 0.42, -1.42, 0.04)
    board.rotation.z = 0.45
    g.add(board)
  }
  return g
}

function buildSeeder() {
  const g = new THREE.Group()
  const green = new THREE.MeshStandardMaterial({ color: 0x3c7441, roughness: 0.58, metalness: 0.12 })
  const greenLight = new THREE.MeshStandardMaterial({ color: 0x4f8e4e, roughness: 0.55 })
  const steel = new THREE.MeshStandardMaterial({ color: 0x5a5d54, roughness: 0.55, metalness: 0.5 })
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a03e, roughness: 0.5, metalness: 0.28 })
  const black = new THREE.MeshStandardMaterial({ color: 0x1c1d19, roughness: 0.9 })
  g.add(box(4.6, 0.14, 0.16, steel, 0, 0.56, -0.9, 0.03))
  g.add(box(0.16, 0.14, 1.0, steel, 0, 0.56, -0.25, 0.03))
  // Hopper
  const hopper = box(3.9, 0.72, 1.25, green, 0, 1.08, -1.2, 0.12)
  g.add(hopper)
  g.add(box(4.0, 0.1, 1.35, greenLight, 0, 1.48, -1.2, 0.05))
  g.add(box(4.02, 0.07, 0.22, gold, 0, 1.5, -1.2, 0.02))
  // Seed tubes
  for (let i = 0; i < 14; i++) {
    const x = -2.0 + i * 0.307
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.62, 5), black)
    tube.position.set(x, 0.75, -1.85)
    tube.rotation.x = 0.16
    g.add(tube)
  }
  // Packer / closing wheels
  for (const side of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 10), black)
    w.rotation.z = Math.PI / 2
    w.position.set(side * 2.05, 0.34, -1.95)
    g.add(w)
  }
  g.add(box(4.2, 0.11, 0.13, steel, 0, 0.45, -2.12, 0.03))
  // Small ladder / handrail
  g.add(box(0.05, 0.7, 0.05, gold, -1.45, 1.7, -0.72, 0.01))
  g.add(box(0.05, 0.7, 0.05, gold, 1.45, 1.7, -0.72, 0.01))
  return g
}

function buildSpreader() {
  const g = new THREE.Group()
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd9a72d, roughness: 0.52, metalness: 0.15 })
  const yellowDark = new THREE.MeshStandardMaterial({ color: 0xae7d1e, roughness: 0.6 })
  const steel = new THREE.MeshStandardMaterial({ color: 0x56584f, roughness: 0.6, metalness: 0.5 })
  const black = new THREE.MeshStandardMaterial({ color: 0x1c1d19, roughness: 0.9 })
  g.add(box(4.0, 0.14, 0.16, steel, 0, 0.56, -0.9, 0.03))
  g.add(box(0.16, 0.14, 1.0, steel, 0, 0.56, -0.25, 0.03))
  // Hopper
  const hopper = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 0.62, 0.95, 10), yellow)
  hopper.scale.z = 0.76
  hopper.position.set(0, 1.02, -1.3)
  g.add(hopper)
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(1.21, 1.21, 0.09, 10), yellowDark)
  lid.scale.z = 0.76
  lid.position.set(0, 1.5, -1.3)
  g.add(lid)
  g.add(box(4.2, 0.1, 0.14, yellowDark, 0, 0.74, -1.35, 0.03))
  // Running gear
  for (const side of [-1, 1]) {
    g.add(box(0.13, 0.5, 0.13, steel, side * 1.62, 0.76, -1.9, 0.02))
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.3, 14), black)
    wheel.rotation.z = Math.PI / 2
    wheel.position.set(side * 1.62, 0.46, -1.9)
    g.add(wheel)
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.34, 10), steel)
    hub.rotation.z = Math.PI / 2
    hub.position.set(side * 1.62, 0.46, -1.9)
    g.add(hub)
  }
  // Toolbar and hitch
  g.add(box(0.16, 0.16, 1.5, steel, 0, 0.6, -0.65, 0.03))
  // Spinner
  const spinner = new THREE.Group()
  spinner.position.set(0, 0.62, -2.05)
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.06, 14), steel)
  spinner.add(disc)
  for (let i = 0; i < 3; i++) {
    const paddle = box(0.12, 0.12, 1.3, yellow, 0, 0.08, 0, 0.03)
    paddle.rotation.y = (i / 3) * Math.PI
    spinner.add(paddle)
  }
  g.add(spinner)
  // Rear light bar
  g.add(box(1.1, 0.12, 0.08, black, 0, 0.9, -2.32, 0.02))
  return { group: g, spinner }
}

function buildHarvester() {
  const g = new THREE.Group()
  const green = new THREE.MeshStandardMaterial({ color: 0x356f3c, roughness: 0.48, metalness: 0.12 })
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd9ab35, roughness: 0.5, metalness: 0.2 })
  const steel = new THREE.MeshStandardMaterial({ color: 0x5e6158, roughness: 0.5, metalness: 0.55 })
  const black = new THREE.MeshStandardMaterial({ color: 0x1b1c18, roughness: 0.9 })
  // Main header bar
  g.add(box(6.0, 0.22, 0.24, steel, 0, 0.55, -1.3, 0.04))
  g.add(box(5.4, 0.16, 0.8, green, 0, 0.4, -1.65, 0.05))
  g.add(box(6.2, 0.32, 0.5, green, 0, 0.55, -2.15, 0.06))
  // Side dividers
  for (const side of [-1, 1]) {
    const sidePanel = box(0.16, 0.62, 1.8, green, side * 3.05, 0.5, -1.8, 0.04)
    g.add(sidePanel)
    g.add(box(0.1, 0.1, 1.4, yellow, side * 3.12, 0.82, -1.8, 0.02))
  }
  // Reel
  const reel = new THREE.Group()
  reel.position.set(0, 1.04, -2.18)
  const reelBar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 6.0, 8), yellow)
  reelBar.rotation.z = Math.PI / 2
  reel.add(reelBar)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU
    const arm = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.055, 0.055), yellow)
    arm.position.set(0, Math.sin(a) * 0.45, Math.cos(a) * 0.45)
    arm.rotation.x = a
    reel.add(arm)
    const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 4), steel)
    tine.position.set(0, Math.sin(a) * 0.58, Math.cos(a) * 0.58)
    reel.add(tine)
  }
  g.add(reel)
  // Auger
  const auger = new THREE.Group()
  auger.position.set(0, 0.58, -1.45)
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 5.7, 10), steel)
  shaft.rotation.z = Math.PI / 2
  auger.add(shaft)
  for (let i = 0; i < 12; i++) {
    const flight = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.035, 4, 10, Math.PI * 1.3), steel)
    flight.rotation.y = Math.PI / 2
    flight.position.x = -2.6 + i * 0.47
    auger.add(flight)
  }
  g.add(auger)
  // Header support arms
  for (const side of [-1, 1]) {
    g.add(box(0.18, 0.18, 2.2, yellow, side * 1.5, 0.68, -0.4, 0.03))
  }
  // Warning chevrons
  for (let i = -2; i <= 2; i++) {
    const stripe = box(0.28, 0.16, 0.03, yellow, i * 0.95, 0.72, -2.39, 0.01)
    stripe.rotation.z = 0.6
    g.add(stripe)
  }
  return { group: g, reel, auger }
}

export function buildTools() {
  const plow = buildPlow()
  const seeder = buildSeeder()
  const spreader = buildSpreader()
  const harvester = buildHarvester()
  // The header is front-mounted like a combine; the tillage tools tow behind.
  harvester.group.position.z = 2.8
  harvester.group.rotation.y = Math.PI
  const root = new THREE.Group()
  root.position.set(0, 0, -1.75)
  root.add(plow, seeder, spreader.group, harvester.group)
  const tools = {
    plow: { group: plow, key: 'plow', name: 'Plow', workingWidth: 5.2 },
    seed: { group: seeder, key: 'seed', name: 'Seeder', workingWidth: 5.6 },
    fert: { group: spreader.group, key: 'fert', name: 'Spreader', workingWidth: 7.0, spinner: spreader.spinner },
    harvest: { group: harvester.group, key: 'harvest', name: 'Harvester', workingWidth: 6.2, reel: harvester.reel, auger: harvester.auger }
  }
  for (const tool of Object.values(tools)) {
    tool.group.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true
        o.receiveShadow = true
      }
    })
    tool.group.visible = false
    tool.group.userData.baseScale = 1
  }
  tools.plow.group.visible = true
  return { root, tools }
}

export function selectTool(tractor, key) {
  for (const [k, tool] of Object.entries(tractor.tools)) {
    const active = k === key
    tool.group.visible = active
    if (active) {
      tool.group.scale.setScalar(0.72)
      tool.group.position.y = 0.25
      tool.swap = 0
    }
  }
  tractor.selectedTool = key
}

export function updateTractorVisual(tractor, dt, speed, steering, { harvesting = false, working = false } = {}) {
  tractor._wheelSpin += speed * dt / 0.7
  for (const wheel of tractor.wheels) wheel.rotation.x = tractor._wheelSpin
  for (const pivot of tractor.frontPivots) pivot.rotation.y = steering * 0.55
  // Cab / body lean
  tractor.body.rotation.z = -steering * 0.018
  tractor.body.rotation.x = THREE.MathUtils.clamp(-speed * 0.003, -0.02, 0.02)
  // Beacon pulse
  const t = performance.now() * 0.001
  tractor.beaconMat.emissiveIntensity = 1.2 + Math.max(0, Math.sin(t * 6.2)) * 3.4
  // Tools
  for (const [k, tool] of Object.entries(tractor.tools)) {
    if (!tool.group.visible) continue
    if (tool.swap !== undefined) {
      tool.swap = Math.min(1, tool.swap + dt * 4)
      const s = 0.72 + (1 - Math.pow(1 - tool.swap, 3)) * 0.28
      tool.group.scale.setScalar(s)
      tool.group.position.y = 0.25 * (1 - tool.swap)
    }
    if (tool.spinner) tool.spinner.rotation.y += dt * (working ? 24 : 4)
    if (tool.reel) tool.reel.rotation.x += dt * (working ? 2.6 : 0.6)
    if (tool.auger) tool.auger.rotation.x += dt * (harvesting ? 5 : 0.5)
  }
  // Exhaust puff tilt
  tractor.exhaust.rotation.z = Math.sin(t * 2.3) * 0.008
}

export function setHeadlights(tractor, on, intensity = 22) {
  for (const light of tractor.headlights) light.intensity = on ? intensity : 0
  for (const lens of tractor.headlightLenses) {
    lens.material.emissiveIntensity = on ? 2.6 : 0.1
  }
}
