export type UnitSystem = 'imperial' | 'metric'

/** Round a length to 0.1 unit - the precision drags commit and pieces save at. */
export function roundLength(value: number): number {
  return Math.round(value * 10) / 10
}

const CM_PER_INCH = 2.54

/** Catalog and saved-piece sizes are in inches; convert to a project's world unit. */
export function fromInches(inches: number, units: UnitSystem): number {
  return units === 'metric' ? roundLength(inches * CM_PER_INCH) : inches
}

export function toInches(value: number, units: UnitSystem): number {
  return units === 'metric' ? value / CM_PER_INCH : value
}

/** One decimal, dropping a trailing .0. */
function tenths(n: number): string {
  return n.toFixed(1).replace(/\.0$/, '')
}

export function formatLength(value: number, units: UnitSystem): string {
  if (units === 'metric') {
    if (value >= 100) return `${(value / 100).toFixed(2)} m`
    return `${tenths(value)} cm`
  }
  const feet = Math.floor(value / 12)
  const inches = roundLength(value % 12)
  if (inches === 12) return `${feet + 1}'`
  if (feet === 0) return `${tenths(inches)}"`
  if (inches === 0) return `${feet}'`
  return `${feet}' ${tenths(inches)}"`
}

export type ParseLengthResult =
  | { ok: true; value: number }
  | { ok: false; error: string }

function parseNumberOrFraction(tok: string): number {
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(tok)
  if (mixed) {
    const whole = Number(mixed[1])
    const n = Number(mixed[2])
    const d = Number(mixed[3])
    return d === 0 ? NaN : whole + n / d
  }
  const fraction = /^(\d+)\/(\d+)$/.exec(tok)
  if (fraction) {
    const n = Number(fraction[1])
    const d = Number(fraction[2])
    return d === 0 ? NaN : n / d
  }
  return Number(tok)
}

function feetInches(feet: number, inches: number): number {
  return feet * 12 + inches
}

const NUM = String.raw`\d+(?:\.\d+)?(?:\s+\d+\/\d+)?|\d+\/\d+`
const FT = String.raw`(?:'|feet|ft)`
const IN = String.raw`(?:"|inches|inch|in)`

const RE_DASH = new RegExp(String.raw`^(\d+)\s*-\s*(\d+(?:\.\d+)?)$`)
const RE_FEET_INCHES = new RegExp(String.raw`^(${NUM})\s*${FT}\s*(?:(${NUM})\s*${IN}?)?$`, 'i')
const RE_INCHES_ONLY = new RegExp(String.raw`^(${NUM})\s*${IN}$`, 'i')
const RE_BARE = new RegExp(String.raw`^(${NUM})$`)

const RE_METERS = /^(\d+(?:\.\d+)?)\s*m$/i
const RE_CM = /^(\d+(?:\.\d+)?)\s*cm$/i
const RE_METRIC_BARE = /^(\d+(?:\.\d+)?)$/

/**
 * Parses a flexible length string into a number in the given unit system's
 * world unit (inches for imperial, cm for metric) - matching the contract
 * of formatLength/distance() elsewhere in this codebase.
 */
export function parseLength(
  raw: string,
  units: UnitSystem,
  options: { requireNonZero?: boolean } = {},
): ParseLengthResult {
  const requireNonZero = options.requireNonZero ?? true
  const s = raw.trim()
  if (s === '') return { ok: false, error: 'Enter a length.' }

  const finish = (value: number): ParseLengthResult => {
    if (!Number.isFinite(value)) return { ok: false, error: `"${raw}" is not a valid length.` }
    if (value < 0) return { ok: false, error: 'Length cannot be negative.' }
    if (value === 0 && requireNonZero) return { ok: false, error: 'Length must be greater than zero.' }
    return { ok: true, value }
  }

  if (units === 'metric') {
    let m = RE_METERS.exec(s)
    if (m) return finish(Number(m[1]) * 100)
    m = RE_CM.exec(s)
    if (m) return finish(Number(m[1]))
    m = RE_METRIC_BARE.exec(s)
    if (m) return finish(Number(m[1]))
    return { ok: false, error: `"${s}" is not a valid metric length (try "320", "45cm", or "6.5m").` }
  }

  let m = RE_DASH.exec(s)
  if (m) return finish(feetInches(Number(m[1]), Number(m[2])))

  m = RE_FEET_INCHES.exec(s)
  if (m) {
    const feet = parseNumberOrFraction(m[1])
    const inches = m[2] !== undefined ? parseNumberOrFraction(m[2]) : 0
    if (Number.isFinite(feet) && Number.isFinite(inches)) return finish(feetInches(feet, inches))
  }

  m = RE_INCHES_ONLY.exec(s)
  if (m) {
    const inches = parseNumberOrFraction(m[1])
    if (Number.isFinite(inches)) return finish(inches)
  }

  m = RE_BARE.exec(s)
  if (m) {
    const inches = parseNumberOrFraction(m[1])
    if (Number.isFinite(inches)) return finish(inches)
  }

  return { ok: false, error: `"${s}" is not a valid length (try 6", 7'3", or 72).` }
}

/**
 * Formats an area given in world units^2 (in^2 for imperial, cm^2 for
 * metric — same convention as the rest of the app) as a human-readable
 * string in the active unit system's area unit (ft^2 or m^2).
 */
export function formatArea(value: number, units: UnitSystem): string {
  if (units === 'metric') {
    const sqm = value / 10000 // cm^2 -> m^2
    return `${sqm.toFixed(1)} m²`
  }
  const sqft = value / 144 // in^2 -> ft^2
  return `${sqft.toFixed(1)} ft²`
}
