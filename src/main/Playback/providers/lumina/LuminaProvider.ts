import {
  DEFAULT_LUMINA_CONFIG,
  LUMINA_PROVIDER_ID,
  LuminaProviderConfig,
  PlaybackProviderStatus,
  PlaybackState,
} from "@common/playback.ts";
import type {PlaybackProviderContext} from "../../PlaybackProvider.ts";
import {oscSocketPool, OscSocketPool} from "../../osc/OscSocketPool.ts";
import {OscPushProvider} from "../../osc/OscPushProvider.ts";
import {LuminaTracker, luminaKey, luminaPrefix} from "./luminaOsc.ts";

// Lumina forgets a UDP subscriber it has not heard from for a minute, so ask again well before that
export const LUMINA_SUBSCRIBE_INTERVAL = 10_000
// Lumina sends everything every 5 s at the least, so a longer silence means it is not reaching us
const CONNECTED_WITHIN = 6_000

/**
 * Mirrors what Lumina is playing, over its OSC feedback.
 *
 * Push, like Millumin, but Countdown asks for it: `/lumina/feedback/subscribe` goes out from the
 * port the feedback should arrive on, so nothing has to be set up in Lumina. With no host it only
 * listens, for a feedback target set in Lumina's show settings instead.
 */
export class LuminaProvider extends OscPushProvider<LuminaProviderConfig> {
  readonly id = LUMINA_PROVIDER_ID

  private _tracker = new LuminaTracker()
  private _lastSubscribeAt: number | null = null

  constructor(context: PlaybackProviderContext, pool: OscSocketPool = oscSocketPool) {
    super(context, pool, DEFAULT_LUMINA_CONFIG)
  }

  status(): PlaybackProviderStatus {
    const status = super.status()
    const heard = this._tracker.lastPacketAt > 0
      && this._context.now() - this._tracker.lastPacketAt <= CONNECTED_WITHIN
    return {...status, connected: status.connected && heard}
  }

  protected defaults() {
    return DEFAULT_LUMINA_CONFIG
  }

  protected label() {
    const target = this._config.target?.trim()
    return target ? `Lumina/${this._config.follow}:${target}` : `Lumina/${this._config.follow}`
  }

  protected identity(config: LuminaProviderConfig) {
    return [config.host, config.port, config.listenPort, config.follow, config.target, config.timeout, config.logMessages].join('|')
  }

  protected listenPort(config: LuminaProviderConfig) {
    return Number(config.listenPort)
  }

  protected listeningHint(port: number) {
    if (this._host()) return `listening on 0.0.0.0:${port}, subscribing to Lumina at ${this._host()}:${this._config.port}`
    return `listening on 0.0.0.0:${port} — add this machine and port as a feedback target in Lumina (Show settings, OSC & MIDI)`
  }

  protected verboseLogging() {
    return this._config.logMessages === true
  }

  // Lumina reports the whole show, every cue and column, so only what this source follows is logged
  protected logsAddress(address: string) {
    const key = luminaKey(address)
    const prefix = luminaPrefix(this._config.follow, this._config.target ?? '')
    if (!key || !prefix) return false
    return key === prefix || key.startsWith(`${prefix}/`) || key === 'board/current'
  }

  protected isRepeating(address: string) {
    return address.endsWith('/elapsed')
  }

  protected onTick(now: number) {
    if (!this._host()) return
    if (this._lastSubscribeAt !== null && now - this._lastSubscribeAt < LUMINA_SUBSCRIBE_INTERVAL) return
    this._lastSubscribeAt = now
    this.send(['/lumina/feedback/subscribe', Number(this._config.listenPort)], Number(this._config.port), this._host())
  }

  protected onStop() {
    if (this._host() && this._lastSubscribeAt !== null) {
      this.send(['/lumina/feedback/unsubscribe'], Number(this._config.port), this._host())
    }
    this._lastSubscribeAt = null
  }

  protected handleMessage(address: string, args: unknown[], now: number) {
    this._tracker.handleMessage(address, args, now)
  }

  protected computeState(now: number): PlaybackState | null {
    return this._tracker.state(now, {
      follow: this._config.follow,
      target: this._config.target ?? '',
      timeoutMs: Number(this._config.timeout) || DEFAULT_LUMINA_CONFIG.timeout,
    })
  }

  protected resetProtocol() {
    this._tracker.clear()
  }

  protected idleDetail() {
    const prefix = luminaPrefix(this._config.follow, this._config.target ?? '')
    if (!prefix) return `nothing to follow: set the ${this._config.follow} to follow`

    const relevant = Object.entries(this._tracker.snapshot())
      .filter(([key]) => key === prefix || key.startsWith(`${prefix}/`))
    if (relevant.length === 0) return null
    return Object.fromEntries(relevant)
  }

  private _host() {
    return (this._config.host ?? '').trim()
  }
}
