import { describe, expect, it } from 'vitest'
import {
  findChirp,
  generateChirp,
  isClipping,
  rootMeanSquare,
  summarizeMeasurements,
  type MatchResult,
} from './dsp'

const sampleRate = 48_000

describe('audio signal processing', () => {
  it('generates an enveloped logarithmic chirp', () => {
    const chirp = generateChirp(sampleRate)
    expect(chirp).toHaveLength(3840)
    expect(Math.abs(chirp[0])).toBeLessThan(0.001)
    expect(Math.abs(chirp.at(-1) ?? 1)).toBeLessThan(0.001)
    expect(Math.max(...chirp)).toBeGreaterThan(0.9)
  })

  it('generates a finite tone for a sweep with equal endpoints', () => {
    const tone = generateChirp(sampleRate, 0.08, 1000, 1000)
    expect(tone.every(Number.isFinite)).toBe(true)
    expect(tone[492]).toBeCloseTo(1)
  })

  it('finds a synthetic delay to the exact sample under noise and echo', () => {
    const chirp = generateChirp(sampleRate)
    const scheduledFrame = 4000
    const latencyFrames = 1234
    const recording = new Float32Array(40_000)
    let random = 41
    for (let index = 0; index < recording.length; index += 1) {
      random = (random * 16_807) % 2_147_483_647
      recording[index] = ((random / 2_147_483_647) * 2 - 1) * 0.006
    }
    for (let index = 0; index < chirp.length; index += 1) {
      recording[scheduledFrame + latencyFrames + index] += chirp[index] * 0.5
      recording[scheduledFrame + latencyFrames + 480 + index] += chirp[index] * 0.08
    }

    const match = findChirp(recording, chirp, scheduledFrame, sampleRate)
    expect(match).not.toBeNull()
    expect(match?.latencyFrames).toBe(latencyFrames)
    expect(match?.correlation).toBeGreaterThan(0.95)
  })

  it.each([8000, 16000, 44100, 48000, 96000, 192000])(
    'recovers the exact sample despite inverted polarity at %i Hz',
    (rate) => {
      const chirp = generateChirp(rate)
      const delay = Math.round(rate * 0.047123)
      const recording = new Float32Array(rate)
      recording.set(chirp.map((value) => -0.35 * value), delay)
      const match = findChirp(recording, chirp, 0, rate)
      expect(match?.latencyFrames).toBe(delay)
      expect(match?.correlation).toBeCloseTo(1, 6)
      expect(match?.peakAmplitude).toBeCloseTo(0.35, 3)
    },
  )

  it.each([240, 24000])('includes the search boundary at %i samples', (delay) => {
    const chirp = generateChirp(sampleRate)
    const recording = new Float32Array(delay + chirp.length)
    recording.set(chirp, delay)
    const match = findChirp(recording, chirp, 0, sampleRate)
    if (!match) throw new Error('Expected a complete search')
    expect(match.latencyFrames).toBe(delay)
    expect(match.correlation).toBeCloseTo(1, 6)
    expect(summarizeMeasurements([match, match, match], sampleRate).confidence).toBe('strong')
  })

  it.each([192, 239, 24001, 24048])(
    'rejects sidelobes from an out-of-range delay of %i samples',
    (delay) => {
      const chirp = generateChirp(sampleRate)
      const recording = new Float32Array(sampleRate)
      recording.set(chirp, delay)
      const peak = findChirp(recording, chirp, 0, sampleRate)
      if (!peak) throw new Error('Expected a complete search')
      expect(peak.latencyFrames).toBe(delay)
      expect(summarizeMeasurements([peak, peak, peak], sampleRate).confidence).toBe('retry')
    },
  )

  it('distinguishes incomplete capture from silence', () => {
    const chirp = generateChirp(sampleRate)
    expect(findChirp(new Float32Array(chirp.length + 239), chirp, 0, sampleRate)).toBeNull()
    expect(findChirp(new Float32Array(sampleRate), chirp, 0, sampleRate)?.correlation).toBe(0)
  })

  it('matches direct normalized correlation for an arbitrary signal', () => {
    const reference = new Float32Array([0.2, -0.5, 0.1, 0.7, 0.9])
    const recording = new Float32Array([0.2, 0.3, 1, 0, 0.4, 0.2, 0.1, -0.5, -0.8, 0.9, 0.7])
    const scores = Array.from({ length: recording.length - reference.length + 1 }, (_, offset) => {
      const window = recording.subarray(offset, offset + reference.length)
      const dot = reference.reduce((sum, value, i) => sum + value * window[i], 0)
      return Math.abs(dot) / (rootMeanSquare(window) * rootMeanSquare(reference) * reference.length)
    })
    const match = findChirp(recording, reference, -240, sampleRate)
    const peak = Math.max(...scores)
    expect(match?.correlation).toBeCloseTo(peak, 10)
    expect(match?.latencyFrames).toBe(scores.indexOf(peak) + 240)
    expect(match?.correlationFloor).toBeCloseTo(rootMeanSquare(new Float32Array(scores)), 6)
  })

  it('calculates RMS and detects sustained clipping', () => {
    expect(rootMeanSquare(new Float32Array([1, -1, 1, -1]))).toBe(1)
    expect(isClipping(new Float32Array([1, -1, 0.99, -0.99, 1]))).toBe(true)
    expect(isClipping(new Float32Array([1, -1, 0.4]))).toBe(false)
  })
})

describe('measurement confidence', () => {
  const match = (milliseconds: number, correlation: number): MatchResult => ({
    latencyFrames: Math.round((milliseconds / 1000) * sampleRate),
    correlation,
    peakAmplitude: 0.4,
  })

  it('classifies three close, clear runs as strong', () => {
    const summary = summarizeMeasurements(
      [match(42, 0.82), match(43, 0.77), match(41.5, 0.8)],
      sampleRate,
    )
    expect(summary.confidence).toBe('strong')
    expect(summary.latencyMs).toBeCloseTo(42, 1)
    expect(summary.acceptedRuns).toEqual([0, 1, 2])
  })

  it('enforces 3 ms and 8 ms timing limits even for very clear peaks', () => {
    const classify = (a: number, b: number, c: number) =>
      summarizeMeasurements([match(a, 1), match(b, 1), match(c, 1)], sampleRate).confidence
    expect(classify(41, 42, 44)).toBe('strong')
    expect(classify(41, 42, 44.1)).toBe('fair')
    expect(classify(41, 49, 80)).toBe('fair')
    expect(classify(41, 49.1, 80)).toBe('retry')
  })

  it('classifies weaker but consistent runs as fair', () => {
    const summary = summarizeMeasurements(
      [match(42, 0.09), match(50, 0.08), match(44, 0.09)],
      sampleRate,
    )
    expect(summary.confidence).toBe('fair')
    expect(summary.consistentRuns).toBe(3)
  })

  it('uses two agreeing runs when one reflection is an outlier', () => {
    const summary = summarizeMeasurements(
      [match(42, 0.14), match(43, 0.13), match(91, 0.2)],
      sampleRate,
    )
    expect(summary.confidence).toBe('fair')
    expect(summary.consistentRuns).toBe(2)
    expect(summary.latencyMs).toBeCloseTo(42.5, 1)
    expect(summary.acceptedRuns).toEqual([0, 1])
  })

  it('excludes the weak run even when it is closest to the median', () => {
    const summary = summarizeMeasurements(
      [match(42, 0.14), match(43, 0.02), match(46, 0.2)],
      sampleRate,
    )
    expect(summary.acceptedRuns).toEqual([0, 2])
    expect(summary.latencyMs).toBe(44)
    expect(summary.spreadMs).toBe(4)
  })

  it('rejects inconsistent or incomplete runs', () => {
    expect(
      summarizeMeasurements([match(30, 0.9), match(48, 0.91), match(70, 0.9)], sampleRate)
        .confidence,
    ).toBe('retry')
    expect(summarizeMeasurements([match(30, 0.9)], sampleRate).latencyMs).toBeNull()
  })

  it('still rejects noise-like correlation even when delays happen to agree', () => {
    const summary = summarizeMeasurements(
      [match(42, 0.04), match(43, 0.05), match(41, 0.03)],
      sampleRate,
    )
    expect(summary.confidence).toBe('retry')
    expect(summary.latencyMs).toBeNull()
    expect(summary.acceptedRuns).toEqual([])
  })

  it('rejects repeated colored noise with peaks above the absolute strong threshold', () => {
    const noise = new Float32Array(sampleRate * 0.65)
    let random = 41
    for (let i = 0; i < noise.length; i++) {
      random = (random * 16_807) % 2_147_483_647
      noise[i] = ((random / 2_147_483_647) * 2 - 1) * 0.01 + 0.9 * (noise[i - 1] ?? 0)
    }
    const peak = findChirp(noise, generateChirp(sampleRate), 0, sampleRate)
    if (!peak) throw new Error('Expected a complete search')
    expect(peak.correlation).toBeGreaterThan(0.1)
    expect(summarizeMeasurements([peak, peak, peak], sampleRate).confidence).toBe('retry')
  })
})
