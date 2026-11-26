import { describe, it, expect } from 'vitest'
import { getTimezoneOffsetMinutes, formatToLocalInput, parseLocalInTimezone } from './timezone'

describe('Timezone utilities', () => {
  describe('Asia/Kolkata (+05:30, no DST)', () => {
    it('calculates correct offset of +330 minutes', () => {
      const utcMs = Date.UTC(2026, 10, 26, 9, 30, 0) // 09:30 UTC
      expect(getTimezoneOffsetMinutes(utcMs, 'Asia/Kolkata')).toBe(330)
    })

    it('formats UTC instant to local datetime-local string', () => {
      const utcDate = new Date('2026-11-26T09:30:00.000Z')
      expect(formatToLocalInput(utcDate, 'Asia/Kolkata')).toBe('2026-11-26T15:00')
    })

    it('parses local string in Asia/Kolkata to UTC instant', () => {
      const result = parseLocalInTimezone('2026-11-26T15:00', 'Asia/Kolkata')
      expect(result.valid).toBe(true)
      expect(result.ambiguous).toBe(false)
      expect(result.iso).toBe('2026-11-26T09:30:00.000Z')
    })
  })

  describe('America/New_York during Daylight Saving Time (EDT, UTC-4)', () => {
    it('calculates correct offset of -240 minutes in July', () => {
      const utcMs = Date.UTC(2026, 6, 15, 16, 0, 0) // 16:00 UTC
      expect(getTimezoneOffsetMinutes(utcMs, 'America/New_York')).toBe(-240)
    })

    it('formats UTC instant to 12:00 EDT in July', () => {
      const utcDate = new Date('2026-07-15T16:00:00.000Z')
      expect(formatToLocalInput(utcDate, 'America/New_York')).toBe('2026-07-15T12:00')
    })

    it('parses local 12:00 EDT in July to 16:00 UTC', () => {
      const result = parseLocalInTimezone('2026-07-15T12:00', 'America/New_York')
      expect(result.valid).toBe(true)
      expect(result.iso).toBe('2026-07-15T16:00:00.000Z')
    })
  })

  describe('America/New_York during Standard Time (EST, UTC-5)', () => {
    it('calculates correct offset of -300 minutes in January', () => {
      const utcMs = Date.UTC(2026, 0, 15, 17, 0, 0) // 17:00 UTC
      expect(getTimezoneOffsetMinutes(utcMs, 'America/New_York')).toBe(-300)
    })

    it('formats UTC instant to 12:00 EST in January', () => {
      const utcDate = new Date('2026-01-15T17:00:00.000Z')
      expect(formatToLocalInput(utcDate, 'America/New_York')).toBe('2026-01-15T12:00')
    })

    it('parses local 12:00 EST in January to 17:00 UTC', () => {
      const result = parseLocalInTimezone('2026-01-15T12:00', 'America/New_York')
      expect(result.valid).toBe(true)
      expect(result.iso).toBe('2026-01-15T17:00:00.000Z')
    })
  })

  describe('Daylight saving transitions in America/New_York', () => {
    it('rejects nonexistent local times during spring forward gap (2026-03-08 02:30)', () => {
      const result = parseLocalInTimezone('2026-03-08T02:30', 'America/New_York')
      expect(result.valid).toBe(false)
      expect(result.error).toBe('nonexistent')
      expect(result.message).toContain('daylight saving time transition')
    })

    it('detects ambiguous local times during fall back overlap (2026-11-01 01:30)', () => {
      const result = parseLocalInTimezone('2026-11-01T01:30', 'America/New_York')
      expect(result.valid).toBe(true)
      expect(result.ambiguous).toBe(true)
      expect(result.candidates.length).toBe(2)
      // First occurrence is 05:30 UTC (EDT UTC-4), second is 06:30 UTC (EST UTC-5)
      expect(new Date(result.candidates[0]).toISOString()).toBe('2026-11-01T05:30:00.000Z')
      expect(new Date(result.candidates[1]).toISOString()).toBe('2026-11-01T06:30:00.000Z')
    })

    it('supports selecting the later ambiguous occurrence when requested', () => {
      const result = parseLocalInTimezone('2026-11-01T01:30', 'America/New_York', 1)
      expect(result.valid).toBe(true)
      expect(result.iso).toBe('2026-11-01T06:30:00.000Z')
    })
  })

  describe('Browser timezone independent of schedule timezone', () => {
    it('converts correctly regardless of browser local environment', () => {
      // Regardless of whatever timezone vitest / node is running in:
      const nyResult = parseLocalInTimezone('2026-08-20T10:00', 'America/New_York')
      expect(nyResult.iso).toBe('2026-08-20T14:00:00.000Z') // 10:00 EDT = 14:00 UTC

      const kolkataResult = parseLocalInTimezone('2026-08-20T10:00', 'Asia/Kolkata')
      expect(kolkataResult.iso).toBe('2026-08-20T04:30:00.000Z') // 10:00 IST = 04:30 UTC
    })
  })
})
