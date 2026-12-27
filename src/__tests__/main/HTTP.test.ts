import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

// Stub webpack-injected globals before HTTP module is loaded
vi.stubGlobal('REMOTE_VITE_DEV_SERVER_URL', 'http://localhost:5173');
vi.stubGlobal('REMOTE_VITE_NAME', 'remote_window');

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() },
  app: { isPackaged: false },
  BrowserWindow: class {},
}));

import HTTP from '../../main/Remotes/HTTP.ts';
import type {TimersOrchestrator} from '../../main/Utilities/TimersOrchestrator.ts';
import type {OptionResult} from '../../common/options.ts';
import type {WebSocket} from 'ws';

function makeEngine() {
  return {
    set: vi.fn(),
    start: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    reset: vi.fn(),
    toggleTimer: vi.fn(),
    jogSet: vi.fn(),
    jogCurrent: vi.fn(),
    setMessage: vi.fn(),
    message: null as string | null,
  };
}

function makeOrchestrator(timerIds: string[] = ['timer1']) {
  const engine = makeEngine();
  const timers: Record<string, { engine: ReturnType<typeof makeEngine> }> = {};
  timerIds.forEach(id => { timers[id] = { engine }; });
  return {
    orchestrator: {
      timers,
      app: { config: { settings: { timers: {} } } },
      stopSound: vi.fn(),
      setTimerOption: vi.fn((): OptionResult => ({ok: true, changes: []})),
      setWindowOption: vi.fn((): OptionResult => ({ok: true, changes: []})),
    },
    engine,
  };
}

// The routes only touch `timers` and `stopSound`, so a partial orchestrator stands in for the real one
function asOrchestrator(orchestrator: object): TimersOrchestrator {
  return orchestrator as unknown as TimersOrchestrator;
}

describe('HTTP routes', () => {
  let http: HTTP;
  let engine: ReturnType<typeof makeEngine>;
  let orchestrator: ReturnType<typeof makeOrchestrator>['orchestrator'];

  beforeEach(() => {
    const { orchestrator: o, engine: e } = makeOrchestrator();
    engine = e;
    orchestrator = o;
    http = new HTTP(asOrchestrator(orchestrator), null);
  });

  afterEach(async () => {
    await http.fastifyServer.close();
  });

  describe('timer-scoped routes (/timer/:timerId/...)', () => {
    it('returns 404 for unknown timerId', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/timer/unknown/start' });
      expect(res.statusCode).toBe(404);
    });

    it('/start calls engine.start', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/timer/timer1/start' });
      expect(res.statusCode).toBe(200);
      expect(engine.start).toHaveBeenCalledOnce();
    });

    it('/start/:h/:m/:s calls engine.set then engine.start', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/timer/timer1/start/1/30/0' });
      expect(res.statusCode).toBe(200);
      expect(engine.set).toHaveBeenCalledWith(5400); // 1h 30m = 5400s
      expect(engine.start).toHaveBeenCalledOnce();
    });

    it('/set/:h/:m/:s calls engine.set with correct seconds', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/timer/timer1/set/0/5/30' });
      expect(res.statusCode).toBe(200);
      expect(engine.set).toHaveBeenCalledWith(330); // 5m 30s
    });

    it('/set parseHms: 1h 1m 1s = 3661s', async () => {
      await http.fastifyServer.inject({ method: 'GET', url: '/timer/timer1/set/1/1/1' });
      expect(engine.set).toHaveBeenCalledWith(3661);
    });

    it('/pause calls engine.pause', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/timer/timer1/pause' });
      expect(res.statusCode).toBe(200);
      expect(engine.pause).toHaveBeenCalledOnce();
    });

    it('/resume calls engine.resume', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/timer/timer1/resume' });
      expect(res.statusCode).toBe(200);
      expect(engine.resume).toHaveBeenCalledOnce();
    });

    it('/reset calls engine.reset', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/timer/timer1/reset' });
      expect(res.statusCode).toBe(200);
      expect(engine.reset).toHaveBeenCalledOnce();
    });

    it('/toggle-pause calls engine.toggleTimer', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/timer/timer1/toggle-pause' });
      expect(res.statusCode).toBe(200);
      expect(engine.toggleTimer).toHaveBeenCalledOnce();
    });

    it('/jog-set/:h/:m/:s calls engine.jogSet', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/timer/timer1/jog-set/0/1/0' });
      expect(res.statusCode).toBe(200);
      expect(engine.jogSet).toHaveBeenCalledWith(60);
    });

    it('/jog-current/:h/:m/:s calls engine.jogCurrent', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/timer/timer1/jog-current/0/0/10' });
      expect(res.statusCode).toBe(200);
      expect(engine.jogCurrent).toHaveBeenCalledWith(10);
    });

    it('/message clears the message', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/timer/timer1/message' });
      expect(res.statusCode).toBe(200);
      expect(engine.setMessage).toHaveBeenCalledWith('');
    });

    it('/message/:message sets the message', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/timer/timer1/message/hello' });
      expect(res.statusCode).toBe(200);
      expect(engine.setMessage).toHaveBeenCalledWith('hello');
    });
  });

  describe('sound routes', () => {
    it('/stop-sound stops the timer sound', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/timer/timer1/stop-sound' });
      expect(res.statusCode).toBe(200);
      expect(orchestrator.stopSound).toHaveBeenCalledWith('timer1');
    });

    it('/stop-sound returns 404 for unknown timerId', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/timer/unknown/stop-sound' });
      expect(res.statusCode).toBe(404);
      expect(orchestrator.stopSound).not.toHaveBeenCalled();
    });
  });

  describe('option routes', () => {
    const get = (url: string) => http.fastifyServer.inject({ method: 'GET', url });

    it('sets a timer option', async () => {
      const res = await get('/timer/timer1/option/stopTimerAtZero/toggle');
      expect(res.statusCode).toBe(200);
      expect(orchestrator.setTimerOption).toHaveBeenCalledWith('timer1', 'stopTimerAtZero', 'toggle');
    });

    it('sets a window option, decoding the value', async () => {
      const res = await get('/timer/timer1/window/win1/option/colors.text/%23ff0000');
      expect(res.statusCode).toBe(200);
      expect(orchestrator.setWindowOption).toHaveBeenCalledWith('timer1', 'win1', 'colors.text', '#ff0000');
    });

    it('returns 404 for unknown timerId', async () => {
      const res = await get('/timer/unknown/option/stopTimerAtZero/true');
      expect(res.statusCode).toBe(404);
      expect(orchestrator.setTimerOption).not.toHaveBeenCalled();
    });

    it.each([
      ['unknown-window', 404], ['unknown-option', 400], ['invalid-value', 400],
    ] as const)('answers %s with %i and the reason', async (code, status) => {
      orchestrator.setWindowOption.mockReturnValue({ok: false, code, message: 'the reason'});
      const res = await get('/timer/timer1/window/win1/option/show.clock/true');
      expect(res.statusCode).toBe(status);
      expect(res.json()).toEqual({error: 'the reason'});
    });
  });

  describe('legacy routes (first timer)', () => {
    it('/start calls engine.start on first timer', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/start' });
      expect(res.statusCode).toBe(200);
      expect(engine.start).toHaveBeenCalledOnce();
    });

    it('/start/:h/:m/:s calls engine.set then engine.start', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/start/0/10/0' });
      expect(res.statusCode).toBe(200);
      expect(engine.set).toHaveBeenCalledWith(600);
      expect(engine.start).toHaveBeenCalledOnce();
    });

    it('/pause calls engine.pause on first timer', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/pause' });
      expect(res.statusCode).toBe(200);
      expect(engine.pause).toHaveBeenCalledOnce();
    });

    it('/reset calls engine.reset on first timer', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/reset' });
      expect(res.statusCode).toBe(200);
      expect(engine.reset).toHaveBeenCalledOnce();
    });

    it('returns 404 when no timers exist', async () => {
      const { orchestrator } = makeOrchestrator([]);
      const emptyHttp = new HTTP(asOrchestrator(orchestrator), null);
      const res = await emptyHttp.fastifyServer.inject({ method: 'GET', url: '/start' });
      expect(res.statusCode).toBe(404);
      await emptyHttp.fastifyServer.close();
    });
  });

  describe('GET /timers', () => {
    it('returns 200 with timer config', async () => {
      const res = await http.fastifyServer.inject({ method: 'GET', url: '/timers' });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('application/json');
    });
  });

  describe('websocket connections', () => {
    it('sends the messages that are already on screen to a new client', () => {
      const { orchestrator } = makeOrchestrator(['timer1', 'timer2']);
      orchestrator.timers.timer1.engine = { ...makeEngine(), message: 'on screen' };
      orchestrator.timers.timer2.engine = { ...makeEngine(), message: null };
      const messageHttp = new HTTP(asOrchestrator(orchestrator), null);
      const socket = { send: vi.fn() };

      messageHttp['sendCurrentMessages'](socket as unknown as WebSocket);

      expect(socket.send).toHaveBeenCalledOnce();
      expect(JSON.parse(socket.send.mock.calls[0][0])).toEqual({
        type: 'message',
        update: { timerId: 'timer1', message: 'on screen' },
      });
    });
  });
});
