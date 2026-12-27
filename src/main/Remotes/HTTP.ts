import fastify, {FastifyInstance, FastifyReply, FastifyRequest, RequestGenericInterface} from 'fastify';
import FastifyWebSocket from '@fastify/websocket';
import FastifyStatic from '@fastify/static';
import {BrowserWindow, ipcMain, app} from "electron";
import path from 'path';
import {createReadStream, promises as fs} from 'node:fs';
import mime from 'mime/lite';
import {AnyWebSocketUpdate} from '@common/TimerInterfaces.ts'
import {TimersOrchestrator} from "../Utilities/TimersOrchestrator.ts";
import {TimerEngine} from "../TimerEngine.ts";
import type {TimerTransport} from "./TimerTransport.ts";
import {sanitizeTimersForWire} from "@common/protocol.ts";
import type {OptionResult} from "@common/options.ts";
import {WebSocket} from "ws";

declare const REMOTE_VITE_DEV_SERVER_URL: string | undefined;
declare const REMOTE_VITE_NAME: string;

const secondsPerMinute = 60;
const secondsPerHour = secondsPerMinute * 60;

interface TimeRequest extends RequestGenericInterface {
  Params: {
    timerId: string,
    hours: string,
    minutes: string,
    seconds: string,
  };
}

interface MessageRequest extends RequestGenericInterface {
  Params: {
    timerId: string,
    message: string,
  }
}

interface GenericRequest extends RequestGenericInterface {
  Params: {
    timerId: string,
  }
}

interface TimerOptionRequest extends RequestGenericInterface {
  Params: {
    timerId: string,
    option: string,
    value: string,
  }
}

interface WindowOptionRequest extends RequestGenericInterface {
  Params: {
    timerId: string,
    windowId: string,
    option: string,
    value: string,
  }
}

export default class HTTP implements TimerTransport {
  fastifyServer: FastifyInstance = null;
  timersOrchestrator: TimersOrchestrator = null;
  browserWindow: BrowserWindow = null;
  isRunning = false;
  port: number = null;
  onStatusChange: () => void = null;

  lastError: unknown = null;

  constructor (timersOrchestrator: TimersOrchestrator, browserWindow: BrowserWindow) {
    this.timersOrchestrator = timersOrchestrator;
    this.browserWindow = browserWindow;
    this.reset()
    this.setupIpc();
  }

  reset() {
    this.fastifyServer = fastify();
    this.fastifyServer.register(FastifyWebSocket).after(err => {
      if (err) throw err
    });
    this.setupRoutes()
  }

  private timerEngine(timerId: string): TimerEngine {
    return this.timersOrchestrator.timers[timerId].engine
  }

  private firstTimerEngine(): TimerEngine | null {
    const timerId = Object.keys(this.timersOrchestrator.timers).sort()[0]
    return timerId ? this.timersOrchestrator.timers[timerId].engine : null
  }

  private parseHms(params: { hours: string, minutes: string, seconds: string }): number {
    return parseInt(params.hours) * secondsPerHour
      + parseInt(params.minutes) * secondsPerMinute
      + parseInt(params.seconds)
  }

  private sendOptionResult(res: FastifyReply, result: OptionResult) {
    if (result.ok === true) return res.code(200).send()
    const isMissing = result.code === 'unknown-timer' || result.code === 'unknown-window'
    return res.code(isMissing ? 404 : 400).send({error: result.message})
  }

  setupRoutes() {
    if (app.isPackaged) {
      const rendererPath = path.join(process.resourcesPath, 'app.asar', '.vite', 'renderer');

      this.fastifyServer.register(FastifyStatic, {
        root: path.join(rendererPath, REMOTE_VITE_NAME),
        prefix: '/',
      });
      this.fastifyServer.get('/remote', (req, res) => {
        res.sendFile('src/remote/index.html');
      });
    } else {
      this.fastifyServer.get('/remote', async (req, res) => {
        const r = await fetch(REMOTE_VITE_DEV_SERVER_URL);
        res.header('content-type', 'text/html').send(await r.text());
      });
      this.fastifyServer.get('/*', async (req, res) => {
        // req.raw.url keeps the query string, which Vite needs to tell a SFC's style block from its script
        const target = new URL(req.raw.url ?? '/', REMOTE_VITE_DEV_SERVER_URL);
        const r = await fetch(target);
        const contentType = r.headers.get('content-type') || 'application/octet-stream';
        res.code(r.status).header('content-type', contentType).send(Buffer.from(await r.arrayBuffer()));
      });
    }

    this.fastifyServer.get('/', (req, res) => {
      res.redirect('/remote', 301)
    })

    this.fastifyServer.get('/timers', (req, res) => {
      res
        .code(200)
        .header('Content-Type', 'application/json; charset=utf-8')
        .send(sanitizeTimersForWire(this.timersOrchestrator.app.config.settings.timers));
    })

    this.fastifyServer.register(async (timerRoutes) => {
      timerRoutes.addHook('preHandler', (req: FastifyRequest<GenericRequest>, reply, done) => {
        if (!this.timersOrchestrator.timers[req.params.timerId]) {
          return reply.code(404).send()
        }
        done()
      })

      timerRoutes.get<TimeRequest>('/set/:hours/:minutes/:seconds', (req, res) => {
        this.timerEngine(req.params.timerId).set(this.parseHms(req.params))
        res.code(200).send()
      })
      timerRoutes.get<TimeRequest>('/start/:hours/:minutes/:seconds', (req, res) => {
        const engine = this.timerEngine(req.params.timerId)
        engine.set(this.parseHms(req.params))
        engine.start()
        res.code(200).send()
      })
      timerRoutes.get<GenericRequest>('/start', (req, res) => {
        this.timerEngine(req.params.timerId).start()
        res.code(200).send()
      })
      timerRoutes.get<GenericRequest>('/toggle-pause', (req, res) => {
        this.timerEngine(req.params.timerId).toggleTimer()
        res.code(200).send()
      })
      timerRoutes.get<GenericRequest>('/pause', (req, res) => {
        this.timerEngine(req.params.timerId).pause()
        res.code(200).send()
      })
      timerRoutes.get<GenericRequest>('/resume', (req, res) => {
        this.timerEngine(req.params.timerId).resume()
        res.code(200).send()
      })
      timerRoutes.get<GenericRequest>('/reset', (req, res) => {
        this.timerEngine(req.params.timerId).reset()
        res.code(200).send()
      })
      timerRoutes.get<TimeRequest>('/jog-set/:hours/:minutes/:seconds', (req, res) => {
        this.timerEngine(req.params.timerId).jogSet(this.parseHms(req.params))
        res.code(200).send()
      })
      timerRoutes.get<TimeRequest>('/jog-current/:hours/:minutes/:seconds', (req, res) => {
        this.timerEngine(req.params.timerId).jogCurrent(this.parseHms(req.params))
        res.code(200).send()
      })
      timerRoutes.get<GenericRequest>('/message', (req, res) => {
        this.timerEngine(req.params.timerId).setMessage('')
        res.code(200).send()
      })
      timerRoutes.get<MessageRequest>('/message/:message', (req, res) => {
        this.timerEngine(req.params.timerId).setMessage(req.params.message)
        res.code(200).send()
      })
      timerRoutes.get<GenericRequest>('/stop-sound', (req, res) => {
        this.timersOrchestrator.stopSound(req.params.timerId)
        res.code(200).send()
      })
      timerRoutes.get<TimerOptionRequest>('/option/:option/:value', (req, res) => {
        const {timerId, option, value} = req.params
        this.sendOptionResult(res, this.timersOrchestrator.setTimerOption(timerId, option, value))
      })
      timerRoutes.get<WindowOptionRequest>('/window/:windowId/option/:option/:value', (req, res) => {
        const {timerId, windowId, option, value} = req.params
        this.sendOptionResult(res, this.timersOrchestrator.setWindowOption(timerId, windowId, option, value))
      })
      // Only the file configured for the timer is served, so the browser countdown can play its end sound
      timerRoutes.get<GenericRequest>('/audio', async (req, res) => {
        const audioFile = this.timersOrchestrator.timers[req.params.timerId].settings.audioFile
        if (!audioFile) return res.code(404).send()
        try {
          await fs.access(audioFile)
        } catch {
          return res.code(404).send()
        }
        return res
          .code(200)
          .header('Content-Type', mime.getType(audioFile) ?? 'application/octet-stream')
          .header('Cache-Control', 'no-store')
          .send(createReadStream(audioFile))
      })
    }, { prefix: '/timer/:timerId' })

    /* Legacy */
    this.fastifyServer.get<TimeRequest>('/set/:hours/:minutes/:seconds', (req, res) => {
      const engine = this.firstTimerEngine()
      if (!engine) return res.code(404).send()
      engine.set(this.parseHms(req.params))
      res.code(200).send()
    })
    this.fastifyServer.get<TimeRequest>('/start/:hours/:minutes/:seconds', (req, res) => {
      const engine = this.firstTimerEngine()
      if (!engine) return res.code(404).send()
      engine.set(this.parseHms(req.params))
      engine.start()
      res.code(200).send()
    })
    this.fastifyServer.get('/start', (req, res) => {
      const engine = this.firstTimerEngine()
      if (!engine) return res.code(404).send()
      engine.start()
      res.code(200).send()
    })
    this.fastifyServer.get('/toggle-pause', (req, res) => {
      const engine = this.firstTimerEngine()
      if (!engine) return res.code(404).send()
      engine.toggleTimer()
      res.code(200).send()
    })
    this.fastifyServer.get('/pause', (req, res) => {
      const engine = this.firstTimerEngine()
      if (!engine) return res.code(404).send()
      engine.pause()
      res.code(200).send()
    })
    this.fastifyServer.get('/resume', (req, res) => {
      const engine = this.firstTimerEngine()
      if (!engine) return res.code(404).send()
      engine.resume()
      res.code(200).send()
    })
    this.fastifyServer.get('/reset', (req, res) => {
      const engine = this.firstTimerEngine()
      if (!engine) return res.code(404).send()
      engine.reset()
      res.code(200).send()
    })
    this.fastifyServer.get<TimeRequest>('/jog-set/:hours/:minutes/:seconds', (req, res) => {
      const engine = this.firstTimerEngine()
      if (!engine) return res.code(404).send()
      engine.jogSet(this.parseHms(req.params))
      res.code(200).send()
    })
    this.fastifyServer.get<TimeRequest>('/jog-current/:hours/:minutes/:seconds', (req, res) => {
      const engine = this.firstTimerEngine()
      if (!engine) return res.code(404).send()
      engine.jogCurrent(this.parseHms(req.params))
      res.code(200).send()
    })
    this.fastifyServer.get('/message', (req, res) => {
      const engine = this.firstTimerEngine()
      if (!engine) return res.code(404).send()
      engine.setMessage('')
      res.code(200).send()
    })
    this.fastifyServer.get<MessageRequest>('/message/:message', (req, res) => {
      const engine = this.firstTimerEngine()
      if (!engine) return res.code(404).send()
      engine.setMessage(req.params.message)
      res.code(200).send()
    })

    this.fastifyServer.register(async (fastify) => {
      fastify.get('/ws', { websocket: true }, (socket: WebSocket) => {
        this.sendSnapshot(socket)
        // Kept for clients built before the snapshot frame existed
        this.sendCurrentMessages(socket)
        this.sendPlayingSounds(socket)
      });
    })
  }

  sendToClients(update: AnyWebSocketUpdate): void {
    this.sendToWebSocket(update)
  }

  // Without this a client waits for the next tick before it knows any timer's state
  private sendSnapshot(socket: WebSocket): void {
    socket.send(JSON.stringify({
      type: 'snapshot',
      update: this.timersOrchestrator.buildSnapshot(),
    }))
  }

  sendToWebSocket(update: AnyWebSocketUpdate): void {
    if (!this.fastifyServer.websocketServer) {
      return;
    }
    this.fastifyServer.websocketServer.clients.forEach(function each(client: WebSocket) {
      if (client.readyState === 1) {
        client.send(JSON.stringify(update))
      }
    })
  }

  // A client connecting mid-show has missed every message already sent, so give it the current ones
  private sendCurrentMessages(socket: WebSocket): void {
    Object.keys(this.timersOrchestrator.timers).forEach(timerId => {
      const message = this.timersOrchestrator.timers[timerId].engine.message
      if (!message) return
      socket.send(JSON.stringify({
        type: 'message',
        update: { timerId, message },
      }))
    })
  }

  private sendPlayingSounds(socket: WebSocket): void {
    socket.send(JSON.stringify({
      type: 'audioState',
      update: { playingTimerIds: [...this.timersOrchestrator.playingSounds] },
    }))
  }

  setupIpc(): void {
    ipcMain.handle('server-running', () => {
      return this.buildStatusUpdateContent()
    })

    ipcMain.handle('webserver-manager', async (event, command, port) => {
      switch (command) {
        case 'stop':
          await this.stop()
          return false
        case 'start': {
          this.port = parseInt(port) ?? 6565
          return await this.start()
        }
      }
    })
  }

  async start () {
    const promise = new Promise((resolve) => {
      this.fastifyServer.listen({ port: this.port, host: '0.0.0.0' }, err => {
        if (err) {
          console.log(err)
          this.isRunning = false
          this.lastError = err.message
          this.sendIpcStatusUpdate()
          resolve(false)
          return
        }
        this.isRunning = true
        this.lastError = null
        resolve(true);
        this.sendIpcStatusUpdate()
      })
    })

    return await promise;
  }

  async stop () {
    const promise = new Promise((resolve) => {
      this.fastifyServer.close(() => {
        this.reset();
        this.isRunning = false
        this.sendIpcStatusUpdate()
        resolve(true)
      })
    })

    return await promise
  }

  sendIpcStatusUpdate() {
    this.onStatusChange?.()
    this.browserWindow.webContents.send('webserver-update', this.buildStatusUpdateContent())
  }

  buildStatusUpdateContent() {
    return {
      port: this.port,
      isRunning: this.isRunning,
      lastError: this.lastError,
    }
  }
}
