declare module '*.png' {
  const value: string;
  export default value;
}

declare module '*.ico' {
  const value: string;
  export default value;
}


export declare global {
  interface Window {
    api: import('../src/common/ipcApi.ts').CountdownApi,
    webrtcHost: import('../src/common/ipcApi.ts').WebRtcHostApi,
    clipboard: typeof import('electron').clipboard;
  }
}
