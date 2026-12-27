import {describe, expect, it} from 'vitest'
import {getProperty} from 'dot-prop'
import {
  resolveTimerOption, resolveWindowOption, TIMER_OPTION_NAMES, WINDOW_OPTION_NAMES,
} from '../../common/options.ts'
import {sanitizeTimersForWire} from '../../common/protocol.ts'
import {DEFAULT_TIMER_SETTINGS, DEFAULT_WINDOW_SETTINGS, type Timers} from '../../common/config.ts'

function makeTimers(): Timers {
  const timer = () => ({...structuredClone(DEFAULT_TIMER_SETTINGS), windows: {
    win1: structuredClone(DEFAULT_WINDOW_SETTINGS), win2: structuredClone(DEFAULT_WINDOW_SETTINGS),
  }})
  return {timer1: timer(), timer2: timer()}
}

const setTimer = (option: string, value: string, timers = makeTimers()) => resolveTimerOption(timers, 'timer1', option, value)
const setWindow = (option: string, value: string, windowId = 'win1', timers = makeTimers()) =>
  resolveWindowOption(timers, 'timer1', windowId, option, value)
const timerChange = (key: string, value: unknown) => ({ok: true, changes: [{key: `timers.timer1.${key}`, value}]})
const windowChange = (key: string, value: unknown) => timerChange(`windows.win1.${key}`, value)

describe('option names', () => {
  // Clients read the current value of an option from the timers they are sent, under the same name
  it('match the timers sent to clients', () => {
    const wire = sanitizeTimersForWire(makeTimers()).timer1
    TIMER_OPTION_NAMES.forEach(name => expect(getProperty(wire, name), name).not.toBeUndefined())
    WINDOW_OPTION_NAMES.forEach(name => expect(getProperty(wire.windows.win1, name), name).not.toBeUndefined())
  })

  it('exist in the stored settings', () => {
    const timers = makeTimers()
    WINDOW_OPTION_NAMES.forEach(name => {
      const attempts = ['true', 'FULL', 'ff0000'].map(value => setWindow(name, value, 'win1', timers))
      const accepted = attempts.find(result => result.ok)
      expect(accepted, name).toBeDefined()
      if (accepted?.ok) expect(getProperty({timers}, accepted.changes[0].key), name).not.toBeUndefined()
    })
  })
})

describe('resolveTimerOption', () => {
  it.each([['true', true], ['1', true], ['ON', true], ['false', false], ['0', false], ['off', false], ['toggle', true]])(
    'reads %s as %s', (raw, value) => expect(setTimer('stopTimerAtZero', raw)).toEqual(timerChange('stopTimerAtZero', value)))

  it('accepts a duration above 0', () => {
    expect(setTimer('timerDuration', '500')).toEqual(timerChange('timerDuration', 500))
  })

  it.each(['0', '-1', '1.5', 'abc', '', 'toggle', '99999999999999999999'])('rejects the duration "%s"', raw => {
    expect(setTimer('timerDuration', raw)).toMatchObject({ok: false, code: 'invalid-value'})
  })

  it('follows another timer or none', () => {
    expect(setTimer('followTimer', 'timer2')).toEqual(timerChange('followTimer', 'timer2'))
    expect(setTimer('followTimer', 'none')).toEqual(timerChange('followTimer', null))
  })

  it.each(['timer1', 'missing', 'constructor'])('does not follow %s', raw => {
    expect(setTimer('followTimer', raw)).toMatchObject({ok: false, code: 'invalid-value'})
  })

  it.each(['audioFile', 'audioOutputDeviceId', 'windows', 'playbackSources', 'show.clock', '__proto__', 'constructor'])(
    'does not expose %s', option => expect(setTimer(option, 'true')).toMatchObject({ok: false, code: 'unknown-option'}))

  it.each(['missing', 'constructor', '__proto__'])('rejects the timer %s', timerId => {
    expect(resolveTimerOption(makeTimers(), timerId, 'setTimeLive', 'true')).toMatchObject({ok: false, code: 'unknown-timer'})
  })
})

describe('resolveWindowOption', () => {
  it('changes one window', () => {
    expect(setWindow('show.clock', 'false')).toEqual(windowChange('show.clock', false))
  })

  it('stores hidden and alwaysOnTop with the window bounds', () => {
    expect(setWindow('hidden', 'toggle')).toEqual(windowChange('bounds.hidden', true))
    expect(setWindow('alwaysOnTop', 'true')).toEqual(windowChange('bounds.alwaysOnTop', true))
  })

  it('changes all the windows of the timer', () => {
    expect(setWindow('pulseAtZero', 'true', 'all')).toEqual({ok: true, changes: [
      {key: 'timers.timer1.windows.win1.pulseAtZero', value: true},
      {key: 'timers.timer1.windows.win2.pulseAtZero', value: true},
    ]})
  })

  it('toggles all the windows to the same value', () => {
    const timers = makeTimers()
    const toggled = () => {
      const result = setWindow('show.clock', 'toggle', 'all', timers)
      return result.ok ? result.changes.map(change => change.value) : null
    }
    timers.timer1.windows.win1.show.clock = false
    expect(toggled()).toEqual([true, true])
    timers.timer1.windows.win1.show.clock = true
    expect(toggled()).toEqual([false, false])
  })

  it('toggles an option missing from older settings', () => {
    const timers = makeTimers()
    delete timers.timer1.windows.win1.show.secondsOnClock
    expect(setWindow('show.secondsOnClock', 'toggle', 'win1', timers)).toEqual(windowChange('show.secondsOnClock', true))
  })

  it('reads the content at reset in any case', () => {
    expect(setWindow('contentAtReset', 'time')).toEqual(windowChange('contentAtReset', 'TIME'))
    expect(setWindow('contentAtReset', 'nothing')).toMatchObject({ok: false, code: 'invalid-value'})
  })

  it('normalizes colors to how they are stored', () => {
    expect(setWindow('colors.text', 'FF0000')).toEqual(windowChange('colors.text', '#ff0000'))
    expect(setWindow('colors.background', '#ff0000')).toEqual(windowChange('colors.background', '#ff0000ff'))
    expect(setWindow('colors.background', 'ff000080')).toEqual(windowChange('colors.background', '#ff000080'))
  })

  it.each([['colors.text', 'ff000080'], ['colors.text', 'red'], ['colors.background', 'f00'], ['colors.background', 'ff00008']])(
    'rejects %s = %s', (option, raw) => expect(setWindow(option, raw)).toMatchObject({ok: false, code: 'invalid-value'}))

  it.each(['bounds', 'bounds.x', 'bounds.hidden', 'colors.thresholds', 'stopTimerAtZero'])('does not expose %s', option => {
    expect(setWindow(option, 'true')).toMatchObject({ok: false, code: 'unknown-option'})
  })

  it('rejects an unknown window', () => {
    expect(setWindow('show.clock', 'true', 'missing')).toMatchObject({ok: false, code: 'unknown-window'})
  })
})
