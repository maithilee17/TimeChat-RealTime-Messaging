/**
 * Timezone utility functions using standard browser Intl.DateTimeFormat API.
 * No external dependencies required.
 */

/**
 * Calculates the exact timezone offset in minutes (local - UTC) for a given UTC timestamp in an IANA timezone.
 * Example: +330 for Asia/Kolkata, -240 for America/New_York (EDT), -300 for America/New_York (EST).
 */
export function getTimezoneOffsetMinutes(utcTimestampMs, timeZone) {
  const date = new Date(utcTimestampMs)
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false,
    hourCycle: 'h23'
  })
  const parts = formatter.formatToParts(date)
  const get = type => parseInt(parts.find(p => p.type === type)?.value, 10)

  const year = get('year')
  const month = get('month')
  const day = get('day')
  const hour = get('hour')
  const minute = get('minute')
  const second = get('second')

  const localAsUtc = Date.UTC(year, month - 1, day, hour, minute, second)
  return Math.round((localAsUtc - utcTimestampMs) / 60000)
}

/**
 * Formats a Date / UTC timestamp string into a local datetime-local string (YYYY-MM-DDTHH:mm)
 * according to the target IANA timezone.
 */
export function formatToLocalInput(dateOrIso, timeZone) {
  const d = dateOrIso instanceof Date ? dateOrIso : new Date(dateOrIso)
  if (isNaN(d.getTime())) return ''

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    hourCycle: 'h23'
  })
  const parts = formatter.formatToParts(d)
  const get = type => parts.find(p => p.type === type)?.value

  const year = get('year')
  const month = get('month')
  const day = get('day')
  const hour = get('hour')
  const minute = get('minute')

  return `${year}-${month}-${day}T${hour}:${minute}`
}

/**
 * Parses a local datetime string (YYYY-MM-DDTHH:mm) in a target IANA timezone into a UTC Date.
 * Handles daylight saving transitions:
 * - Rejects nonexistent local times (spring forward gap) with { valid: false, error: 'nonexistent', ... }
 * - Detects ambiguous local times (fall back overlap) with { valid: true, ambiguous: true, ... }
 *   and applies a deterministic default (the earlier occurrence / daylight instant).
 */
export function parseLocalInTimezone(localString, timeZone, preferredAmbiguousIndex = 0) {
  if (!localString || !timeZone) {
    return { valid: false, error: 'invalid_input', message: 'Date and timezone are required.' }
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(localString)
  if (!match) {
    return {
      valid: false,
      error: 'invalid_format',
      message: 'Invalid datetime format. Expected YYYY-MM-DDTHH:mm.'
    }
  }

  const year = parseInt(match[1], 10)
  const month = parseInt(match[2], 10)
  const day = parseInt(match[3], 10)
  const hour = parseInt(match[4], 10)
  const minute = parseInt(match[5], 10)

  // Treat as nominal UTC to sample candidate offsets
  const nominalUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0)

  // Sample offsets in a 24-hour window around nominal time to discover DST transitions
  const offsets = new Set()
  offsets.add(getTimezoneOffsetMinutes(nominalUtcMs, timeZone))
  offsets.add(getTimezoneOffsetMinutes(nominalUtcMs - 12 * 3600000, timeZone))
  offsets.add(getTimezoneOffsetMinutes(nominalUtcMs + 12 * 3600000, timeZone))
  offsets.add(getTimezoneOffsetMinutes(nominalUtcMs - 24 * 3600000, timeZone))
  offsets.add(getTimezoneOffsetMinutes(nominalUtcMs + 24 * 3600000, timeZone))

  const validCandidates = []
  for (const offset of offsets) {
    const candidateUtcMs = nominalUtcMs - offset * 60000
    if (formatToLocalInput(new Date(candidateUtcMs), timeZone) === localString) {
      if (!validCandidates.includes(candidateUtcMs)) {
        validCandidates.push(candidateUtcMs)
      }
    }
  }

  validCandidates.sort((a, b) => a - b)

  // Nonexistent local time (gap during spring forward)
  if (validCandidates.length === 0) {
    return {
      valid: false,
      error: 'nonexistent',
      message:
        'The selected local time does not exist in this timezone due to a daylight saving time transition (clock jumped forward).'
    }
  }

  // Ambiguous local time (overlap during fall back)
  if (validCandidates.length > 1) {
    const chosenIndex =
      preferredAmbiguousIndex >= 0 && preferredAmbiguousIndex < validCandidates.length
        ? preferredAmbiguousIndex
        : 0
    const chosenMs = validCandidates[chosenIndex]
    return {
      valid: true,
      ambiguous: true,
      utcMs: chosenMs,
      candidates: validCandidates,
      iso: new Date(chosenMs).toISOString(),
      message:
        'This time occurs twice due to a daylight saving time transition (clock set back). Using earlier occurrence by default.'
    }
  }

  // Normal unique time
  const chosenMs = validCandidates[0]
  return {
    valid: true,
    ambiguous: false,
    utcMs: chosenMs,
    iso: new Date(chosenMs).toISOString()
  }
}
