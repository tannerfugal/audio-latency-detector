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
  })
})
