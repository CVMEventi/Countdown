import {GRANDSHOW_PROVIDER_ID, LUMINA_PROVIDER_ID, MILLUMIN_PROVIDER_ID, OSCPOINT_PROVIDER_ID, QLAB_PROVIDER_ID, VMIX_PROVIDER_ID} from "@common/playback.ts";
import type {PlaybackProviderFactory} from "../PlaybackProvider.ts";
import {VMixProvider} from "./vmix/VMixProvider.ts";
import {MilluminProvider} from "./millumin/MilluminProvider.ts";
import {QLabProvider} from "./qlab/QLabProvider.ts";
import {OscPointProvider} from "./oscpoint/OscPointProvider.ts";
import {GrandShowProvider} from "./grandshow/GrandShowProvider.ts";
import {LuminaProvider} from "./lumina/LuminaProvider.ts";

// The one main process file a new provider has to touch, alongside its meta in common/playback.ts
export const playbackProviderFactories: {[providerId: string]: PlaybackProviderFactory} = {
  [VMIX_PROVIDER_ID]: (context) => new VMixProvider(context),
  [MILLUMIN_PROVIDER_ID]: (context) => new MilluminProvider(context),
  [QLAB_PROVIDER_ID]: (context) => new QLabProvider(context),
  [OSCPOINT_PROVIDER_ID]: (context) => new OscPointProvider(context),
  [GRANDSHOW_PROVIDER_ID]: (context) => new GrandShowProvider(context),
  [LUMINA_PROVIDER_ID]: (context) => new LuminaProvider(context),
}
