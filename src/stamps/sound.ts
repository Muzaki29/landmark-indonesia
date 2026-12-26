const KEY = 'heritage-tmii-sound'

let context: AudioContext | null = null
let muted = (() => { try { return window.localStorage.getItem(KEY) === 'off' } catch { return false } })()

export const isMuted = () => muted

export function setMuted(next: boolean) {
  muted = next
  try { window.localStorage.setItem(KEY, next ? 'off' : 'on') } catch { /* The choice then lasts for this visit only. */ }
}

/** The browser only allows sound after a tap, so the first sound also starts the audio. */
function studio() {
  if (muted) return null
  try {
    context ??= new AudioContext()
    if (context.state === 'suspended') void context.resume()
    return context
  } catch { return null }
}

function noise(audio: AudioContext, { length, frequency, gain, type = 'lowpass', delay = 0 }: { length: number; frequency: number; gain: number; type?: BiquadFilterType; delay?: number }) {
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * length), audio.sampleRate)
  const data = buffer.getChannelData(0)
  for (let index = 0; index < data.length; index += 1) data[index] = (Math.random() * 2 - 1) * (1 - index / data.length) ** 2.4
  const source = new AudioBufferSourceNode(audio, { buffer })
  const filter = new BiquadFilterNode(audio, { type, frequency })
  source.connect(filter).connect(new GainNode(audio, { gain })).connect(audio.destination)
  source.start(audio.currentTime + delay)
}

function tone(audio: AudioContext, { from, to = from, length, gain, delay = 0, type = 'sine' }: { from: number; to?: number; length: number; gain: number; delay?: number; type?: OscillatorType }) {
  const start = audio.currentTime + delay
  const source = new OscillatorNode(audio, { type, frequency: from })
  const level = new GainNode(audio, { gain: 0 })
  source.frequency.exponentialRampToValueAtTime(to, start + length)
  level.gain.setValueAtTime(0.0001, start)
  level.gain.exponentialRampToValueAtTime(gain, start + 0.008)
  level.gain.exponentialRampToValueAtTime(0.0001, start + length)
  source.connect(level).connect(audio.destination)
  source.start(start)
  source.stop(start + length)
}

/** Short sounds made on the spot; there are no sound files to download. */
export const play = {
  press() {
    const audio = studio()
    if (!audio) return
    tone(audio, { from: 150, to: 52, length: 0.16, gain: 0.5 })
    noise(audio, { length: 0.09, frequency: 900, gain: 0.5 })
  },
  lift() {
    const audio = studio()
    if (!audio) return
    noise(audio, { length: 0.07, frequency: 2600, gain: 0.16, type: 'highpass' })
    tone(audio, { from: 260, to: 190, length: 0.07, gain: 0.12, type: 'triangle' })
  },
  page() {
    const audio = studio()
    if (!audio) return
    noise(audio, { length: 0.3, frequency: 1700, gain: 0.14, type: 'bandpass' })
    noise(audio, { length: 0.12, frequency: 2600, gain: 0.1, type: 'bandpass', delay: 0.24 })
  },
  miss() {
    const audio = studio()
    if (audio) tone(audio, { from: 230, to: 170, length: 0.12, gain: 0.2, type: 'triangle' })
  },
  found() {
    const audio = studio()
    if (!audio) return
    // Struck-metal notes with a soft overtone, like a small bonang.
    ;[523, 587, 784].forEach((from, index) => {
      tone(audio, { from, length: 0.7, gain: 0.2, delay: index * 0.13 })
      tone(audio, { from: from * 2.71, length: 0.24, gain: 0.05, delay: index * 0.13 })
    })
  },
}
