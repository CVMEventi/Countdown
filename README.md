# Countdown

A countdown timer for live events. Run several timers at once, show each one on as many screens as you need, and control them from the app, a phone, a Stream Deck or your show control system.

<a href="https://bitfocus.io/companion/?ref=wiki" target="_new"><img height="50px" alt="Controllable by Companion" src="https://bitfocus.io/companion-badge.png?ref=wiki"></a>

![Control window with a running timer, start, pause and reset buttons, presets and a message box](./docs/images/main.png)

## Download

Get the latest version from the [releases page](https://github.com/CVMEventi/Countdown/releases/latest).

| System | Architectures | Packages |
| --- | --- | --- |
| Windows | x64 | `.exe` |
| macOS | Apple silicon, Intel | `.dmg`, `.zip` |
| Linux | x64, arm64 | `.deb`, `.rpm` |

## Features

- **Multiple timers**, each with its own windows, settings and end sound
- **Multiple windows per timer**, windowed or fullscreen on any display
- **Messages** to the speaker, shown above the countdown
- **Custom colors** for every state, with thresholds in minutes or percent
- **Browser remote** on the local network or over the internet
- **NDI and OMT outputs** for every window, with optional alpha on NDI
- **HTTP, WebSocket and OSC control**, including Bitfocus Companion
- **Timer sources** that follow the clip playing in vMix, Millumin, QLab, OSCPoint, GrandShow or Lumina

## The countdown

Each window can show the timer, a progress bar and the current time. Colors change as time runs out, and once the timer reaches zero it counts the extra time.

| Running | With a message |
| --- | --- |
| ![Countdown in white with a green progress bar](./docs/images/countdown-running.png) | ![Countdown with a message above the time](./docs/images/countdown-message.png) |
| **Under two minutes** | **Time expired** |
| ![Countdown in yellow](./docs/images/countdown-warning.png) | ![Extra time in red](./docs/images/countdown-expired.png) |

## Timers and windows

Add timers and arrange their windows in the **Timers** settings. A timer can also show another timer while it is reset, or play a sound when it reaches zero.

![Timer settings with two windows laid out on a display](./docs/images/settings-timers.png)

Each window has its own content, position and colors.

![Window settings with display options, position and colors](./docs/images/settings-window.png)

## Remote control

<img align="right" width="260" alt="Remote control page on a phone" src="./docs/images/remote-phone.png">

The built-in web server is on by default, on port `6565`. Open `http://<computer address>:6565/remote` from a device on the same network, or scan the QR code in the **Remote** settings. Countdown windows can be opened in a browser too, using their share button.

To connect from another network, enable **Internet remote** in the same settings. It provides one code for full control and one that is view only.

> [!NOTE]
> The local web server and OSC have no password. Anyone who can reach them on the network can control the timers and change their display options.

<br clear="right">

![Remote settings with the web server status and a QR code to connect](./docs/images/settings-remote.png)

## Timer sources

A timer can show the remaining time of the clip a playback system is running, then return to its own countdown when the clip ends. It can also show details such as the clip title as a message.

Add a source under **Remote → Timer sources**, then select it for a timer in the **Timers** settings.

![Timer sources with a connected vMix](./docs/images/settings-sources.png)

## Protocols and APIs

- [Supported protocols](https://github.com/CVMEventi/Countdown/wiki/Supported-Protocols), with default ports and setup
- [HTTP and WebSocket APIs](https://github.com/CVMEventi/Countdown/wiki/HTTP-APIs)
- [OSC APIs](https://github.com/CVMEventi/Countdown/wiki/OSC-APIs)

For example, to start a 10-minute countdown over HTTP:

```bash
curl http://localhost:6565/timer/<timer id>/start/0/10/0
```

Copy the timer ID from the **Timers** settings, or list all timers at `http://localhost:6565/timers`. OSC is off by default and uses port `6566`.

## More documentation

- [Global shortcut to show the main window](./docs/global-shortcuts.md)
- [Start at login](./docs/start-at-login.md)
- [Set options remotely](./docs/remote-options.md), over HTTP and OSC

## Development

You need Node.js 26 or later, with [Corepack](https://github.com/nodejs/corepack) for Yarn.

```bash
# install dependencies
yarn

# run the app with hot reload
yarn start

# run the tests
yarn test

# check the code style
yarn lint

# build the installers for your system
yarn make
```

On macOS, set `SKIP_NOTARIZATION=1` to build without signing and notarizing.

## License

[Mozilla Public License 2.0](./LICENSE)
