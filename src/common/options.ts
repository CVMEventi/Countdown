import {ContentAtReset, type Timers, type TimerSettings, type WindowSettings} from './config.ts'

/**
 * The settings a remote client may change, and how its text values are read.
 *
 * This is an allowlist: remote clients are not authenticated, so anything reaching the file system
 * (the end sound), other devices or the remotes themselves is deliberately left out.
 *
 * An option is named after its path in the timers sent to clients, so a client that sets
 * `show.clock` can read the current value from the same place.
 */

export const ALL_WINDOWS = 'all'
export const TOGGLE_VALUE = 'toggle'
export const NO_TIMER_VALUE = 'none'

export interface SettingsChange {
  // Dot path from the root of the settings
  key: string
  value: unknown
}

export type OptionErrorCode = 'unknown-timer' | 'unknown-window' | 'unknown-option' | 'invalid-value'

export type OptionResult =
  | {ok: true, changes: SettingsChange[]}
  | {ok: false, code: OptionErrorCode, message: string}

interface ParseContext {
  timerId: string
  timers: Timers
}

type ParsedValue = {value: unknown} | {error: string}

interface OptionType {
  toggles?: boolean
  parse(raw: string, context: ParseContext): ParsedValue
}

const booleanOption: OptionType = {
  toggles: true,
  parse(raw) {
    const value = raw.toLowerCase()
    if (['true', '1', 'on'].includes(value)) return {value: true}
    if (['false', '0', 'off'].includes(value)) return {value: false}
    return {error: `must be true, false or ${TOGGLE_VALUE}`}
  },
}

const positiveIntegerOption: OptionType = {
  parse(raw) {
    const value = Number(raw)
    if (!/^\d+$/.test(raw) || value < 1 || !Number.isSafeInteger(value)) return {error: 'must be a whole number above 0'}
    return {value}
  },
}

const contentAtResetOption: OptionType = {
  parse(raw) {
    const value = Object.values(ContentAtReset).find(content => content === raw.toUpperCase())
    if (!value) return {error: `must be one of ${Object.values(ContentAtReset).join(', ')}`}
    return {value}
  },
}

const followTimerOption: OptionType = {
  parse(raw, {timerId, timers}) {
    if (raw.toLowerCase() === NO_TIMER_VALUE) return {value: null}
    if (raw === timerId || !Object.keys(timers).includes(raw)) return {error: `must be the ID of another timer, or ${NO_TIMER_VALUE}`}
    return {value: raw}
  },
}

// The # is optional because it has to be escaped in a URL
const colorOption: OptionType = {
  parse(raw) {
    if (!/^#?[0-9a-f]{6}$/i.test(raw)) return {error: 'must be a color such as ff0000'}
    return {value: `#${raw.replace('#', '').toLowerCase()}`}
  },
}

// Stored with alpha, like the color picker does
const alphaColorOption: OptionType = {
  parse(raw) {
    if (!/^#?[0-9a-f]{6}([0-9a-f]{2})?$/i.test(raw)) return {error: 'must be a color such as ff0000 or ff000080'}
    return {value: `#${raw.replace('#', '').toLowerCase().padEnd(8, 'f')}`}
  },
}

interface OptionDefinition<Settings> {
  type: OptionType
  path: string
  read(settings: Settings): unknown
}

type ShowKey = keyof WindowSettings['show']
type ColorKey = Exclude<keyof WindowSettings['colors'], 'thresholds'>

function timerOption(key: keyof TimerSettings, type: OptionType): [string, OptionDefinition<TimerSettings>] {
  return [key, {type, path: key, read: timer => timer[key]}]
}

function windowOption(key: keyof WindowSettings, type: OptionType): [string, OptionDefinition<WindowSettings>] {
  return [key, {type, path: key, read: window => window[key]}]
}

function showOption(key: ShowKey): [string, OptionDefinition<WindowSettings>] {
  return [`show.${key}`, {type: booleanOption, path: `show.${key}`, read: window => window.show?.[key]}]
}

function colorsOption(key: ColorKey, type = colorOption): [string, OptionDefinition<WindowSettings>] {
  return [`colors.${key}`, {type, path: `colors.${key}`, read: window => window.colors?.[key]}]
}

// Clients never see the window geometry, so these two are not named after where they are stored
function boundsOption(key: 'hidden' | 'alwaysOnTop'): [string, OptionDefinition<WindowSettings>] {
  return [key, {type: booleanOption, path: `bounds.${key}`, read: window => window.bounds?.[key]}]
}

const TIMER_OPTIONS = new Map([
  timerOption('stopTimerAtZero', booleanOption),
  timerOption('setTimeLive', booleanOption),
  timerOption('timerDuration', positiveIntegerOption),
  timerOption('followTimer', followTimerOption),
])

const WINDOW_OPTIONS = new Map([
  boundsOption('hidden'),
  boundsOption('alwaysOnTop'),
  showOption('timer'),
  showOption('progress'),
  showOption('clock'),
  showOption('clockIcon'),
  showOption('secondsOnClock'),
  showOption('hours'),
  showOption('minusSignOnExtra'),
  windowOption('messageBoxFixedHeight', booleanOption),
  windowOption('pulseAtZero', booleanOption),
  windowOption('use12HourClock', booleanOption),
  windowOption('contentAtReset', contentAtResetOption),
  colorsOption('background', alphaColorOption),
  colorsOption('text'),
  colorsOption('progressBar'),
  colorsOption('progressBarTrack'),
  colorsOption('clock'),
  colorsOption('clockText'),
  colorsOption('resetBackground', alphaColorOption),
  colorsOption('resetText'),
  colorsOption('resetProgressBar'),
  colorsOption('resetClock'),
  colorsOption('resetClockText'),
  colorsOption('expiredBackground', alphaColorOption),
  colorsOption('expiredText'),
  colorsOption('expiredProgressBar'),
  colorsOption('expiredClock'),
  colorsOption('expiredClockText'),
])

export const TIMER_OPTION_NAMES = [...TIMER_OPTIONS.keys()]
export const WINDOW_OPTION_NAMES = [...WINDOW_OPTIONS.keys()]

function resolveChanges<Settings>(
  definition: OptionDefinition<Settings> | undefined,
  option: string,
  raw: string,
  targets: {path: string, settings: Settings}[],
  context: ParseContext,
): OptionResult {
  if (!definition) return {ok: false, code: 'unknown-option', message: `Unknown option ${option}`}

  let value: unknown
  if (definition.type.toggles && raw.toLowerCase() === TOGGLE_VALUE) {
    // Several windows always end up alike: one toggle of a mixed set turns the option on everywhere
    value = !targets.every(target => definition.read(target.settings))
  } else {
    const parsed = definition.type.parse(raw, context)
    if ('error' in parsed) return {ok: false, code: 'invalid-value', message: `${option} ${parsed.error}`}
    value = parsed.value
  }

  return {ok: true, changes: targets.map(target => ({key: `${target.path}.${definition.path}`, value}))}
}

export function resolveTimerOption(timers: Timers, timerId: string, option: string, raw: string): OptionResult {
  if (!Object.keys(timers).includes(timerId)) {
    return {ok: false, code: 'unknown-timer', message: `No timer ${timerId}`}
  }

  const targets = [{path: `timers.${timerId}`, settings: timers[timerId]}]
  return resolveChanges(TIMER_OPTIONS.get(option), option, raw, targets, {timerId, timers})
}

export function resolveWindowOption(timers: Timers, timerId: string, windowId: string, option: string, raw: string): OptionResult {
  if (!Object.keys(timers).includes(timerId)) {
    return {ok: false, code: 'unknown-timer', message: `No timer ${timerId}`}
  }

  const windows = timers[timerId].windows
  const windowIds = Object.keys(windows).filter(id => windowId === ALL_WINDOWS || id === windowId)
  if (windowIds.length === 0) {
    return {ok: false, code: 'unknown-window', message: `No window ${windowId}`}
  }

  const targets = windowIds.map(id => ({path: `timers.${timerId}.windows.${id}`, settings: windows[id]}))
  return resolveChanges(WINDOW_OPTIONS.get(option), option, raw, targets, {timerId, timers})
}
