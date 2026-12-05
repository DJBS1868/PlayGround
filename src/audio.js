export class FarmAudio {
  constructor() {
    this.ctx = null
    this.master = null
    this.engineGain = null
    this.engineOscA = null
    this.engineOscB = null
    this.engineFilter = null
    this.windGain = null
    this.muted = false
    this.started = false
    this.speed = 0
  }

  async init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume()
      return
    }
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    this.ctx = new AC()
    this.master = this.ctx.createGain()
    this.master.gain.value = this.muted ? 0 : 0.32
    this.master.connect(this.ctx.destination)

    // Wind bed
    const noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 3, this.ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.4
    const wind = this.ctx.createBufferSource()
    wind.buffer = noise
    wind.loop = true
    const windFilter = this.ctx.createBiquadFilter()
    windFilter.type = 'lowpass'
    windFilter.frequency.value = 420
    windFilter.Q.value = 0.4
    this.windGain = this.ctx.createGain()
    this.windGain.gain.value = 0.028
    wind.connect(windFilter).connect(this.windGain).connect(this.master)
    wind.start()

    // Engine
    this.engineFilter = this.ctx.createBiquadFilter()
    this.engineFilter.type = 'lowpass'
    this.engineFilter.frequency.value = 220
    this.engineFilter.Q.value = 1.2
    this.engineGain = this.ctx.createGain()
    this.engineGain.gain.value = 0.0001
    this.engineOscA = this.ctx.createOscillator()
    this.engineOscA.type = 'sawtooth'
    this.engineOscA.frequency.value = 48
    this.engineOscB = this.ctx.createOscillator()
    this.engineOscB.type = 'square'
    this.engineOscB.frequency.value = 96
    const bGain = this.ctx.createGain()
    bGain.gain.value = 0.28
    this.engineOscA.connect(this.engineFilter)
    this.engineOscB.connect(bGain).connect(this.engineFilter)
    this.engineFilter.connect(this.engineGain).connect(this.master)
    this.engineOscA.start()
    this.engineOscB.start()
    this.started = true
  }

  setEngine(speed, throttle) {
    if (!this.ctx || !this.engineGain) return
    const t = this.ctx.currentTime
    const target = 0.0001 + Math.min(0.085, Math.abs(speed) * 0.009 + (throttle ? 0.022 : 0.006))
    this.engineGain.gain.setTargetAtTime(target, t, 0.12)
    const base = 40 + Math.abs(speed) * 5.8 + (throttle ? 7 : 0)
    this.engineOscA.frequency.setTargetAtTime(base, t, 0.15)
    this.engineOscB.frequency.setTargetAtTime(base * 2.02, t, 0.15)
    this.engineFilter.frequency.setTargetAtTime(180 + Math.abs(speed) * 35 + (throttle ? 90 : 0), t, 0.2)
  }

  setWind(level) {
    if (!this.ctx || !this.windGain) return
    this.windGain.gain.setTargetAtTime(0.016 + level * 0.025, this.ctx.currentTime, 0.5)
  }

  tone(freq, dur = 0.18, type = 'sine', vol = 0.1, delay = 0) {
    if (!this.ctx) return
    const t = this.ctx.currentTime + delay
    const o = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(this.master)
    o.start(t)
    o.stop(t + dur + 0.02)
  }

  click() { this.tone(520, 0.07, 'sine', 0.045) }
  select() {
    this.tone(380, 0.08, 'triangle', 0.05)
    this.tone(560, 0.1, 'triangle', 0.035, 0.05)
  }
  chime() {
    this.tone(523, 0.25, 'sine', 0.055)
    this.tone(659, 0.3, 'sine', 0.045, 0.08)
    this.tone(784, 0.45, 'sine', 0.035, 0.16)
  }
  cash() {
    this.tone(880, 0.12, 'triangle', 0.05)
    this.tone(1175, 0.28, 'triangle', 0.04)
  }
  warn() {
    this.tone(220, 0.16, 'square', 0.035)
    this.tone(185, 0.22, 'square', 0.03, 0.12)
  }
  horn() {
    this.tone(330, 0.5, 'sawtooth', 0.055)
    this.tone(415, 0.5, 'sawtooth', 0.04)
  }

  toggleMute() {
    this.muted = !this.muted
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.32, this.ctx.currentTime, 0.05)
    return this.muted
  }
}
