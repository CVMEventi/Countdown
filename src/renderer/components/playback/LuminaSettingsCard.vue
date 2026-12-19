<template>
  <div class="flex flex-col gap-1">
    <div class="flex items-center gap-1">
      <p>Host</p>
      <InfoTip text="The computer running Lumina. Countdown subscribes to its OSC feedback, so nothing has to be set up in Lumina. Leave empty to only listen, for a feedback target set in Lumina's Show settings → OSC & MIDI." />
    </div>
    <input
      @click="($event.target as HTMLInputElement).select()"
      @focus="($event.target as HTMLInputElement).select()"
      v-model="config.host"
      placeholder="Only listen"
      class="input w-full">

    <p :id="`luminaFollow-${uid}`">Follow</p>
    <select v-model="config.follow" :aria-labelledby="`luminaFollow-${uid}`" class="input p-2 w-full">
      <option value="cue">Cue list</option>
      <option value="board">Board (media launched last)</option>
      <option value="layer">One board layer</option>
      <option value="timeline">One timeline</option>
    </select>

    <template v-if="config.follow !== 'board'">
      <div class="flex items-center gap-1">
        <p>{{ targetLabel }}</p>
        <InfoTip :text="targetHelp" />
      </div>
      <input
        @click="($event.target as HTMLInputElement).select()"
        @focus="($event.target as HTMLInputElement).select()"
        v-model="config.target"
        :placeholder="targetPlaceholder"
        class="input w-full">
    </template>

    <details class="mt-3 pt-3 border-t border-zinc-700">
      <summary class="uppercase text-sm text-zinc-400 cursor-pointer select-none">Advanced</summary>
      <div class="flex flex-col gap-1 mt-2">
        <p>Lumina OSC port</p>
        <input
          @click="($event.target as HTMLInputElement).select()"
          @focus="($event.target as HTMLInputElement).select()"
          v-model.number="config.port"
          :placeholder="String(DEFAULT_LUMINA_CONFIG.port)"
          class="input w-full">

        <div class="flex items-center gap-1">
          <p>Listen port</p>
          <InfoTip text="The local port Lumina's feedback arrives on. Sources sharing it share one socket. When only listening, give Lumina this machine and port as a feedback target." />
        </div>
        <input
          @click="($event.target as HTMLInputElement).select()"
          @focus="($event.target as HTMLInputElement).select()"
          v-model.number="config.listenPort"
          class="input w-full">

        <div class="flex items-center gap-1">
          <p>Silence timeout (ms)</p>
          <InfoTip text="Lumina resends what is playing or paused about once a second. If nothing arrives for this long Lumina is treated as gone and the timers go back to their own count." />
        </div>
        <input
          v-no-wheel
          type="number"
          min="1500"
          @click="($event.target as HTMLInputElement).select()"
          @focus="($event.target as HTMLInputElement).select()"
          v-model.number="config.timeout"
          class="input w-full">

        <div class="flex items-center gap-1 mt-2">
          <CheckBox :id="`luminaLogMessages-${uid}`" v-model="config.logMessages">Log every OSC message</CheckBox>
          <InfoTip text="Prints each packet Lumina sends to the app console. Leave off in production: Lumina reports the whole show." />
        </div>
      </div>
    </details>
  </div>
</template>

<script lang="ts" setup>
import CheckBox from '@common/components/CheckBox.vue'
import {computed, useId} from 'vue'
import {DEFAULT_LUMINA_CONFIG, LuminaProviderConfig} from '@common/playback.ts'
import InfoTip from '../InfoTip.vue'
import {vNoWheel} from '@common/directives/noWheel.ts'

const config = defineModel<LuminaProviderConfig>({required: true})
// Several sources of one kind can be on screen at once, so the label ids have to differ
const uid = useId()

const targetLabel = computed(() => ({cue: 'Cue', layer: 'Layer', timeline: 'Timeline'}[config.value.follow as string] ?? ''))

const targetPlaceholder = computed(() => ({
  cue: 'Any playing cue',
  layer: 'Layer number or name',
  timeline: 'Timeline number or name',
}[config.value.follow as string] ?? ''))

const targetHelp = computed(() => ({
  cue: 'Leave empty to follow the media or timeline cue playing: a fade or wait fired after it does not take over. Give a cue number to pin this source to that cue.',
  layer: 'A layer number counted from 1, its name, or layer:N counted from 0 as Millumin does.',
  timeline: 'A timeline number counted from 1, or its name.',
}[config.value.follow as string] ?? ''))
</script>
