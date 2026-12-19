/**
 * The contract between a playback system (vMix, Millumin, Mitti, QLab, ...) and the timers.
 *
 * A *provider* is a kind of system Countdown can speak to. A *source* is one configured instance
 * of a provider: a machine, or a single layer on a machine. Timers follow a source, so one vMix
 * rig and two Millumin layers can drive three different timers at once.
 *
 * Lives in common because the renderer builds its settings UI from the provider list, and because
 * config.ts must stay free of main process imports. Types and plain data only: no electron, no
 * node, no transport code.
 */

/** What a provider reports about the item currently playing. Times are whole seconds. */
export interface PlaybackState {
  // Identity of the playing item, so a change of clip is detectable even at the same remaining time
  clipId: string | null
  title: string | null
  remainingSeconds: number
  totalSeconds: number
  isRunning: boolean
  isLooping: boolean
  // Provider specific details about the item, keyed as the provider's mediaFields declare
  media?: PlaybackMedia
}

export type PlaybackMedia = Record<string, string | number | null>

export interface PlaybackMediaField {
  key: string
  label: string
}

export interface PlaybackProviderStatus {
  // The source id, not the provider id: two sources of the same kind report separately
  id: string
  enabled: boolean
  connected: boolean
  lastError: string | null
  activeTitle: string | null
}

export type PlaybackProviderConfig = { enabled: boolean } & Record<string, unknown>

/** One configured instance of a provider. Keyed by a ULID, as timers and windows are. */
export interface PlaybackSource {
  name: string
  provider: string
  config: PlaybackProviderConfig
}

export interface PlaybackSettings {
  [sourceId: string]: PlaybackSource
}

export interface PlaybackProviderMeta {
  id: string
  displayName: string
  defaultConfig: PlaybackProviderConfig
  // A state not refreshed within this window is dropped, which is what lets one rule cover both a
  // poller falling silent and a push source going quiet
  staleAfterMs: number
  // Template variables this provider fills in PlaybackState.media
  mediaFields: PlaybackMediaField[]
}

export const VMIX_PROVIDER_ID = 'vmix'

export interface VMixProviderConfig extends PlaybackProviderConfig {
  host: string
  port: number
  username: string
  password: string
  pollInterval: number
  followLooping: boolean
  // Empty follows whatever is on Program; an input number or title pins this source to one input
  input: string
}

export const DEFAULT_VMIX_CONFIG: VMixProviderConfig = {
  enabled: true,
  host: '127.0.0.1',
  port: 8088,
  username: '',
  password: '',
  pollInterval: 250,
  followLooping: false,
  input: '',
}

export const VMIX_PROVIDER_META: PlaybackProviderMeta = {
  id: VMIX_PROVIDER_ID,
  displayName: 'vMix',
  defaultConfig: DEFAULT_VMIX_CONFIG,
  staleAfterMs: 1000,
  mediaFields: [
    {key: 'input_number', label: 'Input number'},
    {key: 'input_type', label: 'Input type'},
    {key: 'input_key', label: 'Input key'},
  ],
}

export const MILLUMIN_PROVIDER_ID = 'millumin'

export interface MilluminProviderConfig extends PlaybackProviderConfig {
  // Millumin pushes to us, so this is the port we listen on: set it as the feedback target in
  // Millumin's Device manager (CMD+K, OSC tab, "API feedback"). Sources sharing a port share one
  // socket, so several layers of one Millumin machine need no extra setup on the Millumin side.
  port: number
  // Empty follows whichever layer is playing; a name pins this source to one layer
  layer: string
  // A playing layer must keep sending media/time. Silence this long means Millumin went away.
  playingTimeout: number
  // Logs every OSC packet to the console. Off by default: media/time arrives many times a second.
  logMessages: boolean
}

export const DEFAULT_MILLUMIN_CONFIG: MilluminProviderConfig = {
  enabled: true,
  // Not 5000: that is Millumin's own OSC input port, which clashes when both run on one machine
  port: 5001,
  layer: '',
  playingTimeout: 2000,
  logMessages: false,
}

export const MILLUMIN_PROVIDER_META: PlaybackProviderMeta = {
  id: MILLUMIN_PROVIDER_ID,
  displayName: 'Millumin',
  defaultConfig: DEFAULT_MILLUMIN_CONFIG,
  staleAfterMs: 1000,
  mediaFields: [
    {key: 'layer', label: 'Layer'},
    {key: 'media_name', label: 'Media name'},
  ],
}

export const QLAB_PROVIDER_ID = 'qlab'

export interface QLabProviderConfig extends PlaybackProviderConfig {
  host: string
  port: number
  // We ask from this local port so replies land here, whether QLab answers the sender's port or
  // its documented default of 53001
  replyPort: number
  // Blank asks every workspace listening; a workspace id or name targets one
  workspace: string
  passcode: string
  // Empty follows whichever cue is running; a cue number, name or id pins this source to one
  cue: string
  pollInterval: number
}

export const DEFAULT_QLAB_CONFIG: QLabProviderConfig = {
  enabled: true,
  host: '127.0.0.1',
  port: 53000,
  replyPort: 53001,
  workspace: '',
  passcode: '',
  cue: '',
  pollInterval: 500,
}

export const QLAB_PROVIDER_META: PlaybackProviderMeta = {
  id: QLAB_PROVIDER_ID,
  displayName: 'QLab',
  defaultConfig: DEFAULT_QLAB_CONFIG,
  staleAfterMs: 2000,
  mediaFields: [
    {key: 'cue_number', label: 'Cue number'},
    {key: 'cue_name', label: 'Cue name'},
    {key: 'cue_type', label: 'Cue type'},
  ],
}

export const OSCPOINT_PROVIDER_ID = 'oscpoint'

export interface OscPointProviderConfig extends PlaybackProviderConfig {
  // OSCPoint pushes to us: set this machine and port as the remote host in PowerPoint's OSCPoint
  // ribbon tab. One add-in reports one deck, so a second presentation machine is a second source.
  port: number
  // Media messages repeat every 500ms while playing. Silence this long means OSCPoint went away.
  playingTimeout: number
  logMessages: boolean
}

export const DEFAULT_OSCPOINT_CONFIG: OscPointProviderConfig = {
  enabled: true,
  // OSCPoint's own default feedback port
  port: 35550,
  playingTimeout: 2000,
  logMessages: false,
}

export const OSCPOINT_PROVIDER_META: PlaybackProviderMeta = {
  id: OSCPOINT_PROVIDER_ID,
  displayName: 'OSCPoint',
  defaultConfig: DEFAULT_OSCPOINT_CONFIG,
  staleAfterMs: 1000,
  mediaFields: [
    {key: 'presentation', label: 'Presentation'},
    {key: 'slide', label: 'Slide number'},
  ],
}

export const GRANDSHOW_PROVIDER_ID = 'grandshow'

export interface GrandShowProviderConfig extends PlaybackProviderConfig {
  host: string
  // GrandShow's central control port. Replies come back to whichever local port asked, so there
  // is no reply port to configure.
  port: number
  // Empty follows whichever node is playing; "2" pins a window row, "1,3" or "R1C3" one node
  node: string
  pollInterval: number
}

export const DEFAULT_GRANDSHOW_CONFIG: GrandShowProviderConfig = {
  enabled: true,
  host: '127.0.0.1',
  port: 30303,
  node: '',
  pollInterval: 250,
}

export const GRANDSHOW_PROVIDER_META: PlaybackProviderMeta = {
  id: GRANDSHOW_PROVIDER_ID,
  displayName: 'GrandShow',
  defaultConfig: DEFAULT_GRANDSHOW_CONFIG,
  staleAfterMs: 1000,
  mediaFields: [
    {key: 'row', label: 'Row'},
    {key: 'col', label: 'Column'},
    {key: 'node_id', label: 'Node id'},
  ],
}

export const LUMINA_PROVIDER_ID = 'lumina'

/** What a Lumina source mirrors: the cue list, the board, one board layer or one timeline. */
export type LuminaFollow = 'cue' | 'board' | 'layer' | 'timeline'

export interface LuminaProviderConfig extends PlaybackProviderConfig {
  // Lumina's OSC port. Countdown subscribes there (/lumina/feedback/subscribe), so Lumina needs no
  // setup. Blank host: subscribe to nothing and only listen, for a feedback target set in Lumina.
  host: string
  port: number
  // The local port the feedback arrives on. Sources sharing it share one socket and one subscription.
  listenPort: number
  follow: LuminaFollow
  // cue: blank follows the content cue playing (a fade or wait fired after it does not take over),
  // a cue number pins one. layer: a layer's number from 1, its name, or layer:N counted from 0.
  // timeline: its number from 1 or its name. Unused for the board.
  target: string
  // Lumina resends what plays or is paused about once a second, so silence this long means it is gone
  timeout: number
  logMessages: boolean
}

export const DEFAULT_LUMINA_CONFIG: LuminaProviderConfig = {
  enabled: true,
  host: '127.0.0.1',
  port: 53100,
  // Not 53100: that is Lumina's own OSC input, which clashes when both run on one machine
  listenPort: 53101,
  follow: 'cue',
  target: '',
  timeout: 2500,
  logMessages: false,
}

export const LUMINA_PROVIDER_META: PlaybackProviderMeta = {
  id: LUMINA_PROVIDER_ID,
  displayName: 'Lumina',
  defaultConfig: DEFAULT_LUMINA_CONFIG,
  staleAfterMs: 1000,
  mediaFields: [
    {key: 'cue_number', label: 'Cue number'},
    {key: 'cue_name', label: 'Cue name'},
    {key: 'clip', label: 'Clip name'},
    {key: 'column', label: 'Board column'},
    {key: 'layer', label: 'Layer'},
    {key: 'timeline', label: 'Timeline'},
  ],
}

// Adding a provider means adding its meta here, a factory in main/Playback/providers, and a
// settings component in the renderer. Nothing else in the app needs to know about it.
export const PLAYBACK_PROVIDERS: PlaybackProviderMeta[] = [
  VMIX_PROVIDER_META,
  MILLUMIN_PROVIDER_META,
  QLAB_PROVIDER_META,
  OSCPOINT_PROVIDER_META,
  GRANDSHOW_PROVIDER_META,
  LUMINA_PROVIDER_META,
]

export function playbackProviderMeta(id: string): PlaybackProviderMeta | null {
  return PLAYBACK_PROVIDERS.find(provider => provider.id === id) ?? null
}

// Sources are added by hand, so a fresh install has none
export const DEFAULT_PLAYBACK_SETTINGS: PlaybackSettings = {}

/** Fills in the defaults for keys a stored source predates. */
export function resolveSourceConfig(source: PlaybackSource | undefined): PlaybackProviderConfig {
  const meta = source ? playbackProviderMeta(source.provider) : null
  if (!meta) return {enabled: false}
  return {...meta.defaultConfig, ...(source?.config ?? {})}
}

export function playbackSourceLabel(sourceId: string, settings: PlaybackSettings | undefined): string {
  const source = settings?.[sourceId]
  if (!source) return sourceId
  if (source.name) return source.name
  return playbackProviderMeta(source.provider)?.displayName ?? source.provider
}

/** A name for a newly added source, unique enough to tell two of a kind apart at a glance. */
export function defaultSourceName(providerId: string, settings: PlaybackSettings | undefined): string {
  const displayName = playbackProviderMeta(providerId)?.displayName ?? providerId
  const sameKind = Object.values(settings ?? {}).filter(source => source.provider === providerId).length
  return sameKind === 0 ? displayName : `${displayName} ${sameKind + 1}`
}

export function playbackStateEquals(a: PlaybackState | null, b: PlaybackState | null): boolean {
  if (a === null || b === null) return a === b
  return a.clipId === b.clipId
    && a.remainingSeconds === b.remainingSeconds
    && a.totalSeconds === b.totalSeconds
    && a.isRunning === b.isRunning
    && a.title === b.title
    && playbackMediaEquals(a.media ?? null, b.media ?? null)
}

export function playbackMediaEquals(a: PlaybackMedia | null, b: PlaybackMedia | null): boolean {
  if (a === null || b === null) return a === b
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  return keys.every(key => a[key] === b[key])
}
