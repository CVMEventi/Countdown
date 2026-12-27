# Set options remotely

Timer and window options can be changed over HTTP and OSC, for example from Bitfocus Companion. Changes are saved, and apply right away, as if made in the **Timers** settings.

| | HTTP (`GET`) | OSC |
| --- | --- | --- |
| Timer option | `/timer/<timer-id>/option/<option>/<value>` | `/option <timer-id> <option> <value>` |
| Window option | `/timer/<timer-id>/window/<window-id>/option/<option>/<value>` | `/window-option <timer-id> <window-id> <option> <value>` |

Use `all` as the window ID to change every window of the timer. Timer and window IDs are listed at `/timers`.

```bash
# hide or show the clock on every window
curl http://localhost:6565/timer/<timer-id>/window/all/option/show.clock/toggle

# red text on one window
curl http://localhost:6565/timer/<timer-id>/window/<window-id>/option/colors.text/ff0000
```

HTTP answers `200` when the option is set, `404` for an unknown timer or window, and `400` for an unknown option or a value it does not accept. Apart from an unknown timer, errors come with a reason: `{"error": "..."}`. OSC ignores invalid messages.

## Timer options

| Option | Value |
| --- | --- |
| `stopTimerAtZero` | on/off |
| `setTimeLive` | on/off |
| `timerDuration` | Milliseconds per second, `1000` is real time |
| `followTimer` | ID of another timer, or `none` |

## Window options

| Option | Value |
| --- | --- |
| `hidden`, `alwaysOnTop` | on/off |
| `show.timer`, `show.progress`, `show.clock`, `show.clockIcon`, `show.secondsOnClock`, `show.hours`, `show.minusSignOnExtra` | on/off |
| `messageBoxFixedHeight`, `pulseAtZero`, `use12HourClock` | on/off |
| `contentAtReset` | `EMPTY`, `TIME` or `FULL` |
| `colors.background`, `colors.resetBackground`, `colors.expiredBackground` | Color, with optional transparency |
| `colors.text`, `colors.progressBar`, `colors.progressBarTrack`, `colors.clock`, `colors.clockText` | Color |
| `colors.resetText`, `colors.resetProgressBar`, `colors.resetClock`, `colors.resetClockText` | Color |
| `colors.expiredText`, `colors.expiredProgressBar`, `colors.expiredClock`, `colors.expiredClockText` | Color |

- **On/off** options take `true`, `false` or `toggle`. With `all`, `toggle` leaves every window the same: off if it was on everywhere, on otherwise.
- **Colors** are `rrggbb`, or `rrggbbaa` with transparency. A leading `#` is accepted, but must be written `%23` in a URL.

## Read the current values

Options have the same names in the JSON of `/timers`, and in the WebSocket `snapshot` and `config` frames. A `config` frame is sent after every change, so buttons can show the current state. For example, `show.clock` is at `<timer-id>.windows.<window-id>.show.clock`.
