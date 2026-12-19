import type {LuminaFollow, PlaybackState} from "@common/playback.ts";

/**
 * Lumina's OSC feedback, with no socket in sight so it stays unit testable.
 *
 * Lumina reports its show as a flat set of keys, each sent as `/lumina/{key}` (see REMOTE.md in
 * Lumina): only changes, everything every 5 s, and what plays or is paused about once a second
 * whether it changed or not. Anything with a length reports `{prefix}/elapsed`, `/duration`,
 * `/remaining` and `/progress`; a time that stops is sent once more as -1.
 *
 * What this reads, per thing followed:
 *   cue list, any cue  cue/playing [number, name], cue/playing/{timing}, cue/playing/paused
 *   cue list, one cue  cue/{number}/{timing}, cue/{number}/name, cue/{number}/state
 *   board              board/{timing}, board/clip, board/paused, board/current [index, name]
 *   one layer          layer/{n or name}/{timing}, …/clip, …/paused, …/column [index, name]
 *   one timeline       timeline/{n or name}/{timing}, …/state
 */

const PREFIX = '/lumina/'

export interface LuminaValue {
  args: unknown[]
  at: number
}

export interface LuminaStateOptions {
  follow: LuminaFollow
  target: string
  timeoutMs: number
}

/** A key part from a name, as Lumina makes it: "Main screen" → "Main_screen". */
export function luminaKeyPart(name: string): string {
  return Array.from(name).map(c => (/[\p{L}\p{N}]/u.test(c) || c === '-' || c === '.' ? c : '_')).join('')
}

/** The key without `/lumina/`, or null for an address that is not Lumina feedback. */
export function luminaKey(address: string): string | null {
  if (!address.startsWith(PREFIX)) return null
  const key = address.slice(PREFIX.length)
  return key.length > 0 ? key : null
}

/** Where the followed thing's keys live, or null when the settings name nothing to follow. */
export function luminaPrefix(follow: LuminaFollow, target: string): string | null {
  const wanted = target.trim()
  switch (follow) {
    case 'cue':
      return wanted ? `cue/${luminaKeyPart(wanted)}` : 'cue/playing'
    case 'board':
      return 'board'
    case 'layer':
      if (!wanted) return null
      // Millumin's form, counted from 0, is a key of its own rather than a layer/ part
      return /^layer:\d+$/.test(wanted) ? wanted : `layer/${luminaKeyPart(wanted)}`
    case 'timeline':
      return wanted ? `timeline/${luminaKeyPart(wanted)}` : null
    default:
      return null
  }
}

function toNumber(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : NaN
}

function toText(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

interface Playing {
  // What changes when something else starts: a cue's number and name, a clip's name
  identity: string
  title: string | null
  elapsed: number
  duration: number
  remaining: number
  paused: boolean
  media: Record<string, string | number | null>
}

export class LuminaTracker {
  private _values = new Map<string, LuminaValue>()
  private _lastPacketAt = 0
  // Restarting the same clip keeps its name, so a jump back in time also counts as a new item
  private _generation = 0
  private _lastIdentity: string | null = null
  private _lastElapsed = 0

  get lastPacketAt() {
    return this._lastPacketAt
  }

  clear() {
    this._values.clear()
    this._lastIdentity = null
    this._lastElapsed = 0
  }

  /** Every key heard, for logging when nothing is being mirrored. */
  snapshot(): Record<string, unknown[]> {
    return Object.fromEntries(Array.from(this._values.entries()).map(([key, value]) => [key, value.args]))
  }

  handleMessage(address: string, args: unknown[], now: number) {
    const key = luminaKey(address)
    if (!key) return
    this._lastPacketAt = now
    this._values.set(key, {args, at: now})
  }

  state(now: number, options: LuminaStateOptions): PlaybackState | null {
    const prefix = luminaPrefix(options.follow, options.target)
    if (!prefix) return null

    const playing = this._read(prefix, now, options)
    if (!playing) {
      this._lastIdentity = null
      return null
    }

    if (playing.identity !== this._lastIdentity || playing.elapsed < this._lastElapsed - 1) {
      this._generation += 1
    }
    this._lastIdentity = playing.identity
    this._lastElapsed = playing.elapsed

    return {
      clipId: `${prefix}|${playing.identity}|${this._generation}`,
      title: playing.title,
      remainingSeconds: Math.ceil(playing.remaining),
      totalSeconds: Math.round(playing.duration),
      isRunning: !playing.paused,
      isLooping: false,
      media: playing.media,
    }
  }

  private _fresh(key: string, now: number, timeoutMs: number): unknown[] | null {
    const value = this._values.get(key)
    if (!value || now - value.at > timeoutMs) return null
    return value.args
  }

  private _arg(key: string, index = 0): unknown {
    return this._values.get(key)?.args[index]
  }

  private _read(prefix: string, now: number, options: LuminaStateOptions): Playing | null {
    // Lumina resends the timing of what plays, paused or not, so stale timing means it went away
    const elapsedArgs = this._fresh(`${prefix}/elapsed`, now, options.timeoutMs)
    if (!elapsedArgs) return null

    const elapsed = toNumber(elapsedArgs[0])
    const duration = toNumber(this._arg(`${prefix}/duration`))
    // -1 marks something without a length (a still, a generator, an open-ended cue): no countdown
    if (!Number.isFinite(elapsed) || !(duration > 0)) return null

    const reported = toNumber(this._arg(`${prefix}/remaining`))
    // A time that stopped is sent once as -1, which is the quickest word that it ended
    if (reported < 0) return null
    // During a pre-wait the elapsed time counts below 0, which would put more than the whole left
    const remaining = Math.min(duration, Number.isFinite(reported) ? reported : duration - elapsed)
    if (remaining <= 0) return null

    const base = {elapsed, duration, remaining}

    switch (options.follow) {
      case 'cue': {
        const pinned = prefix !== 'cue/playing'
        const number = pinned ? options.target.trim() : toText(this._arg('cue/playing', 0))
        const name = pinned ? toText(this._arg(`${prefix}/name`)) : toText(this._arg('cue/playing', 1))
        const paused = pinned
          ? this._arg(`${prefix}/state`) === 'paused'
          : toNumber(this._arg('cue/playing/paused')) === 1
        if (!pinned && !number && !name) return null
        return {
          ...base,
          identity: `${number}:${name}`,
          title: name || (number ? `Cue ${number}` : null),
          paused,
          media: {cue_number: number, cue_name: name},
        }
      }
      case 'board': {
        const clip = toText(this._arg('board/clip'))
        return {
          ...base,
          identity: `${toText(this._arg('board/current', 1))}:${clip}`,
          title: clip || null,
          paused: toNumber(this._arg('board/paused')) === 1,
          media: {clip, column: toText(this._arg('board/current', 1))},
        }
      }
      case 'layer': {
        const clip = toText(this._arg(`${prefix}/clip`))
        const column = toText(this._arg(`${prefix}/column`, 1))
        return {
          ...base,
          identity: `${column}:${clip}`,
          title: clip || null,
          paused: toNumber(this._arg(`${prefix}/paused`)) === 1,
          media: {clip, column, layer: options.target.trim()},
        }
      }
      case 'timeline': {
        const timeline = options.target.trim()
        return {
          ...base,
          identity: timeline,
          title: /^\d+$/.test(timeline) ? `Timeline ${timeline}` : timeline,
          paused: this._arg(`${prefix}/state`) === 'paused',
          media: {timeline},
        }
      }
      default:
        return null
    }
  }
}
