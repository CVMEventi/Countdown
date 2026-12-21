import { app, session } from 'electron';
// Only the download step comes from electron-devtools-installer: its installExtension() goes
// through `session.getAllExtensions` / `session.loadExtension`, which Electron deprecates in
// favour of `session.extensions` and will remove.
import {downloadChromeExtension} from 'electron-devtools-installer/dist/downloadChromeExtension.js';

const VUEJS_DEVTOOLS_ID = 'nhdogjmejiglipccpnnnanhbledajbpd'

async function installVueDevtools() {
  const extensions = session.defaultSession.extensions
  const installed = extensions.getAllExtensions().find(extension => extension.id === VUEJS_DEVTOOLS_ID)
  if (installed) return installed

  const folder = await downloadChromeExtension(VUEJS_DEVTOOLS_ID)
  return extensions.loadExtension(folder)
}

function enableDevMode() {
  app.whenReady().then(() => {
    installVueDevtools()
      .then(extension => console.log(`Added Extension:  ${extension.name}`))
      .catch((err: unknown) => console.log('An error occurred: ', err));
  });
}

const isDev = process.env.NODE_ENV === 'development'

export {
  enableDevMode,
  isDev,
}
