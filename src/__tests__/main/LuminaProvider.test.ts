import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { LuminaProvider, LUMINA_SUBSCRIBE_INTERVAL } from '../../main/Playback/providers/lumina/LuminaProvider.ts';
import { OscListener, OscSocketPool } from '../../main/Playback/osc/OscSocketPool.ts';
import { DEFAULT_LUMINA_CONFIG, PlaybackState } from '../../common/playback.ts';

class FakeListener implements OscListener {
  port: number;
  closed = 0;
  private _message: ((message: [string, ...unknown[]]) => void) | null = null;
  private _bundle: ((bundle: unknown) => void) | null = null;
  private _error: ((error: Error) => void) | null = null;

  constructor(port: number) {
    this.port = port;
  }

  on(event: 'message', callback: (message: [string, ...unknown[]]) => void): void;
  on(event: 'bundle', callback: (bundle: unknown) => void): void;
  on(event: 'error', callback: (error: Error) => void): void;
  on(event: 'message' | 'bundle' | 'error', callback: (...args: never[]) => void) {
    if (event === 'message') this._message = callback as never;
    if (event === 'bundle') this._bundle = callback as never;
    if (event === 'error') this._error = callback as never;
  }

  sent: {message: unknown[], port: number, host: string}[] = [];

  send(message: [string, ...unknown[]], port: number, host: string) {
    this.sent.push({message, port, host});
  }

  close() {
    this.closed += 1;
  }

  emit(address: string, ...args: unknown[]) {
    this._message?.([address, ...args]);
  }

  // What node-osc hands over when an app packs its feedback into a bundle
  sendBundle(...messages: [string, ...unknown[]][]) {
    this._bundle?.({timetag: [0, 0], elements: messages});
  }

  fail(message: string) {
    this._error?.(new Error(message));
  }
}

describe('LuminaProvider', () => {
  let states: (PlaybackState | null)[];
  let listeners: FakeListener[];
  let now: number;
  let provider: LuminaProvider;
  let pool: OscSocketPool;

  beforeEach(() => {
    vi.useFakeTimers();
    states = [];
    listeners = [];
    now = 1000;

    pool = new OscSocketPool((port, onListening) => {
      const listener = new FakeListener(port);
      listeners.push(listener);
      onListening();
      return listener;
    });

    provider = new LuminaProvider(
      {
        onState: (state) => { states.push(state) },
        onStatus: () => {},
        now: () => now,
      },
      pool,
    );
  });

  afterEach(() => {
    provider.stop();
    vi.useRealTimers();
  });

  function enable(overrides = {}) {
    provider.applyConfig({...DEFAULT_LUMINA_CONFIG, enabled: true, ...overrides});
  }

  function lastState() {
    return states[states.length - 1];
  }

  function playCue(number: string, name: string, elapsed: number, duration: number, paused = 0) {
    const l = listeners[0];
    l.emit('/lumina/cue/playing', number, name);
    l.emit('/lumina/cue/playing/elapsed', elapsed);
    l.emit('/lumina/cue/playing/duration', duration);
    l.emit('/lumina/cue/playing/remaining', duration - elapsed);
    l.emit('/lumina/cue/playing/paused', paused);
  }

  function subscribes() {
    return listeners[0].sent.filter(s => s.message[0] === '/lumina/feedback/subscribe');
  }

  it('binds the listen port and subscribes to Lumina from it', () => {
    enable({host: '10.0.0.7', port: 53100, listenPort: 53101});

    expect(listeners).toHaveLength(1);
    expect(listeners[0].port).toBe(53101);
    expect(subscribes()).toEqual([{message: ['/lumina/feedback/subscribe', 53101], port: 53100, host: '10.0.0.7'}]);
  });

  it('subscribes again before Lumina forgets it', () => {
    enable({host: '10.0.0.7'});

    now += LUMINA_SUBSCRIBE_INTERVAL - 1000;
    vi.advanceTimersByTime(LUMINA_SUBSCRIBE_INTERVAL - 1000);
    expect(subscribes()).toHaveLength(1);

    now += 1000;
    vi.advanceTimersByTime(1000);
    expect(subscribes()).toHaveLength(2);
  });

  it('only listens when no host is set', () => {
    enable({host: ''});
    vi.advanceTimersByTime(LUMINA_SUBSCRIBE_INTERVAL * 2);
    expect(listeners[0].sent).toEqual([]);
  });

  it('unsubscribes when stopped', () => {
    enable({host: '10.0.0.7'});
    provider.stop();
    expect(listeners[0].sent[listeners[0].sent.length - 1]).toEqual({message: ['/lumina/feedback/unsubscribe'], port: 53100, host: '10.0.0.7'});
    expect(listeners[0].closed).toBe(1);
  });

  it('is connected only once Lumina has been heard from', () => {
    enable();
    expect(provider.status().connected).toBe(false);

    playCue('1', 'Opening video', 15, 60);
    expect(provider.status().connected).toBe(true);

    now += 7000;
    expect(provider.status().connected).toBe(false);
  });

  it('publishes the playing content cue on the heartbeat', () => {
    enable();
    playCue('1', 'Opening video', 15, 60);

    vi.advanceTimersByTime(250);

    expect(lastState()).toMatchObject({title: 'Opening video', remainingSeconds: 45, totalSeconds: 60, isRunning: true});
  });

  it('reads feedback that arrives inside a bundle', () => {
    enable({follow: 'board'});
    listeners[0].sendBundle(
      ['/lumina/board/clip', 'storm.mov'],
      ['/lumina/board/elapsed', 30],
      ['/lumina/board/duration', 90],
      ['/lumina/board/remaining', 60],
    );

    vi.advanceTimersByTime(250);

    expect(lastState()).toMatchObject({title: 'storm.mov', remainingSeconds: 60, totalSeconds: 90});
  });

  it('releases the timers when Lumina goes quiet', () => {
    enable();
    playCue('1', 'Opening video', 15, 60, 1);
    vi.advanceTimersByTime(250);
    expect(lastState()).toMatchObject({isRunning: false});

    now += 3000;
    vi.advanceTimersByTime(250);
    expect(lastState()).toBeNull();
  });

  it('rebuilds its socket when the listen port changes', () => {
    enable({listenPort: 53101});
    enable({listenPort: 53102});

    expect(listeners.map(l => l.port)).toEqual([53101, 53102]);
    expect(listeners[0].closed).toBe(1);
  });
});
