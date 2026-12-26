export const CHIRP_DURATION_SECONDS = 0.08
export const MIN_LATENCY_SECONDS = 0.005
export const MAX_LATENCY_SECONDS = 0.5
export const SEARCH_GUARD_SECONDS = 0.005

export type Confidence = 'strong' | 'fair' | 'retry'

export interface MatchResult {
  latencyFrames: number
  correlation: number
  correlationFloor?: number
  peakAmplitude: number
}

export interface MeasurementSummary {
  confidence: Confidence
  latencyMs: number | null
  spreadMs: number
  minimumCorrelation: number
  consistentRuns: number
  /** Zero-based indices of the runs included in the estimate. */
  acceptedRuns: number[]
}

export function generateChirp(
  sampleRate: number,
  durationSeconds = CHIRP_DURATION_SECONDS,
  startFrequency = 800,
  endFrequency = 4000,
): Float32Array {
  const length = Math.max(1, Math.round(sampleRate * durationSeconds))
  const result = new Float32Array(length)
  const duration = length / sampleRate
  const frequencyRatio = endFrequency / startFrequency
  const logRatio = Math.log(frequencyRatio)
  const fadeFrames = Math.max(1, Math.round(sampleRate * 0.008))

  for (let frame = 0; frame < length; frame += 1) {
    const time = frame / sampleRate
    const cycles = logRatio === 0
      ? startFrequency * time
      : (startFrequency * duration * Math.expm1((time / duration) * logRatio)) / logRatio
    const fadeIn = Math.min(1, frame / fadeFrames)
    const fadeOut = Math.min(1, (length - 1 - frame) / fadeFrames)
    const envelope = Math.sin((Math.PI / 2) * Math.min(fadeIn, fadeOut)) ** 2
    result[frame] = Math.sin(2 * Math.PI * cycles) * envelope
  }

  return result
}

// In-place radix-2 FFT. Reversing the sign computes the inverse up to a scale
// factor of n, which we fold into correlation normalization below.
function transform(real: Float64Array, imag: Float64Array, sign: 1 | -1) {
  const n = real.length
  // Put samples in bit-reversed order before the iterative butterfly passes.
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    while (j & bit) {
      j ^= bit
      bit >>= 1
    }
    j |= bit
    if (i < j) {
      const r = real[j]
      const im = imag[j]
      real[j] = real[i]
      imag[j] = imag[i]
      real[i] = r
      imag[i] = im
    }
  }

  for (let half = 1; half < n; half *= 2) {
    const angle = (sign * Math.PI) / half
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    for (let base = 0; base < n; base += 2 * half) {
      let c = 1
      let s = 0
      for (let i = base; i < base + half; i++) {
        const j = i + half
        const r = real[j] * c - imag[j] * s
        const im = real[j] * s + imag[j] * c
        real[j] = real[i] - r
        imag[j] = imag[i] - im
        real[i] += r
        imag[i] += im
        const nextC = c * cos - s * sin
        s = c * sin + s * cos
        c = nextC
      }
    }
  }
}

function dotProducts(recording: Float32Array, reference: Float32Array): Float64Array {
  // Only non-wrapping shifts are examined, so no extra padding is needed.
  const n = 2 ** Math.ceil(Math.log2(recording.length))
  const real = new Float64Array(n)
  const imag = new Float64Array(n)
  // Transform both real signals at once as the real and imaginary channels.
  real.set(recording)
  imag.set(reference)
  transform(real, imag, -1)
  for (let i = 0; i <= n / 2; i++) {
    // The opposite bins of a real signal are complex conjugates. Separate
    // the two spectra, then multiply by the conjugate of the reference.
    const mirror = (n - i) % n
    const x = (real[i] + real[mirror]) / 2
    const y = (imag[i] - imag[mirror]) / 2
    const rx = (imag[i] + imag[mirror]) / 2
    const ry = (real[mirror] - real[i]) / 2
    real[i] = real[mirror] = x * rx + y * ry
    imag[i] = y * rx - x * ry
    imag[mirror] = -imag[i]
  }
  transform(real, imag, 1)
  return real
}

export function findChirp(
  recording: Float32Array,
  reference: Float32Array,
  scheduledFrame: number,
  sampleRate: number,
): MatchResult | null {
  const first = scheduledFrame + Math.round(MIN_LATENCY_SECONDS * sampleRate)
  const last = scheduledFrame + Math.round(MAX_LATENCY_SECONDS * sampleRate)
  const available = recording.length - reference.length
  if (!reference.length || Math.min(last, available) < Math.max(0, first)) return null

  // Include a guard on either side. Otherwise a strong chirp just outside the
  // range can leave a convincing secondary peak inside it. Grading excludes
  // out-of-range winners without discarding the other runs.
  const guard = Math.round(SEARCH_GUARD_SECONDS * sampleRate)
  const minimumOffset = Math.max(0, first - guard)
  const maximumOffset = Math.min(available, last + guard)

  const segment = recording.subarray(minimumOffset, maximumOffset + reference.length)
  const dots = dotProducts(segment, reference)
  let referenceEnergy = 0
  let energy = 0
  for (let i = 0; i < reference.length; i++) {
    referenceEnergy += reference[i] ** 2
    energy += segment[i] ** 2
  }

  let bestOffset = minimumOffset
  let bestScore = 0
  let scoreEnergy = 0
  const count = maximumOffset - minimumOffset + 1
  for (let i = 0; i < count; i++) {
    if (i > 0) energy += segment[i + reference.length - 1] ** 2 - segment[i - 1] ** 2
    // Either the speaker or the microphone may invert the waveform.
    const scale = Math.sqrt(Math.max(0, energy) * referenceEnergy)
    const score = scale > 1e-8 ? Math.min(1, Math.abs(dots[i]) / (dots.length * scale)) : 0
    scoreEnergy += score * score
    if (score > bestScore) {
      bestScore = score
      bestOffset = minimumOffset + i
    }
  }

  let peakAmplitude = 0
  for (let index = 0; index < reference.length; index += 1) {
    peakAmplitude = Math.max(peakAmplitude, Math.abs(recording[bestOffset + index]))
  }

  return {
    latencyFrames: bestOffset - scheduledFrame,
    correlation: bestScore,
    // A truncated search may contain just the peak and no background.
    correlationFloor: Math.sqrt(scoreEnergy / Math.max(count, reference.length)),
    peakAmplitude,
  }
}

export function rootMeanSquare(samples: Float32Array, start = 0, end = samples.length): number {
  const safeStart = Math.max(0, start)
  const safeEnd = Math.min(samples.length, end)
  if (safeEnd <= safeStart) return 0

  let sum = 0
  for (let index = safeStart; index < safeEnd; index += 1) {
    sum += samples[index] ** 2
  }
  return Math.sqrt(sum / (safeEnd - safeStart))
}

export function isClipping(samples: Float32Array, threshold = 0.98): boolean {
  let clippedSamples = 0
  for (const sample of samples) {
    if (Math.abs(sample) >= threshold) clippedSamples += 1
    if (clippedSamples >= 5) return true
  }
  return false
}

function median(values: number[]): number {
  const ordered = [...values].sort((a, b) => a - b)
  const middle = Math.floor(ordered.length / 2)
  return ordered.length % 2 === 0
    ? (ordered[middle - 1] + ordered[middle]) / 2
    : ordered[middle]
}

export function summarizeMeasurements(
  matches: MatchResult[],
  sampleRate: number,
): MeasurementSummary {
  const all = matches.length === 3 ? [0, 1, 2] : []
  const milliseconds = (frames: number) => (frames * 1000) / sampleRate
  const spread = (runs: number[]) => {
    const frames = runs.map((i) => matches[i].latencyFrames)
    return frames.length ? milliseconds(Math.max(...frames) - Math.min(...frames)) : 0
  }
  const summarize = (confidence: Confidence, acceptedRuns: number[]): MeasurementSummary => {
    const measured = acceptedRuns.length ? acceptedRuns : all
    return {
      confidence,
      latencyMs: acceptedRuns.length
        ? milliseconds(median(acceptedRuns.map((i) => matches[i].latencyFrames)))
        : null,
      spreadMs: spread(measured),
      minimumCorrelation: measured.length ? Math.min(...measured.map((i) => matches[i].correlation)) : 0,
      consistentRuns: acceptedRuns.length,
      acceptedRuns,
    }
  }

  // Colored noise can produce high peaks by chance. Require the peak to stand
  // out above the RMS of the entire correlation trace as well as an absolute
  // minimum, and independently require repeatable timing.
  const clear = (i: number, minimum: number, multiple: number) => {
    const { latencyFrames, correlation, correlationFloor = 0 } = matches[i]
    return (
      latencyFrames >= Math.round(MIN_LATENCY_SECONDS * sampleRate) &&
      latencyFrames <= Math.round(MAX_LATENCY_SECONDS * sampleRate) &&
      correlation >= Math.max(minimum, multiple * correlationFloor)
    )
  }
  if (all.length && spread(all) <= 3 && all.every((i) => clear(i, 0.1, 7))) {
    return summarize('strong', all)
  }

  const usable = all.filter((i) => clear(i, 0.07, 5.5))
  if (usable.length >= 2 && spread(usable) <= 8) return summarize('fair', usable)
  if (usable.length === 3) {
    const pairs = [[0, 1], [0, 2], [1, 2]]
    const closest = pairs.sort((a, b) => spread(a) - spread(b))[0]
    if (spread(closest) <= 8) return summarize('fair', closest)
  }
  return summarize('retry', [])
}
