import './style.css'
import * as THREE from 'three'
import { createWorld, updateWorld, setWorldScene } from './world.js'
import { buildTractor, buildTools, selectTool, updateTractorVisual, setHeadlights } from './tractor.js'
import { CROPS, updateSway } from './fields.js'
import { FarmAudio } from './audio.js'
import { clamp, damp, formatMoney, formatLitres, formatTonnes, lerp, smoothstep } from './utils.js'

// ---------------------------------------------------------------------------
// Renderer, scene and camera
// ---------------------------------------------------------------------------
const canvas = document.getElementById('scene')
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  alpha: false,
  stencil: false
})
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.1
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap

const scene = new THREE.Scene()
scene.background = new THREE.Color(0xb8c9b2)
scene.fog = new THREE.FogExp2(0xc5ceb5, 0.0042)
const isNarrow = () => window.innerWidth < 760
const camera = new THREE.PerspectiveCamera(isNarrow() ? 62 : 54, window.innerWidth / window.innerHeight, 0.1, 720)
camera.position.set(70, 34, 72)
camera.lookAt(0, 1, 0)

const world = createWorld(scene)
setWorldScene(world, scene)

// ---------------------------------------------------------------------------
// Tractor
// ---------------------------------------------------------------------------
const tractor = buildTractor()
const toolRig = buildTools()
tractor.group.add(toolRig.root)
tractor.tools = toolRig.tools
scene.add(tractor.group)

const SPAWN = { x: -6, z: 0, heading: -2.15 }
tractor.group.position.set(SPAWN.x, 0, SPAWN.z)
tractor.group.rotation.y = SPAWN.heading
selectTool(tractor, 'harvest')

const toolRadius = { plow: 2.95, seed: 3.15, fert: 3.75, harvest: 3.45 }
const toolLabels = { plow: 'Plowing', seed: 'Seeding', fert: 'Spreading', harvest: 'Harvesting' }

// ---------------------------------------------------------------------------
// Game state
// ---------------------------------------------------------------------------
const state = {
  started: false,
  paused: false,
  helpOpen: false,
  day: 12,
  hour: 7.5,
  dayLength: 600,
  speed: 0,
  heading: SPAWN.heading,
  steering: 0,
  selectedTool: 'harvest',
  cameraMode: 0,
  working: false,
  workTick: 0,
  warningCooldown: 0,
  timeScale: 1,
  fieldBought: false,
  completedTasks: new Set(),
  planBonus: false,
  stats: {
    seededCells: 0,
    fertilizedCells: 0,
    harvestedCells: 0,
    grainHarvested: 0,
    soldLitres: 0,
    earnings: 0
  },
  resources: {
    money: 12500,
    fuel: 92,
    fuelCapacity: 120,
    seed: 500,
    seedCapacity: 520,
    fert: 420,
    fertCapacity: 460,
    grain: 0,
    grainCapacity: 6000,
    grainByCrop: {}
  },
  weather: {
    type: 'clear',
    name: 'Clear skies',
    temp: 18,
    wind: 'Light breeze',
    rain: 0,
    cloud: 0.12,
    targetRain: 0,
    targetCloud: 0.12,
    timer: 145
  }
}
state.stats.seededCells = 0

world.fields[0].notifiedRipe = true
world.fields[2].notifiedRipe = false

const tasks = [
  { id: 'harvest', label: 'Harvest the north wheat', check: () => world.fields[0].stats.harvested >= 55 },
  { id: 'sell', label: 'Sell grain at Grain Co.', check: () => state.stats.soldLitres > 0 },
  { id: 'plow', label: 'Plow the home field', check: () => world.fields[1].stats.plowed >= 55 },
  { id: 'seed', label: 'Seed the home field', check: () => world.fields[1].stats.seeded >= 55 },
  { id: 'fert', label: 'Fertilize a growing field', check: () => state.stats.fertilizedCells >= 30 }
]

// ---------------------------------------------------------------------------
// Audio & particles
// ---------------------------------------------------------------------------
const audio = new FarmAudio()

class ParticleField {
  constructor(color, count = 240, size = 0.22, opacity = 0.42) {
    this.count = count
    this.pos = new Float32Array(count * 3)
    this.vel = new Float32Array(count * 3)
    this.life = new Float32Array(count)
    this.cursor = 0
    for (let i = 0; i < count; i++) this.pos[i * 3 + 1] = -100
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    const mat = new THREE.PointsMaterial({
      color, size, transparent: true, opacity, depthWrite: false, sizeAttenuation: true
    })
    this.points = new THREE.Points(geo, mat)
    this.points.frustumCulled = false
    scene.add(this.points)
  }
  spawn(x, y, z, vx, vy, vz, life = 1.2) {
    const i = this.cursor
    this.cursor = (this.cursor + 1) % this.count
    this.pos[i * 3] = x
    this.pos[i * 3 + 1] = y
    this.pos[i * 3 + 2] = z
    this.vel[i * 3] = vx
    this.vel[i * 3 + 1] = vy
    this.vel[i * 3 + 2] = vz
    this.life[i] = life
  }
  update(dt) {
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue
      this.life[i] -= dt
      this.pos[i * 3] += this.vel[i * 3] * dt
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt
      this.vel[i * 3 + 1] -= 1.5 * dt
      if (this.life[i] <= 0) this.pos[i * 3 + 1] = -100
    }
    this.points.geometry.attributes.position.needsUpdate = true
  }
}
const dust = new ParticleField(0xc8b27e, 260, 0.25, 0.34)
const chaff = new ParticleField(0xe2c36a, 220, 0.16, 0.46)

// ---------------------------------------------------------------------------
// DOM
// ---------------------------------------------------------------------------
const $ = id => document.getElementById(id)
const dom = {
  loading: $('loading'),
  startScreen: $('start-screen'),
  startFade: $('start-fade'),
  hud: $('hud'),
  money: $('money-value'),
  moneyDelta: $('money-delta'),
  grain: $('grain-value'),
  grainBar: $('grain-bar'),
  date: $('date-line'),
  weatherName: $('weather-name'),
  weatherTemp: $('weather-temp'),
  weatherIcon: $('weather-icon'),
  speed: $('speed-value'),
  speedArc: $('speed-arc'),
  gear: $('gear-value'),
  fuelBar: $('fuel-bar'),
  fuelValue: $('fuel-value'),
  tankBar: $('tank-bar'),
  tankValue: $('tank-value'),
  workDot: $('work-dot'),
  workStatus: $('work-status'),
  seedMeter: $('seed-meter'),
  fertMeter: $('fert-meter'),
  taskList: $('task-list'),
  taskCount: $('task-count'),
  objectiveTip: $('objective-tip'),
  fieldCard: $('field-card'),
  fieldName: $('field-name'),
  fieldCrop: $('field-crop'),
  fieldStatus: $('field-status'),
  fieldProgress: $('field-progress-bar'),
  fieldSize: $('field-size'),
  fieldYield: $('field-yield'),
  fieldSwatch: $('field-swatch'),
  fieldLock: $('field-lock'),
  prompt: $('interact-prompt'),
  promptTitle: $('interact-title'),
  promptSub: $('interact-sub'),
  promptValue: $('interact-value'),
  toasts: $('toast-stack'),
  minimap: $('minimap'),
  pauseMenu: $('pause-menu'),
  helpModal: $('help-modal'),
  confirm: $('new-farm-confirm'),
  pauseDay: $('pause-day'),
  pauseMoney: $('pause-money'),
  pauseGrain: $('pause-grain'),
  toolCards: [...document.querySelectorAll('.tool-card')],
  soundBtn: $('btn-sound')
}

const toastIcons = {
  info: '<svg viewBox="0 0 24 24"><path d="M12 8v5m0 3h.01"/><circle cx="12" cy="12" r="9"/></svg>',
  good: '<svg viewBox="0 0 24 24"><path d="m6 12 4 4 8-9"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M12 8v5m0 3h.01"/><path d="M10.3 4.2 2.8 17a2 2 0 0 0 1.7 3h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z"/></svg>',
  cash: '<svg viewBox="0 0 24 24"><path d="M12 3v18M16 7.5c0-1.9-1.8-3-4-3s-4 1.1-4 3 1.8 2.6 4 3 4 1.1 4 3-1.8 3-4 3-4-1.1-4-3"/></svg>'
}

let toastSequence = 0
function toast(text, type = 'info', duration = 3600) {
  const el = document.createElement('div')
  el.className = 'toast ' + (type === 'good' || type === 'warn' ? type : '')
  el.dataset.seq = ++toastSequence
  el.innerHTML = `<span class="toast-icon">${toastIcons[type] || toastIcons.info}</span><span>${text}</span>`
  dom.toasts.appendChild(el)
  while (dom.toasts.children.length > 3) dom.toasts.removeChild(dom.toasts.firstChild)
  setTimeout(() => {
    el.classList.add('is-out')
    setTimeout(() => el.remove(), 360)
  }, duration)
}

let moneyTimer = 0
function showMoneyDelta(amount) {
  dom.moneyDelta.textContent = (amount >= 0 ? '+' : '−') + formatMoney(Math.abs(amount)).replace('$', '$')
  dom.moneyDelta.classList.toggle('is-negative', amount < 0)
  dom.moneyDelta.classList.add('is-visible')
  clearTimeout(moneyTimer)
  moneyTimer = setTimeout(() => dom.moneyDelta.classList.remove('is-visible'), 1800)
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
const keys = { up: false, down: false, left: false, right: false, brake: false }
const touch = { active: false, steer: 0, throttle: 0 }
let dragging = false
let lastPointer = { x: 0, y: 0 }
const cam = { yaw: 0, pitch: isNarrow() ? 0.32 : 0.28, dist: isNarrow() ? 15.5 : 13, target: new THREE.Vector3(), look: new THREE.Vector3() }

window.addEventListener('keydown', e => {
  if (e.code === 'Escape') {
    e.preventDefault()
    if (state.helpOpen) closeHelp()
    else if (state.started) togglePause()
    return
  }
  if (e.code === 'Enter' && !state.started) { startGame(); return }
  if (!state.started) return
  if (e.repeat) return
  const k = e.code
  if (k === 'KeyW' || k === 'ArrowUp') keys.up = true
  if (k === 'KeyS' || k === 'ArrowDown') keys.down = true
  if (k === 'KeyA' || k === 'ArrowLeft') keys.left = true
  if (k === 'KeyD' || k === 'ArrowRight') keys.right = true
  if (k === 'Space') { keys.brake = true; e.preventDefault() }
  if (k === 'Digit1') setTool('plow')
  if (k === 'Digit2') setTool('seed')
  if (k === 'Digit3') setTool('fert')
  if (k === 'Digit4') setTool('harvest')
  if (k === 'KeyE') interact()
  if (k === 'KeyR') resetTractor()
  if (k === 'KeyH') { audio.horn(); toast('A proper tractor horn.', 'info', 1800) }
  if (k === 'KeyC') {
    state.cameraMode = (state.cameraMode + 1) % 2
    toast(state.cameraMode ? 'Hood camera' : 'Chase camera', 'info', 1600)
  }
  if (k === 'KeyM') toggleSound()
  if (k === 'KeyP') togglePause()
})

window.addEventListener('keyup', e => {
  const k = e.code
  if (k === 'KeyW' || k === 'ArrowUp') keys.up = false
  if (k === 'KeyS' || k === 'ArrowDown') keys.down = false
  if (k === 'KeyA' || k === 'ArrowLeft') keys.left = false
  if (k === 'KeyD' || k === 'ArrowRight') keys.right = false
  if (k === 'Space') keys.brake = false
})
window.addEventListener('blur', () => {
  keys.up = keys.down = keys.left = keys.right = keys.brake = false
})

canvas.addEventListener('pointerdown', e => {
  if (!state.started || e.button !== 0) return
  dragging = true
  lastPointer = { x: e.clientX, y: e.clientY }
  canvas.setPointerCapture(e.pointerId)
  canvas.style.cursor = 'grabbing'
})
canvas.addEventListener('pointermove', e => {
  if (!dragging) return
  const dx = e.clientX - lastPointer.x
  const dy = e.clientY - lastPointer.y
  lastPointer = { x: e.clientX, y: e.clientY }
  cam.yaw -= dx * 0.005
  cam.pitch = clamp(cam.pitch + dy * 0.0026, 0.06, 0.7)
})
const endDrag = e => {
  if (!dragging) return
  dragging = false
  canvas.style.cursor = 'grab'
  if (e.pointerId !== undefined && canvas.hasPointerCapture?.(e.pointerId)) canvas.releasePointerCapture(e.pointerId)
}
canvas.addEventListener('pointerup', endDrag)
canvas.addEventListener('pointercancel', endDrag)
canvas.addEventListener('wheel', e => {
  if (!state.started) return
  e.preventDefault()
  cam.dist = clamp(cam.dist + e.deltaY * 0.012, 7.5, 22)
}, { passive: false })
canvas.style.cursor = 'grab'

// Touch joystick
const joystick = $('joystick')
const knob = joystick?.querySelector('.joystick-knob')
function updateJoystick(e) {
  const rect = joystick.getBoundingClientRect()
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  let dx = (e.clientX - cx) / (rect.width * 0.42)
  let dy = (e.clientY - cy) / (rect.height * 0.42)
  const len = Math.hypot(dx, dy)
  if (len > 1) { dx /= len; dy /= len }
  touch.steer = dx
  touch.throttle = -dy
  knob.style.transform = `translate(calc(-50% + ${dx * 24}px), calc(-50% + ${dy * 24}px))`
}
if (joystick) {
  joystick.addEventListener('pointerdown', e => {
    touch.active = true
    joystick.setPointerCapture(e.pointerId)
    updateJoystick(e)
  })
  joystick.addEventListener('pointermove', e => { if (touch.active) updateJoystick(e) })
  const release = () => {
    touch.active = false
    touch.steer = 0
    touch.throttle = 0
    knob.style.transform = 'translate(-50%, -50%)'
  }
  joystick.addEventListener('pointerup', release)
  joystick.addEventListener('pointercancel', release)
}

// ---------------------------------------------------------------------------
// Gameplay helpers
// ---------------------------------------------------------------------------
function setTool(key) {
  if (!state.started || state.selectedTool === key) return
  state.selectedTool = key
  selectTool(tractor, key)
  audio.select()
  dom.toolCards.forEach(card => card.classList.toggle('is-active', card.dataset.tool === key))
  const labels = { plow: 'Plow', seed: 'Seeder', fert: 'Fertilizer spreader', harvest: 'Harvest header' }
  toast(`${labels[key]} attached`, 'info', 1700)
}

function resetTractor() {
  tractor.group.position.set(SPAWN.x, 0, SPAWN.z)
  state.heading = SPAWN.heading
  tractor.group.rotation.y = state.heading
  state.speed = 0
  state.steering = 0
  cam.yaw = 0
  snapCamera()
  toast('Tractor reset to the farm lane', 'info', 1800)
}

function fieldAt(x, z, margin = 0) {
  for (const field of world.fields) {
    if (field.contains(x, z, margin)) return field
  }
  return null
}

function implementPoint() {
  const f = new THREE.Vector3(Math.sin(state.heading), 0, Math.cos(state.heading))
  // The harvester header sits ahead of the tractor; towed tools trail behind.
  const offset = state.selectedTool === 'harvest' ? 3.2 : -3.4
  return {
    x: tractor.group.position.x + f.x * offset,
    z: tractor.group.position.z + f.z * offset,
    forward: f
  }
}

function nearestField(px, pz, radius = 12) {
  let best = null, bestD = radius
  for (const field of world.fields) {
    const dx = Math.max(Math.abs(px - field.x) - field.w / 2, 0)
    const dz = Math.max(Math.abs(pz - field.z) - field.d / 2, 0)
    const d = Math.hypot(dx, dz)
    if (d < bestD) { bestD = d; best = field }
  }
  return best
}

function sellGrain() {
  const res = state.resources
  if (res.grain <= 0.5) {
    toast('The grain tank is empty.', 'warn', 2200)
    audio.warn()
    return
  }
  let value = 0
  const parts = []
  for (const [crop, litres] of Object.entries(res.grainByCrop)) {
    if (litres <= 0) continue
    value += litres * CROPS[crop].price
    parts.push(`${formatTonnes(litres)} ${CROPS[crop].name}`)
  }
  if (!parts.length) {
    value = res.grain * CROPS.wheat.price
    parts.push(`${formatTonnes(res.grain)} grain`)
  }
  const sold = res.grain
  res.money += value
  state.stats.earnings += value
  state.stats.soldLitres += sold
  res.grain = 0
  res.grainByCrop = {}
  showMoneyDelta(value)
  audio.cash()
  toast(`Sold ${parts.join(' · ')} for ${formatMoney(value)}`, 'cash', 4200)
}

function refuel() {
  const res = state.resources
  const missing = res.fuelCapacity - res.fuel
  if (missing < 0.5) { toast('The fuel tank is already full.', 'info'); return }
  const unit = 1.85
  let litres = missing
  let cost = litres * unit
  if (cost > res.money) {
    litres = res.money / unit
    cost = res.money
    toast('You can only afford a partial fill.', 'warn', 2400)
  }
  res.money -= cost
  res.fuel += litres
  showMoneyDelta(-cost)
  audio.cash()
  toast(`Refueled ${Math.round(litres)} L for ${formatMoney(cost)}`, 'good', 2600)
}

function restock() {
  const res = state.resources
  const missSeed = res.seedCapacity - res.seed
  const missFert = res.fertCapacity - res.fert
  if (missSeed < 1 && missFert < 1) { toast('Seed and fertilizer are already topped up.', 'info'); return }
  const cost = missSeed * 2.2 + missFert * 2.8
  if (cost > res.money) { toast('Not enough cash to restock. Sell some grain first.', 'warn', 2800); audio.warn(); return }
  res.money -= cost
  res.seed = res.seedCapacity
  res.fert = res.fertCapacity
  showMoneyDelta(-cost)
  audio.cash()
  toast(`Seed and fertilizer restocked for ${formatMoney(cost)}`, 'good', 2800)
}

function sleepAtFarmhouse() {
  state.day += 1
  state.hour = 6
  state.weather.timer = 90
  cam.yaw = 0
  // Crops keep growing while the valley sleeps.
  for (const field of world.fields) {
    if (field.locked) continue
    let changed = false
    for (let i = 0; i < field.n; i++) {
      if (field.soil[i] === 2 && field.growth[i] < 1) {
        field.growth[i] = Math.min(1, field.growth[i] + 0.22)
        changed = true
      }
    }
    if (changed) {
      field.updateStats()
      field.updateCropMatrices()
      field.dirtySoil = true
    }
  }
  audio.chime()
  toast(`Day ${state.day} — a fresh morning, and the crops grew overnight.`, 'good', 4200)
}

function buyField() {
  const field = world.fields[3]
  if (!field.locked) return
  const price = field.price
  if (state.resources.money < price) {
    toast(`The east meadow costs ${formatMoney(price)}. You need more savings.`, 'warn', 3200)
    audio.warn()
    return
  }
  state.resources.money -= price
  field.unlock()
  state.fieldBought = true
  showMoneyDelta(-price)
  audio.chime()
  toast('East Meadow is yours — 30 × 20 m of new opportunity.', 'good', 4200)
}

function interact() {
  if (!state.started || state.paused) return
  const it = currentInteraction()
  if (!it) return
  audio.click()
  it.action()
}

function currentInteraction() {
  if (!state.started) return null
  const res = state.resources
  const px = tractor.group.position.x
  const pz = tractor.group.position.z
  const options = []
  const near = (p, extra = 0) => Math.hypot(px - p.x, pz - p.z) <= p.r + extra

  if (near(world.sellPoint) && res.grain > 0.5) {
    let value = 0
    const names = []
    for (const [crop, litres] of Object.entries(res.grainByCrop)) {
      value += litres * CROPS[crop].price
      names.push(CROPS[crop].name)
    }
    options.push({
      distance: Math.hypot(px - world.sellPoint.x, pz - world.sellPoint.z),
      title: 'Sell grain at Grain Co.',
      sub: `${formatTonnes(res.grain)} · ${names.join(' · ') || 'mixed grain'}`,
      value: formatMoney(value),
      action: sellGrain
    })
  }
  if (near(world.fuelPoint) && res.fuel < res.fuelCapacity - 0.5) {
    const cost = (res.fuelCapacity - res.fuel) * 1.85
    options.push({
      distance: Math.hypot(px - world.fuelPoint.x, pz - world.fuelPoint.z),
      title: 'Refuel the tractor',
      sub: `${Math.round(res.fuelCapacity - res.fuel)} L · $1.85 / L`,
      value: formatMoney(cost),
      action: refuel
    })
  }
  if (near(world.supplyPoint) && (res.seed < res.seedCapacity - 1 || res.fert < res.fertCapacity - 1)) {
    const cost = (res.seedCapacity - res.seed) * 2.2 + (res.fertCapacity - res.fert) * 2.8
    options.push({
      distance: Math.hypot(px - world.supplyPoint.x, pz - world.supplyPoint.z),
      title: 'Restock seed & fertilizer',
      sub: `${Math.round(res.seed)} L seed · ${Math.round(res.fert)} kg fertilizer`,
      value: formatMoney(cost),
      action: restock
    })
  }
  if (near(world.housePoint)) {
    options.push({
      distance: Math.hypot(px - world.housePoint.x, pz - world.housePoint.z),
      title: 'Rest at the farmhouse',
      sub: 'Skip ahead to 6:00 AM',
      value: 'Free',
      action: sleepAtFarmhouse
    })
  }
  if (near(world.fieldDPoint) && world.fields[3].locked) {
    options.push({
      distance: Math.hypot(px - world.fieldDPoint.x, pz - world.fieldDPoint.z),
      title: 'Buy the East Meadow',
      sub: '30 × 20 m · ready to plow',
      value: formatMoney(world.fields[3].price),
      action: buyField
    })
  }
  if (!options.length) return null
  options.sort((a, b) => a.distance - b.distance)
  return options[0]
}

// ---------------------------------------------------------------------------
// Simulation
// ---------------------------------------------------------------------------
function updateGame(dt) {
  const res = state.resources
  state.warningCooldown = Math.max(0, state.warningCooldown - dt)
  state.workTick += dt

  // Clock
  const prevHour = state.hour
  state.hour += dt * 24 / state.dayLength
  if (state.hour >= 24) {
    state.hour -= 24
    state.day += 1
    toast(`Day ${state.day} begins. The valley is still yours.`, 'info', 3000)
  }
  // Weather
  const w = state.weather
  w.timer -= dt
  if (w.timer <= 0) {
    const roll = Math.random()
    if (roll < 0.58) setWeather('clear')
    else if (roll < 0.83) setWeather('cloudy')
    else setWeather('rain')
    w.timer = 95 + Math.random() * 95
  }
  w.rain = damp(w.rain, w.targetRain, 0.7, dt)
  w.cloud = damp(w.cloud, w.targetCloud, 0.6, dt)
  audio.setWind(0.2 + w.cloud * 0.7)

  // Tractor physics
  let throttle = (keys.up ? 1 : 0) - (keys.down ? 1 : 0)
  let steerInput = (keys.left ? 1 : 0) - (keys.right ? 1 : 0)
  if (touch.active) {
    throttle = touch.throttle
    steerInput += -touch.steer
  }
  steerInput = clamp(steerInput, -1, 1)
  state.steering = damp(state.steering, steerInput, 7, dt)
  if (keys.brake) throttle = 0

  const outOfFuel = res.fuel <= 0
  if (outOfFuel) throttle = 0
  const maxSpeed = 8.2
  if (throttle > 0.01) {
    state.speed += 4.0 * throttle * dt
  } else if (throttle < -0.01) {
    state.speed += 2.8 * throttle * dt
  } else {
    state.speed = damp(state.speed, 0, 1.6, dt)
  }
  if (keys.brake) state.speed = damp(state.speed, 0, 9, dt)
  state.speed = clamp(state.speed, -3.6, maxSpeed)
  if (state.speed > 0.02) {
    state.speed = Math.max(0, state.speed - 0.45 * dt)
  } else if (state.speed < -0.02) {
    state.speed = Math.min(0, state.speed + 0.5 * dt)
  }
  // Steering is proportional to speed and reverses when backing up
  state.heading += state.steering * state.speed * 0.056 * dt

  const forwardX = Math.sin(state.heading)
  const forwardZ = Math.cos(state.heading)
  const prevX = tractor.group.position.x
  const prevZ = tractor.group.position.z
  tractor.group.position.x += forwardX * state.speed * dt
  tractor.group.position.z += forwardZ * state.speed * dt
  tractor.group.rotation.y = state.heading

  // Collisions
  for (const c of world.colliders) {
    const dx = tractor.group.position.x - c.x
    const dz = tractor.group.position.z - c.z
    const d = Math.hypot(dx, dz)
    const min = c.r + 1.7
    if (d < min && d > 0.001) {
      tractor.group.position.x = c.x + dx / d * min
      tractor.group.position.z = c.z + dz / d * min
      state.speed *= 0.22
    }
  }
  tractor.group.position.x = clamp(tractor.group.position.x, -112, 112)
  tractor.group.position.z = clamp(tractor.group.position.z, -112, 112)
  if (Math.abs(tractor.group.position.x - prevX) < 0.0001 && Math.abs(tractor.group.position.z - prevZ) < 0.0001) {
    state.speed *= 0.5
  }

  // Fuel burn
  if (Math.abs(state.speed) > 0.03 || throttle !== 0) {
    res.fuel = Math.max(0, res.fuel - dt * (0.012 + Math.abs(state.speed) * 0.013 + (state.working ? 0.02 : 0)))
  }
  if (res.fuel <= 0 && state.warningCooldown <= 0) {
    state.warningCooldown = 8
    toast('Out of fuel — coast to the yellow pump by the barn.', 'warn', 3800)
    audio.warn()
  }

  // Work the fields
  state.working = false
  if (Math.abs(state.speed) > 0.45 && res.fuel > 0) {
    const pt = implementPoint()
    const field = fieldAt(pt.x, pt.z, 0.8)
    if (field) {
      if (field.locked) {
        if (state.warningCooldown <= 0) {
          state.warningCooldown = 5
          toast('This meadow is not yours yet. Find the for-sale sign.', 'warn', 3200)
        }
      } else {
        state.working = true
        if (state.workTick > 0.065) {
          state.workTick = 0
          const result = field.applyTool(
          state.selectedTool, pt.x, pt.z, toolRadius[state.selectedTool],
            res,
            state.stats
          )
          handleToolResult(result, field)
        }
      }
    }
  }

  // Update crops
  const weatherMultiplier = 1 + w.rain * 0.18 + (w.type === 'cloudy' ? 0.04 : 0)
  for (const field of world.fields) {
    field.update(dt, world.elapsed, weatherMultiplier)
    if (field.ripeCount > 0 && !field.notifiedRipe) {
      field.notifiedRipe = true
      if (field.id !== 1) toast(`${field.name} is ready to harvest.`, 'good', 3800)
    }
    if (field.seededCount === 0) field.notifiedRipe = false
  }

  // Particle systems
  dust.update(dt)
  chaff.update(dt)

  // Tractor visuals
  updateTractorVisual(tractor, dt, state.speed, state.steering, {
    harvesting: state.selectedTool === 'harvest' && state.working,
    working: state.working
  })
  const headlightsOn = state.hour < 6.4 || state.hour > 18.7 || w.rain > 0.55
  setHeadlights(tractor, headlightsOn, 25)

  // Camera input drift
  if (!dragging && Math.abs(state.speed) > 2.5) cam.yaw = damp(cam.yaw, 0, 0.18, dt)
  updateCamera(dt)
  updateWorld(world, dt, world.elapsed, {
    hour: state.hour,
    rainLevel: w.rain,
    cloudLevel: w.cloud,
    tractorPos: tractor.group.position,
    camera
  })
  updateSway(world.elapsed)
  audio.setEngine(state.speed, throttle > 0.1)
}

function handleToolResult(result, field) {
  const res = state.resources
  if (result.reason === 'seed' && state.warningCooldown <= 0) {
    state.warningCooldown = 6
    toast('Seed tank is empty — refill at the green supply shed.', 'warn', 3600)
    audio.warn()
    return
  }
  if (result.reason === 'fert' && state.warningCooldown <= 0) {
    state.warningCooldown = 6
    toast('Fertilizer is empty — refill at the green supply shed.', 'warn', 3600)
    audio.warn()
    return
  }
  if (result.reason === 'grain' && state.warningCooldown <= 0) {
    state.warningCooldown = 6
    toast('Grain tank is full. Haul it to Grain Co. to sell.', 'warn', 3800)
    audio.warn()
    return
  }
  if (result.count <= 0) return
  state.working = true
  const pt = implementPoint()
  const tool = state.selectedTool
  const isHarvest = tool === 'harvest'
  for (let i = 0; i < Math.min(5, Math.ceil(result.count / 2)); i++) {
    if (isHarvest) {
      chaff.spawn(pt.x + (Math.random() - 0.5) * 2.2, 0.6 + Math.random() * 0.7, pt.z + (Math.random() - 0.5) * 2.2,
        (Math.random() - 0.5) * 1.4, 1.2 + Math.random() * 1.8, (Math.random() - 0.5) * 1.4, 0.8 + Math.random() * 0.8)
    } else {
      dust.spawn(pt.x + (Math.random() - 0.5) * 2.6, 0.15 + Math.random() * 0.35, pt.z + (Math.random() - 0.5) * 2.6,
        (Math.random() - 0.5) * 0.7, 0.5 + Math.random() * 0.8, (Math.random() - 0.5) * 0.7, 1.1 + Math.random() * 0.9)
    }
  }
  // A small field progress chime on the first pass of a new operation.
  if (field.id === 1 && result.count > 12 && !field._firstHarvestSound) {
    field._firstHarvestSound = true
    audio.chime()
  }
}

function setWeather(type) {
  const w = state.weather
  w.type = type
  if (type === 'clear') {
    w.name = 'Clear skies'; w.temp = 18; w.wind = 'Light breeze'; w.targetRain = 0; w.targetCloud = 0.1
  } else if (type === 'cloudy') {
    w.name = 'Partly cloudy'; w.temp = 16; w.wind = 'Fresh breeze'; w.targetRain = 0; w.targetCloud = 0.62
  } else {
    w.name = 'Light rain'; w.temp = 13; w.wind = 'Gusty'; w.targetRain = 0.9; w.targetCloud = 0.95
  }
}

// ---------------------------------------------------------------------------
// Camera
// ---------------------------------------------------------------------------
function updateCamera(dt) {
  const pos = tractor.group.position
  const f = new THREE.Vector3(Math.sin(state.heading), 0, Math.cos(state.heading))
  const speedShake = Math.min(0.035, Math.abs(state.speed) * 0.004) + (state.working ? 0.012 : 0)
  const shakeX = Math.sin(world.elapsed * 27) * speedShake
  const shakeY = Math.sin(world.elapsed * 31 + 1.3) * speedShake * 0.7

  if (state.cameraMode === 1) {
    const desired = new THREE.Vector3(pos.x + f.x * 0.25, 2.55, pos.z + f.z * 0.25)
    camera.position.lerp(desired, 1 - Math.exp(-10 * dt))
    const look = new THREE.Vector3(pos.x + f.x * 20, 1.2, pos.z + f.z * 20)
    cam.look.lerp(look, 1 - Math.exp(-8 * dt))
    camera.lookAt(cam.look)
    return
  }

  const dist = cam.dist
  const h = state.heading + cam.yaw
  const height = 3.2 + cam.pitch * 11.5
  const desired = new THREE.Vector3(
    pos.x - Math.sin(h) * dist + shakeX,
    height + shakeY,
    pos.z - Math.cos(h) * dist
  )
  const look = new THREE.Vector3(
    pos.x + f.x * 3.6,
    1.55,
    pos.z + f.z * 3.6
  )
  const lambda = state.started ? 5.8 : 2.2
  camera.position.lerp(desired, 1 - Math.exp(-lambda * dt))
  cam.look.lerp(look, 1 - Math.exp(-7 * dt))
  camera.lookAt(cam.look)
}

function snapCamera() {
  const pos = tractor.group.position
  const f = new THREE.Vector3(Math.sin(state.heading), 0, Math.cos(state.heading))
  const h = state.heading + cam.yaw
  camera.position.set(pos.x - Math.sin(h) * cam.dist, 3.2 + cam.pitch * 11.5, pos.z - Math.cos(h) * cam.dist)
  cam.look.set(pos.x + f.x * 3.6, 1.55, pos.z + f.z * 3.6)
  camera.lookAt(cam.look)
}

function updateIntroCamera(elapsed) {
  const angle = 2.15 + elapsed * 0.018
  const radius = 98
  camera.position.set(Math.cos(angle) * radius, 35, Math.sin(angle) * radius)
  camera.lookAt(2, 1.5, 0)
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
let uiTimer = 0
let minimapTimer = 0
let lastTaskSignature = null
let lastField = null
const minimapCtx = dom.minimap.getContext('2d')

function formatClock(hour) {
  const h = Math.floor(hour) % 24
  const m = Math.floor((hour - Math.floor(hour)) * 60)
  const ampm = h >= 12 ? 'PM' : 'AM'
  const hh = h % 12 === 0 ? 12 : h % 12
  return `${hh}:${String(m).padStart(2, '0')} ${ampm}`
}

function weatherSvg(type) {
  if (type === 'rain') return '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M10 20h12a5 5 0 0 0 .8-9.9A7 7 0 0 0 9.4 9.6 5.2 5.2 0 0 0 10 20Z"/><path d="m11 24-1 3m6-3-1 3m6-3-1 3"/></svg>'
  if (type === 'cloudy') return '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M10 22h13a5 5 0 0 0 .8-9.9A7.2 7.2 0 0 0 10 12.4 4.8 4.8 0 0 0 10 22Z"/><path d="M8 26h15"/></svg>'
  return '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="6"/><path d="M16 3v4M16 25v4M3 16h4M25 16h4M6.8 6.8l2.8 2.8M22.4 22.4l2.8 2.8M25.2 6.8l-2.8 2.8M9.6 22.4l-2.8 2.8"/></svg>'
}

function updateHUD(dt) {
  uiTimer += dt
  minimapTimer += dt
  if (uiTimer < 0.09) return
  uiTimer = 0
  const res = state.resources
  const w = state.weather

  dom.money.textContent = formatMoney(res.money)
  dom.grain.textContent = formatLitres(res.grain)
  dom.grainBar.style.width = `${clamp(res.grain / res.grainCapacity * 100, 0, 100)}%`
  dom.date.textContent = `Day ${state.day} · ${formatClock(state.hour)}`
  dom.weatherName.textContent = w.name
  dom.weatherTemp.textContent = `${w.temp}°C · ${w.wind}`
  if (dom.weatherIcon.dataset.type !== w.type) {
    dom.weatherIcon.innerHTML = weatherSvg(w.type)
    dom.weatherIcon.dataset.type = w.type
  }

  const kmh = Math.abs(state.speed) * 3.6
  dom.speed.textContent = Math.round(kmh)
  dom.speedArc.style.strokeDasharray = `${(kmh / 30) * 232} 308`
  dom.gear.textContent = state.speed > 0.2 ? 'D' : state.speed < -0.2 ? 'R' : 'N'
  dom.fuelBar.style.width = `${clamp(res.fuel / res.fuelCapacity * 100, 0, 100)}%`
  dom.fuelValue.textContent = `${Math.round(res.fuel)} L`
  dom.tankBar.style.width = `${clamp(res.grain / res.grainCapacity * 100, 0, 100)}%`
  dom.tankValue.textContent = `${Math.round(res.grain).toLocaleString('en-US')} / ${res.grainCapacity.toLocaleString('en-US')} L`
  dom.seedMeter.style.width = `${clamp(res.seed / res.seedCapacity * 100, 0, 100)}%`
  dom.fertMeter.style.width = `${clamp(res.fert / res.fertCapacity * 100, 0, 100)}%`

  let workText = 'Engine idling'
  if (res.fuel <= 0) workText = 'Out of fuel'
  else if (state.working) workText = `${toolLabels[state.selectedTool]} · ${nearestField(tractor.group.position.x, tractor.group.position.z, 18)?.name || 'field'}`
  else if (Math.abs(state.speed) > 0.4) workText = 'Tractor moving'
  else if (state.selectedTool === 'harvest') workText = 'Harvest header ready'
  else workText = 'Ready to work'
  dom.workStatus.textContent = workText
  dom.workDot.classList.toggle('is-working', state.working)

  updateFieldCard()
  updatePrompt()
  updateTasks()
  updateToolCards()

}

function updateToolCards() {
  dom.toolCards.forEach(card => card.classList.toggle('is-active', card.dataset.tool === state.selectedTool))
}

function updateFieldCard() {
  const pos = tractor.group.position
  const field = fieldAt(pos.x, pos.z, 3) || nearestField(pos.x, pos.z, 13)
  if (field !== lastField) {
    lastField = field
    if (field) {
      dom.fieldName.textContent = field.name
      dom.fieldCrop.textContent = field.locked ? 'For sale' : field.crop.name
      dom.fieldSwatch.style.background = field.locked ? '#5c513a' : CROPS[field.cropKey].color
      dom.fieldSize.textContent = `${field.w} × ${field.d} m`
      dom.fieldLock.classList.toggle('is-hidden', !field.locked)
    }
  }
  if (!field) {
    dom.fieldCard.classList.remove('is-visible')
    return
  }
  dom.fieldCard.classList.add('is-visible')
  dom.fieldName.textContent = field.name
  dom.fieldCrop.textContent = field.locked ? 'For sale' : field.crop.name
  dom.fieldStatus.textContent = field.statusText()
  dom.fieldProgress.style.width = `${Math.round(field.progressPercent() * 100)}%`
  dom.fieldYield.textContent = field.locked ? 'New land' : `Est. ${formatTonnes(field.estimateYield())}`
  dom.fieldLock.classList.toggle('is-hidden', !field.locked)
}

function updatePrompt() {
  if (!state.started || state.paused) {
    dom.prompt.classList.remove('is-visible')
    dom.prompt.classList.add('is-hidden')
    return
  }
  const it = currentInteraction()
  if (!it) {
    dom.prompt.classList.remove('is-visible')
    dom.prompt.classList.add('is-hidden')
    return
  }
  dom.prompt.classList.remove('is-hidden')
  dom.prompt.classList.add('is-visible')
  dom.promptTitle.textContent = it.title
  dom.promptSub.textContent = it.sub
  dom.promptValue.textContent = it.value
}

function updateTasks() {
  const completed = tasks.filter(t => t.check())
  const sig = completed.map(t => t.id).join(',')
  if (sig !== lastTaskSignature) {
    const newlyDone = completed.filter(t => !state.completedTasks.has(t.id))
    lastTaskSignature = sig
    for (const t of completed) state.completedTasks.add(t.id)
    if (newlyDone.length && state.started) {
      for (const t of newlyDone) {
        setTimeout(() => toast(`Plan complete — ${t.label.toLowerCase()}.`, 'good', 3000), 150)
      }
      audio.chime()
    }
    if (completed.length === tasks.length && !state.planBonus) {
      state.planBonus = true
      state.resources.money += 750
      showMoneyDelta(750)
      setTimeout(() => toast('The whole plan is done. A $750 grant from the valley co-op.', 'cash', 5000), 500)
    }
    const nextTask = tasks.find(t => !completed.includes(t))
    dom.taskList.innerHTML = tasks.map(t => {
      const done = completed.includes(t)
      const current = !done && t === nextTask
      return `<li class="${done ? 'is-done' : current ? 'is-current' : ''}"><span class="task-check">${done ? '✓' : ''}</span><span>${t.label}</span></li>`
    }).join('')
    dom.taskCount.textContent = `${completed.length} / ${tasks.length}`
    const next = tasks.find(t => !completed.includes(t))
    if (next) {
      const tips = {
        harvest: 'Tip: press <kbd>4</kbd> for the harvester, then drive through the golden wheat.',
        sell: 'Tip: the Grain Co. silo is east of the farmyard, beside the road.',
        plow: 'Tip: press <kbd>1</kbd> and work the home field from edge to edge.',
        seed: 'Tip: press <kbd>2</kbd> on plowed soil. Watch the seed tank.',
        fert: 'Tip: press <kbd>3</kbd> on a growing crop for a 30% yield boost.'
      }
      dom.objectiveTip.innerHTML = tips[next.id] || ''
    } else {
      dom.objectiveTip.innerHTML = 'Plan complete. Buy the east meadow or keep the farm tidy.'
    }
  }
}

function drawMinimap() {
  const ctx = minimapCtx
  const W = dom.minimap.width
  const H = dom.minimap.height
  const min = -110, max = 110
  const sx = W / (max - min), sy = H / (max - min)
  const mx = x => (x - min) * sx
  const mz = z => (z - min) * sy
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#233b24')
  bg.addColorStop(1, '#17271a')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // Road
  ctx.fillStyle = '#55574f'
  ctx.fillRect(mx(89), 0, 10 * sx, H)
  ctx.strokeStyle = 'rgba(233,214,170,.35)'
  ctx.lineWidth = 1
  ctx.setLineDash([4, 5])
  ctx.beginPath(); ctx.moveTo(mx(94), 0); ctx.lineTo(mx(94), H); ctx.stroke()
  ctx.setLineDash([])

  // Pond
  ctx.fillStyle = '#3d7277'
  ctx.beginPath()
  ctx.ellipse(mx(12), mz(-6), 8.2 * sx, 6.5 * sy, 0, 0, Math.PI * 2)
  ctx.fill()

  // Fields
  for (const f of world.fields) {
    const x = mx(f.x - f.w / 2), y = mz(f.z - f.d / 2)
    ctx.fillStyle = f.locked ? '#4c4b39' : f.seededCount ? CROPS[f.cropKey].color : f.tilledCount ? '#6f5538' : '#596b40'
    ctx.globalAlpha = f.locked ? 0.55 : 0.9
    ctx.fillRect(x, y, f.w * sx, f.d * sy)
    ctx.globalAlpha = 1
    ctx.strokeStyle = f.locked ? 'rgba(230,183,118,.5)' : 'rgba(247,240,221,.25)'
    ctx.lineWidth = 1
    ctx.strokeRect(x, y, f.w * sx, f.d * sy)
  }

  // Farmyard buildings
  ctx.fillStyle = '#9a7a5f'
  ctx.fillRect(mx(50), mz(15), 16 * sx, 10 * sy)
  ctx.fillStyle = '#b7b5a4'
  ctx.beginPath(); ctx.arc(mx(70), mz(21), 3.3 * sx, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#c8bda0'
  ctx.fillRect(mx(40), mz(-17), 10 * sx, 9 * sy)
  ctx.fillStyle = '#b0aa8b'
  ctx.fillRect(mx(72), mz(1), 14 * sx, 10 * sy)
  // Windmill
  ctx.strokeStyle = '#c9bda0'
  ctx.beginPath(); ctx.arc(mx(16), mz(-44), 2.2 * sx, 0, Math.PI * 2); ctx.stroke()

  // Points
  const dot = (x, z, color) => {
    ctx.fillStyle = color
    ctx.beginPath(); ctx.arc(mx(x), mz(z), 3, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = 'rgba(9,16,10,.5)'; ctx.lineWidth = 1; ctx.stroke()
  }
  dot(79, 9, '#e8b95f')
  dot(33.5, 30, '#df8a55')
  dot(46.5, 29, '#8cb56c')

  // Tractor
  const tx = mx(tractor.group.position.x)
  const tz = mz(tractor.group.position.z)
  ctx.save()
  ctx.translate(tx, tz)
  ctx.rotate(-state.heading)
  ctx.fillStyle = '#f7f0dd'
  ctx.strokeStyle = 'rgba(12,20,13,.65)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(0, 7)
  ctx.lineTo(-4.4, -4.5)
  ctx.lineTo(0, -2.5)
  ctx.lineTo(4.4, -4.5)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()

  // Compass
  ctx.fillStyle = 'rgba(247,240,221,.55)'
  ctx.font = '700 9px Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('N', W - 12, 14)
}

// ---------------------------------------------------------------------------
// UI wiring
// ---------------------------------------------------------------------------
function startGame() {
  if (state.started) return
  state.started = true
  state.paused = false
  audio.init().catch(() => {})
  dom.startFade.classList.add('is-on')
  setTimeout(() => {
    dom.startScreen.classList.add('is-leaving')
    dom.hud.classList.remove('is-hidden')
    snapCamera()
    setTimeout(() => dom.startFade.classList.remove('is-on'), 120)
    setTimeout(() => toast('The north wheat is ready. Press 4 for the harvester.', 'good', 5200), 650)
    setTimeout(() => toast('Drive into the field — the selected tool does the work.', 'info', 4800), 4200)
    setTimeout(() => toast('Sell grain at the tall Grain Co. silo by the road.', 'info', 4400), 10000)
  }, 260)
}

function togglePause() {
  if (!state.started) return
  if (state.paused) resumeGame()
  else pauseGame()
}
function pauseGame() {
  state.paused = true
  audio.setEngine(0, false)
  dom.pauseDay.textContent = state.day
  dom.pauseMoney.textContent = formatMoney(state.resources.money)
  dom.pauseGrain.textContent = formatLitres(state.resources.grain)
  dom.pauseMenu.classList.remove('is-hidden')
  audio.click()
}
function resumeGame() {
  state.paused = false
  dom.pauseMenu.classList.add('is-hidden')
  audio.click()
}
function openHelp(returnTo = 'game') {
  state.helpReturn = returnTo
  if (returnTo === 'game' && state.started) {
    state.paused = true
    audio.setEngine(0, false)
    dom.pauseMenu.classList.add('is-hidden')
  }
  state.helpOpen = true
  dom.helpModal.classList.remove('is-hidden')
  audio.click()
}
function closeHelp() {
  dom.helpModal.classList.add('is-hidden')
  state.helpOpen = false
  if (state.helpReturn === 'pause') {
    dom.pauseMenu.classList.remove('is-hidden')
  } else if (state.helpReturn === 'game' && state.started) {
    state.paused = false
  }
  audio.click()
}
function toggleSound() {
  const muted = audio.toggleMute()
  dom.soundBtn.classList.toggle('is-muted', muted)
  dom.soundBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound')
  if (!muted) audio.click()
}

dom.toolCards.forEach(card => {
  card.addEventListener('click', () => setTool(card.dataset.tool))
})
$('btn-play').addEventListener('click', startGame)
$('btn-help-start').addEventListener('click', () => openHelp('start'))
$('btn-help').addEventListener('click', () => openHelp('game'))
$('btn-help-pause').addEventListener('click', () => openHelp('pause'))
$('btn-help-close').addEventListener('click', closeHelp)
$('btn-pause').addEventListener('click', () => { if (state.started) pauseGame() })
$('btn-resume').addEventListener('click', resumeGame)
$('btn-sound').addEventListener('click', toggleSound)
$('btn-restart').addEventListener('click', () => {
  dom.pauseMenu.classList.add('is-hidden')
  dom.confirm.classList.remove('is-hidden')
})
$('btn-cancel-restart').addEventListener('click', () => {
  dom.confirm.classList.add('is-hidden')
  dom.pauseMenu.classList.remove('is-hidden')
})
$('btn-confirm-restart').addEventListener('click', () => location.reload())
$('mobile-tool').addEventListener('click', () => {
  const order = ['plow', 'seed', 'fert', 'harvest']
  const idx = order.indexOf(state.selectedTool)
  setTool(order[(idx + 1) % order.length])
})
$('mobile-interact').addEventListener('click', interact)
dom.pauseMenu.addEventListener('click', e => { if (e.target === dom.pauseMenu) resumeGame() })
dom.helpModal.addEventListener('click', e => { if (e.target === dom.helpModal) closeHelp() })

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.fov = isNarrow() ? 62 : 54
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5) * adaptiveScale)
  renderer.setSize(window.innerWidth, window.innerHeight)
  shadowMapDirty = true
})

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
const timer = new THREE.Timer()
timer.connect(document)
let elapsed = 0
let firstFrame = true
let introElapsed = 0

function animate() {
  const frameNow = performance.now()
  applyAdaptiveResolution(frameNow)
  timer.update()
  const dt = Math.min(timer.getDelta(), 0.05)
  elapsed += dt
  world.elapsed = elapsed

  if (adaptiveScale < 1) {
    adaptiveAcc += dt
  } else {
    adaptiveAcc = 0
  }

  if (!state.started) {
    introElapsed += dt
    updateIntroCamera(introElapsed)
    updateWorld(world, dt, elapsed, {
      hour: 7.5,
      rainLevel: 0,
      cloudLevel: 0.18,
      tractorPos: tractor.group.position,
      camera
    })
    updateSway(elapsed)
  } else if (!state.paused) {
    updateGame(dt)
  } else {
    updateWorld(world, dt * 0.15, elapsed, {
      hour: state.hour,
      rainLevel: state.weather.rain,
      cloudLevel: state.weather.cloud,
      tractorPos: tractor.group.position,
      camera
    })
  }

  if (state.started) {
    updateHUD(dt)
    drawMinimapIfNeeded(dt)
  }

  if (adaptiveScale < 1) {
    if (adaptiveAcc >= 0.25 || shadowMapDirty) {
      renderer.shadowMap.autoUpdate = true
      adaptiveAcc = 0
      shadowMapDirty = false
    } else {
      renderer.shadowMap.autoUpdate = false
    }
  } else {
    renderer.shadowMap.autoUpdate = true
  }

  renderer.render(scene, camera)
  if (firstFrame) {
    firstFrame = false
    dom.loading.classList.add('is-done')
    window.__READY__ = true
  }
}
let miniAcc = 0
let adaptiveAcc = 0
let adaptiveSamples = 0
let adaptiveScale = 1
let frameMeasureStart = performance.now()
let frameCount = 0
let shadowMapDirty = true

function applyAdaptiveResolution(now) {
  frameCount += 1
  const elapsedMs = now - frameMeasureStart
  if (elapsedMs < 1500) return

  const fps = frameCount * 1000 / elapsedMs
  adaptiveSamples += 1
  frameCount = 0
  frameMeasureStart = now

  if (adaptiveSamples >= 2 && fps < 28) {
    const nextScale = fps < 18 ? 0.65 : 0.78
    if (nextScale !== adaptiveScale) {
      adaptiveScale = nextScale
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5) * adaptiveScale)
      renderer.setSize(window.innerWidth, window.innerHeight)
      shadowMapDirty = true
    }
  } else if (fps >= 50 && adaptiveScale < 1) {
    adaptiveScale = 1
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.setSize(window.innerWidth, window.innerHeight)
    shadowMapDirty = true
  }
}

function drawMinimapIfNeeded(dt) {
  miniAcc += dt
  if (miniAcc > 0.16) {
    miniAcc = 0
    drawMinimap()
  }
}
renderer.setAnimationLoop(animate)

// Debug handle for automated checks and curious farmers.
window.__HARVEST__ = {
  state, world, tractor, camera, renderer, scene,
  startGame, setTool, selectTool: key => setTool(key), interact, sellGrain, refuel, restock,
  setWeather, snapCamera, fields: world.fields
}
