import { useEffect, useState } from 'react';
import { type Moment, playhead, watchTime } from './preview';

/** The playhead while it stands still. It does not follow while things play, so fields that use it stay calm. */
export function useStill(): Moment {
  const [at, setAt] = useState(playhead);
  useEffect(() => watchTime((now, playing) => {
    if (!playing) setAt(old => (old.step === now.step && old.ms === now.ms ? old : { ...now }));
  }), []);
  return at;
}

/** Whether the slide is playing. Changes only when it starts and stops. */
export function usePlaying(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => watchTime((_, playing) => setOn(playing)), []);
  return on;
}
