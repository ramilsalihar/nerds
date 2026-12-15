// Podium sound effects, synthesized with Web Audio: no audio files, nothing
// licensed. Off by default. Browsers only allow audio after a user gesture,
// so the AudioContext is created on the first call made from a key press or click.

let ctx: AudioContext | null = null

function audio(): AudioContext | null {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

/** Call from a user gesture so later sounds are allowed to play. */
export function unlockAudio() {
  audio()
}

function noiseBuffer(ac: AudioContext): AudioBuffer {
  const buffer = ac.createBuffer(1, ac.sampleRate * 0.2, ac.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return buffer
}

/** A snare roll that speeds up and swells over `ms`. */
export function drumroll(ms: number) {
  const ac = audio()
  if (!ac) return
  const buffer = noiseBuffer(ac)
  const start = ac.currentTime + 0.02
  const end = start + ms / 1000
  let t = start
  while (t < end) {
    const progress = (t - start) / (end - start)
    const hit = ac.createBufferSource()
    hit.buffer = buffer
    const band = ac.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 1800
    band.Q.value = 0.8
    const gain = ac.createGain()
    const peak = 0.08 + progress * 0.22
    gain.gain.setValueAtTime(peak, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07)
    hit.connect(band).connect(gain).connect(ac.destination)
    hit.start(t)
    hit.stop(t + 0.08)
    t += 0.075 - progress * 0.04
  }
}

/** A bright rising chord for a reveal. `big` adds an octave and lasts longer (1st place). */
export function fanfare(big = false) {
  const ac = audio()
  if (!ac) return
  const notes = big ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99]
  const start = ac.currentTime + 0.02
  notes.forEach((freq, i) => {
    const osc = ac.createOscillator()
    osc.type = 'triangle'
    osc.frequency.value = freq
    const gain = ac.createGain()
    const at = start + i * 0.09
    const length = big ? 1.6 : 0.9
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.18, at + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
    osc.connect(gain).connect(ac.destination)
    osc.start(at)
    osc.stop(at + length + 0.05)
  })
}
