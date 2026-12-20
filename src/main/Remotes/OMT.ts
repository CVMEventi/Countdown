import { Sender, FrameType, Codec, VideoFlags, type MediaFrame } from "openmediatransport";
import os from "os";
import ImageBufferAdjustment from "../Utilities/ImageBufferAdjustment.js";
import NativeImage = Electron.NativeImage;

export default class OMTManager {
  name = "";
  omtSender: Sender | null = null;
  private sending = false;

  constructor(name: string) {
    this.name = name;
  }

  start() {
    if (this.omtSender) return;
    try {
      this.omtSender = new Sender(this.name);
    } catch (e) {
      // e.g. Linux without a running Avahi daemon (ERR_OMT_NO_AVAHI), or a
      // platform libomt does not support: the timer keeps working without OMT.
      console.error(`OMT: could not start "${this.name}":`, e);
    }
  }

  stop() {
    const sender = this.omtSender;
    if (!sender) return;
    this.omtSender = null;
    // Returns at once; the native sender goes once a frame in flight is sent.
    sender.destroy();
  }

  async sendFrame(image: NativeImage) {
    const sender = this.omtSender;
    // Skip this frame while the previous one is still being encoded and sent.
    if (!sender || this.sending) return;

    const size = image.getSize();
    const buffer = image.toBitmap();

    if (os.endianness() === "BE") {
      ImageBufferAdjustment.ARGBtoBGRA(buffer);
    }

    const frame: MediaFrame = {
      type: FrameType.Video,
      timestamp: BigInt(-1),
      codec: Codec.BGRA,
      flags: VideoFlags.Alpha,
      width: size.width,
      height: size.height,
      stride: size.width * 4,
      frameRateN: 30,
      frameRateD: 1,
      aspectRatio: size.width / size.height,
      data: buffer,
    };

    this.sending = true;
    try {
      await sender.send(frame);
    } catch (e) {
      // Callers fire this from a timer without handling rejections.
      console.error(`OMT: could not send a frame for "${this.name}":`, e);
    } finally {
      this.sending = false;
    }
  }

  hasConnections(): boolean {
    if (!this.omtSender) return false;
    return this.omtSender.connections > 0;
  }
}
