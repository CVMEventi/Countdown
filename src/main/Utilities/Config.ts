import {CountdownSettings, DEFAULT_STORE} from "../../common/config.ts";
import type {SettingsChange} from "../../common/options.ts";
import Store from "electron-store";
import {applyMigrations} from "../Migrations/applyMigrations.ts";
import {getProperty, setProperty} from "dot-prop";
import {getStartAtLogin} from './startAtLogin.ts';


export class Config {
  // Typed loosely: migrations reshape the whole stored object before it is read as settings.
  store = new Store<Record<string, unknown>>({defaults: {...DEFAULT_STORE.defaults}})
  updatedConfig: () => void = null

  private _settings: CountdownSettings

  public get settings(): CountdownSettings {
      return this._settings
  }

  constructor(updatedConfig: () => void) {
    this.updatedConfig = updatedConfig
    const newConfig = applyMigrations(this.store.store)
    this.store.set(newConfig)

    this._settings = this.store.get('settings') as CountdownSettings
    // Read the OS state so externally disabled login items stay disabled.
    this._settings.startAtLogin = getStartAtLogin()
  }

  set(key: string, value: unknown) {
    if (key) {
      setProperty(this._settings, key, value)
    } else {
      this._settings = value as CountdownSettings
    }
    this.store.set('settings', this._settings)
    if (this.updatedConfig) {
      this.updatedConfig()
    }
    return this._settings
  }

  // Several changes at once, saved and announced as a single update
  setMany(changes: SettingsChange[]) {
    changes.forEach(({key, value}) => setProperty(this._settings, key, value))
    this.store.set('settings', this._settings)
    this.updatedConfig?.()
  }

  get(key?: string): unknown {
    if (!key) return this._settings
    return getProperty(this._settings, key)
  }
}

