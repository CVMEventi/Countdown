import { contextBridge, ipcRenderer, clipboard } from 'electron'
import type {GlobalShortcutStatus} from '../common/shortcutStatus.ts'
import type {CountdownApi, WebRtcHostApi} from '../common/ipcApi.ts'

// Registers a renderer callback for a main-to-renderer channel. The callback gets the IPC event
// first, then the channel's arguments, as ipcRenderer delivers them.
function listen<Args extends unknown[]>(channel: string) {
  return (callback: (event: Electron.IpcRendererEvent, ...args: Args) => void): void => {
    ipcRenderer.on(channel, callback as (event: Electron.IpcRendererEvent, ...args: unknown[]) => void)
  }
}

const api: CountdownApi = {
  canStartAtLogin: async () => ipcRenderer.invoke('startup:available'),
  getGlobalShortcutStatus: async () => ipcRenderer.invoke('shortcut:status'),
  onGlobalShortcutStatus: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: GlobalShortcutStatus) => callback(status)
    ipcRenderer.on('shortcut:status', listener)
    return () => {ipcRenderer.removeListener('shortcut:status', listener)}
  },
  windowReady: () => ipcRenderer.send('window:ready'),
  onWindowVisibility: listen('window:visibility'),
  getSettings: async (key) => await ipcRenderer.invoke('settings:get', key),
  getWindowSettings: async (args) => ipcRenderer.invoke('settings:get-window', args),
  setSettings: async (key, value) => await ipcRenderer.invoke('settings:set', key, value),
  command: async (command) => await ipcRenderer.invoke('command', command),
  onUpdate: listen('update'),
  onMessage: listen('message'),
  onSettingsUpdated: listen('settings:updated'),
  onWebserverUpdate: listen('webserver-update'),
  windowUpdated: (timerId, windowId) => ipcRenderer.send('window-updated', timerId, windowId),
  currentTimerSet: (currentTimerId) => ipcRenderer.send('current-timer:set', currentTimerId),
  settingsUpdated: () => ipcRenderer.send('settings-updated'),
  onAudioPlay: listen('audio:play'),
  onAudioStop: listen('audio:stop'),
  onAudioState: listen('audio:state'),
  audioEnded: (timerId) => ipcRenderer.send('audio:ended', timerId),
  isServerRunning: async () => await ipcRenderer.invoke('server-running'),
  manageServer: async (command, port) => await ipcRenderer.invoke('webserver-manager', command, port),
  getScreens: async () => await ipcRenderer.invoke('screens:get'),
  getNetworkAddresses: async () => await ipcRenderer.invoke('network:addresses'),
  onScreensUpdated: listen('screens-updated'),
  selectAudioFile: async () => await ipcRenderer.invoke('audio:select-file'),
  onSettingsChanged: listen('settings:changed'),
  onWindowBoundsUpdated: listen('window-bounds:updated'),
  webrtcStatus: async () => await ipcRenderer.invoke('webrtc:status'),
  webrtcRotateCode: async () => await ipcRenderer.invoke('webrtc:rotate-code'),
  webrtcRevoke: async (clientId) => await ipcRenderer.invoke('webrtc:revoke', clientId),
  onWebrtcUpdate: listen('webrtc-update'),
  playbackStatus: async () => await ipcRenderer.invoke('playback:status'),
  onPlaybackUpdate: listen('playback-update'),
}

// Kept apart from `api` because every window gets this preload: the host channels are gated on
// the sender in main, and nothing else needs them
const webrtcHost: WebRtcHostApi = {
  onSession: listen('webrtc-host:session'),
  onBroadcast: listen('webrtc-host:broadcast'),
  onRevoke: listen('webrtc-host:revoke'),
  reportStatus: (state, lastError) => ipcRenderer.send('webrtc-host:status', state, lastError),
  reportClients: (clients) => ipcRenderer.send('webrtc-host:clients', clients),
  sendCommand: async (command) => await ipcRenderer.invoke('webrtc-host:command', command),
  getSnapshot: async () => await ipcRenderer.invoke('webrtc-host:snapshot'),
  getSession: async () => await ipcRenderer.invoke('webrtc-host:session-get'),
  requestApproval: async (clientId, name) => await ipcRenderer.invoke('webrtc-host:request-approval', clientId, name),
  getAudio: async (timerId, haveRevision) => await ipcRenderer.invoke('webrtc-host:audio', timerId, haveRevision),
}

contextBridge.exposeInMainWorld('api', api)
contextBridge.exposeInMainWorld('webrtcHost', webrtcHost)
contextBridge.exposeInMainWorld("clipboard", clipboard)
