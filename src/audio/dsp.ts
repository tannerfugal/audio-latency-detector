export const CHIRP_DURATION_SECONDS = 0.08
export const MIN_LATENCY_SECONDS = 0.005
export const MAX_LATENCY_SECONDS = 0.5

export type Confidence = 'strong' | 'fair' | 'retry'

export interface MatchResult {
  latencyFrames: number
  correlation: number
  peakAmplitude: number
}

export interface MeasurementSummary {
  confidence: Confidence
  latencyMs: number | null
  spreadMs: number
  minimumCorrelation: number
  consistentRuns: number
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
    const phase =
      (2 * Math.PI * startFrequency * duration * (Math.exp((time / duration) * logRatio) - 1)) /
      logRatio
    const fadeIn = Math.min(1, frame / fadeFrames)
    const fadeOut = Math.min(1, (length - 1 - frame) / fadeFrames)
    const envelope = Math.sin((Math.PI / 2) * Math.min(fadeIn, fadeOut)) ** 2
    result[frame] = Math.sin(phase) * envelope
  }

  return result
}

function normalizedCorrelation(
  recording: Float32Array,
  reference: Float32Array,
  offset: number,
  stride = 1,
): number {
  let dot = 0
  let recordingEnergy = 0
  let referenceEnergy = 0

  for (let index = 0; index < reference.length; index += stride) {
    const recorded = recording[offset + index]
    const expected = reference[index]
    dot += recorded * expected
    recordingEnergy += recorded * recorded
    referenceEnergy += expected * expected
  }

  const denominator = Math.sqrt(recordingEnergy * referenceEnergy)
  return denominator > 1e-12 ? dot / denominator : 0
}

export function findChirp(
  recording: Float32Array,
  reference: Float32Array,
  scheduledFrame: number,
  sampleRate: number,
): MatchResult | null {
  const minimumOffset = Math.max(
    0,
    scheduledFrame + Math.round(MIN_LATENCY_SECONDS * sampleRate),
  )
  const maximumOffset = Math.min(
    recording.length - reference.length,
    scheduledFrame + Math.round(MAX_LATENCY_SECONDS * sampleRate),
  )

  if (maximumOffset <= minimumOffset) return null

  // A stride of 8 aliases the upper half of our 4 kHz chirp at 48 kHz and can
  // make the coarse pass choose a room reflection. Four remains above Nyquist.
  const coarseStride = 4
  let coarseOffset = minimumOffset
  let coarseScore = -1

  for (let offset = minimumOffset; offset <= maximumOffset; offset += coarseStride) {
    const score = normalizedCorrelation(recording, reference, offset, coarseStride)
    if (score > coarseScore) {
      coarseScore = score
      coarseOffset = offset
    }
  }

  const fineStart = Math.max(minimumOffset, coarseOffset - coarseStride * 2)
  const fineEnd = Math.min(maximumOffset, coarseOffset + coarseStride * 2)
  let bestOffset = fineStart
  let bestScore = -1

  for (let offset = fineStart; offset <= fineEnd; offset += 1) {
    const score = normalizedCorrelation(recording, reference, offset)
    if (score > bestScore) {
      bestScore = score
      bestOffset = offset
    }
  }

  let peakAmplitude = 0
  for (let index = 0; index < reference.length; index += 1) {
    peakAmplitude = Math.max(peakAmplitude, Math.abs(recording[bestOffset + index]))
  }

  return {
    latencyFrames: bestOffset - scheduledFrame,
    correlation: bestScore,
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
  if (matches.length !== 3) {
    return {
      confidence: 'retry',
      latencyMs: null,
      spreadMs: 0,
      minimumCorrelation: 0,
      consistentRuns: 0,
    }
  }

  const candidates = matches.map((match) => ({
    correlation: match.correlation,
    latencyMs: (match.latencyFrames / sampleRate) * 1000,
  }))
  const latenciesMs = candidates.map((candidate) => candidate.latencyMs)
  const overallSpreadMs = Math.max(...latenciesMs) - Math.min(...latenciesMs)
  const minimumCorrelation = Math.min(...candidates.map((candidate) => candidate.correlation))

  // Absolute waveform correlation is reduced by speaker/mic coloration and room
  // reflections. A 0.10 peak is still meaningfully above the expected noise
  // maximum for an 80 ms reference when all three delays agree.
  if (minimumCorrelation >= 0.1 && overallSpreadMs <= 8) {
    return {
      confidence: 'strong',
      latencyMs: median(latenciesMs),
      spreadMs: overallSpreadMs,
      minimumCorrelation,
      consistentRuns: 3,
    }
  }

  const usable = candidates.filter((candidate) => candidate.correlation >= 0.07)
  let bestPair: typeof usable = []
  let bestPairSpread = Number.POSITIVE_INFINITY
  for (let first = 0; first < usable.length; first += 1) {
    for (let second = first + 1; second < usable.length; second += 1) {
      const pair = [usable[first], usable[second]]
      const spread = Math.abs(pair[0].latencyMs - pair[1].latencyMs)
      if (spread < bestPairSpread) {
        bestPair = pair
        bestPairSpread = spread
      }
    }
  }

  if (usable.length === 3 && overallSpreadMs <= 15) {
    return {
      confidence: 'fair',
      latencyMs: median(latenciesMs),
      spreadMs: overallSpreadMs,
      minimumCorrelation,
      consistentRuns: 3,
    }
  }
  if (bestPair.length === 2 && bestPairSpread <= 15) {
    return {
      confidence: 'fair',
      latencyMs: median(bestPair.map((candidate) => candidate.latencyMs)),
      spreadMs: bestPairSpread,
      minimumCorrelation: Math.min(...bestPair.map((candidate) => candidate.correlation)),
      consistentRuns: 2,
    }
  }
  return {
    confidence: 'retry',
    latencyMs: null,
    spreadMs: overallSpreadMs,
    minimumCorrelation,
    consistentRuns: 0,
  }
}
