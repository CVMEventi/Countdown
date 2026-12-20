import {beforeEach, describe, expect, it, vi} from 'vitest'

const omt = vi.hoisted(() => ({
  fail: null as Error | null,
  senders: [] as Array<{send: ReturnType<typeof vi.fn>, destroy: ReturnType<typeof vi.fn>, connections: number}>,
}))

vi.mock('openmediatransport', () => ({
  FrameType: {Video: 2},
  Codec: {BGRA: 0x41524742},
  VideoFlags: {Alpha: 2},
  Sender: class {
    send = vi.fn()
    destroy = vi.fn()
    connections = 0
    constructor() {
      if (omt.fail) throw omt.fail
      omt.senders.push(this)
    }
  },
}))

import OMTManager from '../../main/Remotes/OMT.ts'

const image = {
  getSize: () => ({width: 4, height: 2}),
  toBitmap: () => Buffer.alloc(4 * 2 * 4),
} as unknown as Electron.NativeImage

beforeEach(() => {
  omt.fail = null
  omt.senders = []
})

describe('OMTManager', () => {
  it('keeps working without a sender when OMT cannot start', async () => {
    omt.fail = Object.assign(new Error('Avahi daemon not running'), {code: 'ERR_OMT_NO_AVAHI'})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const manager = new OMTManager('Countdown Timer-1')

    expect(() => manager.start()).not.toThrow()
    expect(manager.omtSender).toBeNull()
    expect(manager.hasConnections()).toBe(false)
    await expect(manager.sendFrame(image)).resolves.toBeUndefined()
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })

  it('sends a BGRA frame with alpha', async () => {
    const manager = new OMTManager('Countdown Timer-1')
    manager.start()
    const sender = omt.senders[0]
    sender.send.mockResolvedValue(100)

    await manager.sendFrame(image)

    expect(sender.send).toHaveBeenCalledWith(expect.objectContaining({
      type: 2, codec: 0x41524742, flags: 2, width: 4, height: 2, stride: 16, timestamp: BigInt(-1),
    }))
  })

  it('skips frames while the previous one is still being sent', async () => {
    const manager = new OMTManager('Countdown Timer-1')
    manager.start()
    const sender = omt.senders[0]
    let finish: (bytes: number) => void = () => {}
    sender.send.mockReturnValueOnce(new Promise<number>(resolve => { finish = resolve }))

    const first = manager.sendFrame(image)
    await manager.sendFrame(image)
    expect(sender.send).toHaveBeenCalledTimes(1)

    finish(100)
    await first
    sender.send.mockResolvedValue(100)
    await manager.sendFrame(image)
    expect(sender.send).toHaveBeenCalledTimes(2)
  })

  it('logs a failed send and sends the next frame', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const manager = new OMTManager('Countdown Timer-1')
    manager.start()
    const sender = omt.senders[0]
    sender.send.mockRejectedValueOnce(new Error('boom')).mockResolvedValue(100)

    await expect(manager.sendFrame(image)).resolves.toBeUndefined()
    expect(error).toHaveBeenCalled()
    await manager.sendFrame(image)
    expect(sender.send).toHaveBeenCalledTimes(2)
    error.mockRestore()
  })

  it('destroys the sender on stop', () => {
    const manager = new OMTManager('Countdown Timer-1')
    manager.start()
    manager.stop()
    expect(omt.senders[0].destroy).toHaveBeenCalledOnce()
    expect(manager.omtSender).toBeNull()
    manager.stop()
    expect(omt.senders[0].destroy).toHaveBeenCalledOnce()
  })
})
