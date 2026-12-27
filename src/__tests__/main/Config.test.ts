import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {CURRENT_CONFIG_VERSION} from '../../common/config.ts'

const state = vi.hoisted(() => ({userData: ''}))
vi.mock('electron', () => {
  const app = {getPath: () => state.userData, getVersion: () => '1.0.0', isPackaged: false, getLoginItemSettings: () => ({openAtLogin: false})}
  const electron = {app, ipcMain: {on: vi.fn()}, shell: {}}
  return {...electron, default: electron}
})

beforeEach(() => {
  state.userData = mkdtempSync(path.join(tmpdir(), 'countdown-config-'))
  vi.resetModules()
})
afterEach(() => rmSync(state.userData, {recursive: true, force: true}))

async function loadConfig(onUpdate = vi.fn()) {
  const {Config} = await import('../../main/Utilities/Config.ts')
  return new Config(onUpdate)
}

describe('Config with the real electron-store', () => {
  it('creates a store with defaults at the current version', async () => {
    const config = await loadConfig()
    expect(config.store.store.version).toBe(CURRENT_CONFIG_VERSION)
    expect(Object.keys(config.settings.timers)).toHaveLength(1)
  })

  it('migrates an existing config file and writes the result back', async () => {
    writeFileSync(path.join(state.userData, 'config.json'), JSON.stringify({version: 7, settings: {remote: {webServerPort: 7000}, timers: {}}}))
    const config = await loadConfig()
    expect(config.settings.remote).toMatchObject({webServerPort: 7000, discoveryEnabled: true})
    const saved = JSON.parse(readFileSync(path.join(state.userData, 'config.json'), 'utf8'))
    expect(saved.version).toBe(CURRENT_CONFIG_VERSION)
    expect(saved.settings.remote.webServerPort).toBe(7000)
  })

  it('persists a changed setting and notifies', async () => {
    const onUpdate = vi.fn()
    const config = await loadConfig(onUpdate)
    config.set('startHidden', true)
    expect(onUpdate).toHaveBeenCalledOnce()
    expect(config.get('startHidden')).toBe(true)
    const saved = JSON.parse(readFileSync(path.join(state.userData, 'config.json'), 'utf8'))
    expect(saved.settings.startHidden).toBe(true)
  })

  it('persists several changes with a single notification', async () => {
    const onUpdate = vi.fn()
    const config = await loadConfig(onUpdate)
    const timer = `timers.${Object.keys(config.settings.timers)[0]}`
    config.setMany([{key: `${timer}.stopTimerAtZero`, value: true}, {key: `${timer}.followTimer`, value: null}, {key: `${timer}.timerDuration`, value: 500}])
    expect(onUpdate).toHaveBeenCalledOnce()
    const saved = JSON.parse(readFileSync(path.join(state.userData, 'config.json'), 'utf8'))
    expect(Object.values(saved.settings.timers)[0]).toMatchObject({stopTimerAtZero: true, followTimer: null, timerDuration: 500})
  })
})
