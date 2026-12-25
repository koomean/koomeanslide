import { Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, getLang, NumberField, Popover, t } from '../ui';
import { clockText, elapsed, isRunning, pace, pauseTimer, resetTimer, startTimer, type ShowTimer } from './timer';

const MINUTES = [5, 10, 15, 20, 30, 45, 60];

/** Redraws at each full second of the timer, so it never skips one. */
function useSeconds(timer: ShowTimer): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let id = 0;
    const beat = () => {
      const at = Date.now();
      setNow(at);
      const passed = isRunning(timer) ? elapsed(timer, at) : at;
      id = window.setTimeout(beat, 1000 - (passed % 1000) + 4);
    };
    beat();
    return () => clearTimeout(id);
  }, [timer]);
  return Math.max(now, timer.since ?? 0);
}

/** How long the talk has taken, how much is left of the planned time, and the time of day. */
export function ConsoleTimer({ timer, onTimer }: { timer: ShowTimer; onTimer(timer: ShowTimer): void }) {
  const now = useSeconds(timer), passed = elapsed(timer, now), running = isRunning(timer), state = pace(timer, now);
  const left = timer.target === null ? null : timer.target - passed, minutes = timer.target === null ? null : Math.round(timer.target / 60_000);
  const clock = new Intl.DateTimeFormat(getLang() === 'th' ? 'th-TH' : 'en-GB', { hour: '2-digit', minute: '2-digit' }).format(now);
  // Rounded up, so a plan of ten minutes starts at 10:00 and not at 9:59.
  const main = left === null ? clockText(passed) : left < 0 ? `+${clockText(-left)}` : clockText(Math.ceil(left / 1000) * 1000);
  const label = left === null ? t('Time since the start', 'เวลาที่ผ่านไป') : left < 0 ? t('Over time', 'เกินเวลา') : t('Time left', 'เวลาที่เหลือ');
  return (
    <div className="pl-c-timer">
      <time className={`pl-c-time is-${state}`} aria-label={`${label} ${main}`} title={label}>{main}</time>
      <button type="button" className="pl-btn" aria-label={running ? t('Pause timer', 'หยุดจับเวลา') : t('Start timer', 'เริ่มจับเวลา')} title={running ? t('Pause timer', 'หยุดจับเวลา') : t('Start timer', 'เริ่มจับเวลา')}
        onClick={() => onTimer(running ? pauseTimer(timer, Date.now()) : startTimer(timer, Date.now()))}>{running ? <Pause size={18} /> : <Play size={18} />}</button>
      <button type="button" className="pl-btn" aria-label={t('Reset timer', 'เริ่มนับใหม่')} title={t('Reset timer', 'เริ่มนับใหม่')} onClick={() => onTimer(resetTimer(timer, Date.now()))}><RotateCcw size={17} /></button>
      <Popover align="center" trigger={<button type="button" className="pl-btn" aria-label={t('Planned length', 'กำหนดเวลา')} title={t('Planned length', 'กำหนดเวลา')}><Timer size={18} /></button>}>
        <div className="ui-stack">
          <strong>{t('Planned length', 'กำหนดเวลา')}</strong>
          <p className="ui-hint">{t('The timer then counts down and changes color near the end.', 'ตัวจับเวลาจะนับถอยหลัง และเปลี่ยนสีเมื่อใกล้หมดเวลา')}</p>
          <div className="pl-c-minutes">
            {MINUTES.map(m => <Button key={m} size="s" variant={m === minutes ? 'primary' : 'secondary'} onClick={() => onTimer({ ...timer, target: m * 60_000 })}>{m}</Button>)}
          </div>
          <NumberField label={t('Minutes', 'นาที')} value={minutes ?? 0} min={0} max={600} onChange={m => onTimer({ ...timer, target: m > 0 ? m * 60_000 : null })} unit={t('min', 'นาที')} />
          <Button size="s" variant="ghost" disabled={timer.target === null} onClick={() => onTimer({ ...timer, target: null })}>{t('Count up instead', 'นับเวลาขึ้นแทน')}</Button>
        </div>
      </Popover>
      <time className="pl-c-clock" title={t('Time of day', 'เวลาปัจจุบัน')}>{clock}</time>
    </div>
  );
}
