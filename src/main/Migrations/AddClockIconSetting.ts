import {BaseMigration} from "./BaseMigration.ts";

// The clock icon was always drawn; each window can now hide it, so existing windows keep it shown
export class AddClockIconSetting implements BaseMigration {
  migrate(oldConfig: {[key: string]: unknown}): {[key: string]: unknown} {
    if ((oldConfig.version as number) >= 10) return oldConfig

    const settings = (oldConfig.settings ?? {}) as {[key: string]: unknown}
    const timers = (settings.timers ?? {}) as {[key: string]: {[key: string]: unknown}}

    return {
      ...oldConfig,
      version: 10,
      settings: {
        ...settings,
        timers: Object.fromEntries(
          Object.entries(timers).map(([timerId, timer]) => {
            if (!timer.windows) return [timerId, timer]
            const windows = timer.windows as {[key: string]: {[key: string]: unknown}}
            return [timerId, {
              ...timer,
              windows: Object.fromEntries(
                Object.entries(windows).map(([windowId, window]) => {
                  const show = (window.show ?? {}) as {[key: string]: unknown}
                  if (typeof show.clockIcon === 'boolean') return [windowId, window]
                  return [windowId, {...window, show: {...show, clockIcon: true}}]
                }),
              ),
            }]
          }),
        ),
      },
    }
  }
}
