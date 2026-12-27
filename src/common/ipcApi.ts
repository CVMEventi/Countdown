import type {Display, IpcRendererEvent} from 'electron'
import type {CountdownSettings, WindowBounds, WindowSettings} from './config.ts'
import type {IpcGetWindowSettingsArgs, IpcTimerCommand} from './IpcInterfaces.ts'
import type {AnyWebSocketUpdate, MessageUpdate, TimerEngineUpdate, TimerSnapshot} from './TimerInterfaces.ts'
import type {GlobalShortcutStatus} from './shortcutStatus.ts'
import type {SettingsChange} from './options.ts'
import type {PlaybackProviderStatus} from './playback.ts'
import type {WebRtcClient, WebRtcConnectionState, WebRtcSession, WebRtcStatus} from './webrtcStatus.ts'

// What the preload exposes to the renderer as `window.api` and `window.webrtcHost`. The preload
// implements these interfaces, and types/index.d.ts declares the globals with them, so the two
// sides cannot drift apart.

type Listener<Args extends unknown[]> = (callback: (event: IpcRendererEvent, ...args: Args) => void) => void

export interface WebServerStatus {
  port: number | string | null
  isRunning: boolean
  lastError: string | null
}

export type WebServerCommand = 'start' | 'stop'

export interface NetworkAddress {
  interface: string
  address: string
}

export type WebRtcAudioPayload =
  | {revision: string, mimeType: string, size: number, data: string}
  | {reason: 'none' | 'unchanged' | 'unreadable'}

export interface CountdownApi {
  canStartAtLogin(): Promise<boolean>
  getGlobalShortcutStatus(): Promise<GlobalShortcutStatus>
  /** Returns a function that removes the listener. */
  onGlobalShortcutStatus(callback: (status: GlobalShortcutStatus) => void): () => void
  windowReady(): void
  onWindowVisibility: Listener<[visible: boolean]>
  /**
   * Reads the settings, or the value at a dot path such as `timers.<id>`. The value is whatever
   * is stored there, so a caller reading a path names its type.
   */
  getSettings<T = CountdownSettings>(key?: string | null): Promise<T>
  /** Writes the whole settings object (key `null`) or the value at a dot path; resolves to the new settings. */
  setSettings(key: string | null, value: unknown): Promise<CountdownSettings>
  getWindowSettings(args: IpcGetWindowSettingsArgs): Promise<WindowSettings>
  command(command: IpcTimerCommand): Promise<void>
  onUpdate: Listener<[timerId: string, update: TimerEngineUpdate]>
  onMessage: Listener<[message: MessageUpdate]>
  onSettingsUpdated: Listener<[settings: WindowSettings]>
  onWebserverUpdate: Listener<[status: WebServerStatus]>
  windowUpdated(timerId: string, windowId: string): void
  currentTimerSet(currentTimerId: string): void
  settingsUpdated(): void
  onAudioPlay: Listener<[timerId: string, audioFile: string, mimeType: string, deviceId: string | null]>
  onAudioStop: Listener<[timerId: string]>
  onAudioState: Listener<[playingTimerIds: string[]]>
  audioEnded(timerId: string): void
  isServerRunning(): Promise<WebServerStatus>
  /** Resolves to whether the server is running afterwards. */
  manageServer(command: WebServerCommand, port?: number): Promise<boolean>
  getScreens(): Promise<Display[]>
  getNetworkAddresses(): Promise<NetworkAddress[]>
  onScreensUpdated: Listener<[]>
  /** Resolves to null when the dialog is cancelled. */
  selectAudioFile(): Promise<string | null>
  /** Settings changed outside the main window, e.g. by a remote client. They are already saved. */
  onSettingsChanged: Listener<[changes: SettingsChange[]]>
  onWindowBoundsUpdated: Listener<[timerId: string, windowId: string, bounds: WindowBounds]>
  webrtcStatus(): Promise<WebRtcStatus | null>
  webrtcRotateCode(): Promise<WebRtcStatus | null>
  webrtcRevoke(clientId: string): Promise<void>
  onWebrtcUpdate: Listener<[status: WebRtcStatus]>
  playbackStatus(): Promise<PlaybackProviderStatus[]>
  onPlaybackUpdate: Listener<[statuses: PlaybackProviderStatus[]]>
}

export interface WebRtcHostApi {
  onSession: Listener<[session: WebRtcSession]>
  onBroadcast: Listener<[update: AnyWebSocketUpdate]>
  onRevoke: Listener<[clientId: string]>
  reportStatus(state: WebRtcConnectionState, lastError: string | null): void
  reportClients(clients: WebRtcClient[]): void
  sendCommand(command: unknown): Promise<{ok: boolean, error?: string}>
  getSnapshot(): Promise<TimerSnapshot | null>
  getSession(): Promise<WebRtcSession | null>
  requestApproval(clientId: string, name: string): Promise<boolean>
  getAudio(timerId: string, haveRevision: string | null): Promise<WebRtcAudioPayload | null>
}
