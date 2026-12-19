import { describe, it, expect, beforeEach } from 'vitest';
import { LuminaTracker, luminaKey, luminaKeyPart, luminaPrefix } from '../../main/Playback/providers/lumina/luminaOsc.ts';
import type { LuminaStateOptions } from '../../main/Playback/providers/lumina/luminaOsc.ts';

describe('luminaKeyPart', () => {
  it('turns spaces and punctuation into _ as Lumina does', () => {
    expect(luminaKeyPart('Main screen')).toBe('Main_screen');
    expect(luminaKeyPart('12.5')).toBe('12.5');
    expect(luminaKeyPart('Città/2')).toBe('Città_2');
  });
});

describe('luminaKey', () => {
  it('strips the /lumina/ prefix', () => {
    expect(luminaKey('/lumina/cue/playing/elapsed')).toBe('cue/playing/elapsed');
  });

  it('ignores other addresses', () => {
    expect(luminaKey('/millumin/layer:0/media/time')).toBeNull();
    expect(luminaKey('/lumina/')).toBeNull();
  });
});

describe('luminaPrefix', () => {
  it('follows the playing content cue, or pins one', () => {
    expect(luminaPrefix('cue', '')).toBe('cue/playing');
    expect(luminaPrefix('cue', ' 3 ')).toBe('cue/3');
  });

  it('maps the board, layers and timelines', () => {
    expect(luminaPrefix('board', 'ignored')).toBe('board');
    expect(luminaPrefix('layer', 'Main screen')).toBe('layer/Main_screen');
    expect(luminaPrefix('layer', '2')).toBe('layer/2');
    expect(luminaPrefix('layer', 'layer:0')).toBe('layer:0');
    expect(luminaPrefix('timeline', 'Act 1')).toBe('timeline/Act_1');
  });

  it('has nothing to follow for a layer or timeline left blank', () => {
    expect(luminaPrefix('layer', '')).toBeNull();
    expect(luminaPrefix('timeline', '  ')).toBeNull();
  });
});

describe('LuminaTracker', () => {
  let tracker: LuminaTracker;
  let now: number;
  const cue: LuminaStateOptions = {follow: 'cue', target: '', timeoutMs: 2500};

  beforeEach(() => {
    tracker = new LuminaTracker();
    now = 1000;
  });

  function send(key: string, ...args: unknown[]) {
    tracker.handleMessage(`/lumina/${key}`, args, now);
  }

  function timing(prefix: string, elapsed: number, duration: number) {
    send(`${prefix}/elapsed`, elapsed);
    send(`${prefix}/duration`, duration);
    send(`${prefix}/remaining`, duration < 0 ? -1 : Math.max(0, duration - elapsed));
  }

  function playCue(number: string, name: string, elapsed: number, duration: number, paused = 0) {
    send('cue/playing', number, name);
    timing('cue/playing', elapsed, duration);
    send('cue/playing/paused', paused);
  }

  it('reports the playing content cue', () => {
    playCue('1', 'Opening video', 15.2, 60);

    expect(tracker.state(now, cue)).toMatchObject({
      title: 'Opening video',
      remainingSeconds: 45,
      totalSeconds: 60,
      isRunning: true,
      isLooping: false,
      media: {cue_number: '1', cue_name: 'Opening video'},
    });
  });

  it('reports a paused cue as not running', () => {
    playCue('1', 'Opening video', 15, 60, 1);
    expect(tracker.state(now, cue)).toMatchObject({remainingSeconds: 45, isRunning: false});
  });

  it('names an unnamed cue by its number', () => {
    playCue('4', '', 0, 30);
    expect(tracker.state(now, cue)?.title).toBe('Cue 4');
  });

  it('reports nothing when no content cue plays', () => {
    send('cue/playing', '', '');
    send('cue/playing/remaining', -1);
    expect(tracker.state(now, cue)).toBeNull();
  });

  it('lets go at once when the time is sent as -1', () => {
    playCue('1', 'Opening video', 15, 60);
    expect(tracker.state(now, cue)).not.toBeNull();

    send('cue/playing/remaining', -1);
    expect(tracker.state(now, cue)).toBeNull();
  });

  it('lets go when Lumina falls silent, paused or not', () => {
    playCue('1', 'Opening video', 15, 60, 1);

    now += 2400;
    expect(tracker.state(now, cue)).not.toBeNull();

    now += 200;
    expect(tracker.state(now, cue)).toBeNull();
  });

  it('keeps a paused cue alive on the once-a-second resend', () => {
    playCue('1', 'Opening video', 15, 60, 1);
    for (let i = 0; i < 10; i++) {
      now += 1000;
      playCue('1', 'Opening video', 15, 60, 1);
    }
    expect(tracker.state(now, cue)).toMatchObject({remainingSeconds: 45, isRunning: false});
  });

  it('has no countdown for something without a length', () => {
    playCue('2', 'Still', 3, -1);
    expect(tracker.state(now, cue)).toBeNull();
  });

  it('never shows more than the whole during a pre-wait', () => {
    playCue('3', 'Late video', -2, 60);
    expect(tracker.state(now, cue)?.remainingSeconds).toBe(60);
  });

  it('gives a new clip id when another cue plays, or the same one starts again', () => {
    playCue('1', 'Opening video', 10, 60);
    const first = tracker.state(now, cue)!.clipId;

    now += 1000;
    playCue('1', 'Opening video', 11, 60);
    expect(tracker.state(now, cue)!.clipId).toBe(first);

    playCue('2', 'Second video', 0, 30);
    const second = tracker.state(now, cue)!.clipId;
    expect(second).not.toBe(first);

    now += 1000;
    playCue('2', 'Second video', 0.5, 30);
    tracker.state(now, cue);
    playCue('2', 'Second video', 0, 30);
    // Not a restart: a tenth of a second back is rounding, not a new start
    expect(tracker.state(now, cue)!.clipId).toBe(second);

    now += 5000;
    playCue('2', 'Second video', 20, 30);
    tracker.state(now, cue);
    playCue('2', 'Second video', 0, 30);
    expect(tracker.state(now, cue)!.clipId).not.toBe(second);
  });

  it('follows one pinned cue by its own keys', () => {
    const pinned: LuminaStateOptions = {follow: 'cue', target: '3', timeoutMs: 2500};
    playCue('5', 'Something else', 0, 100);
    send('cue/3/name', 'Interview bed');
    send('cue/3/state', 'paused');
    timing('cue/3', 20, 120);

    expect(tracker.state(now, pinned)).toMatchObject({
      title: 'Interview bed',
      remainingSeconds: 100,
      totalSeconds: 120,
      isRunning: false,
      media: {cue_number: '3', cue_name: 'Interview bed'},
    });
  });

  it('follows the board', () => {
    send('board/current', 2, 'Storm night');
    send('board/clip', 'storm.mov');
    send('board/paused', 0);
    timing('board', 30, 90);

    expect(tracker.state(now, {follow: 'board', target: '', timeoutMs: 2500})).toMatchObject({
      title: 'storm.mov',
      remainingSeconds: 60,
      totalSeconds: 90,
      isRunning: true,
      media: {clip: 'storm.mov', column: 'Storm night'},
    });
  });

  it('follows one layer by name, number or Millumin form', () => {
    for (const prefix of ['layer/Main_screen', 'layer/1', 'layer:0']) {
      send(`${prefix}/clip`, 'loop.mov');
      send(`${prefix}/column`, 1, 'Intro');
      send(`${prefix}/paused`, 1);
      timing(prefix, 4, 10);
    }

    for (const target of ['Main screen', '1', 'layer:0']) {
      expect(tracker.state(now, {follow: 'layer', target, timeoutMs: 2500})).toMatchObject({
        title: 'loop.mov',
        remainingSeconds: 6,
        isRunning: false,
        media: {clip: 'loop.mov', column: 'Intro', layer: target},
      });
    }
  });

  it('follows one timeline', () => {
    send('timeline/Act_1/state', 'playing');
    timing('timeline/Act_1', 100, 600);
    send('timeline/2/state', 'paused');
    timing('timeline/2', 10, 60);

    expect(tracker.state(now, {follow: 'timeline', target: 'Act 1', timeoutMs: 2500})).toMatchObject({
      title: 'Act 1', remainingSeconds: 500, totalSeconds: 600, isRunning: true, media: {timeline: 'Act 1'},
    });
    expect(tracker.state(now, {follow: 'timeline', target: '2', timeoutMs: 2500})).toMatchObject({
      title: 'Timeline 2', isRunning: false,
    });
  });

  it('reports nothing for a layer or timeline left blank', () => {
    timing('layer/1', 1, 10);
    expect(tracker.state(now, {follow: 'layer', target: '', timeoutMs: 2500})).toBeNull();
  });

  it('forgets everything on clear', () => {
    playCue('1', 'Opening video', 15, 60);
    tracker.clear();
    expect(tracker.state(now, cue)).toBeNull();
    expect(tracker.snapshot()).toEqual({});
  });
});
