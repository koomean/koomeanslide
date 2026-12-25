import { ChevronLeft, ChevronRight, Diamond, Plus, Trash2, X } from 'lucide-react';
import type { Animation, AnimProp } from '../../model/types';
import { Button, ColorField, IconButton, Menu, NumberField, Row, Section, t } from '../../ui';
import { EasingField } from './EasingField';
import { addProp, changePickedKeys, goToKey, insideAt, keyAtPlayhead, movePickedKeys, removePickedKeys, removeProp, setPickedEasing, valueAt } from './keyCommands';
import { COLOR_PROPS, sameAt } from './keys';
import { PROPS, propInfo, seconds } from './labels';
import type { Slot } from './timing';
import { useAnimUi } from './ui';
import { useStill } from './usePlayhead';

/** One value of a property, as a number with its unit or as a colour. */
function ValueField({ prop, value, onChange, label }: { prop: AnimProp; value: number | string | undefined; onChange(v: number | string): void; label?: string }) {
  const info = propInfo(prop), scale = info.scale ?? 1;
  if (COLOR_PROPS.has(prop)) return <ColorField label={label ?? info.name} value={value === undefined ? undefined : String(value)} onChange={onChange} />;
  return <NumberField label={label ?? info.name} unit={info.unit} step={info.step} min={info.min} max={info.max} value={typeof value === 'number' ? value * scale : undefined} onChange={v => onChange(v / scale)} />;
}

/** Properties of a keyframe animation with their values at the playhead, and the keyframes that are picked. */
export function KeyframeFields({ slot }: { slot: Slot }) {
  const { anim } = slot, at = useStill(), picked = useAnimUi(s => s.keys), keys = picked.filter(k => k.anim === anim.id);
  const { share, ms, within } = insideAt(slot, at), tracks = anim.tracks ?? [];
  const free = PROPS.filter(p => !tracks.some(x => x.prop === p));
  return (
    <>
      {keys.length > 0 && <PickedKeys anim={anim} />}
      <Section title={t('Keyframes', 'คีย์เฟรม')} actions={<span className="an-actions">
        <IconButton size="s" icon={ChevronLeft} label={t('Previous keyframe', 'คีย์เฟรมก่อนหน้า')} disabled={!tracks.length} onClick={() => goToKey(anim.id, -1)} />
        <IconButton size="s" icon={ChevronRight} label={t('Next keyframe', 'คีย์เฟรมถัดไป')} disabled={!tracks.length} onClick={() => goToKey(anim.id, 1)} />
      </span>}>
        <p className="ui-hint">{within
          ? t('Values at {time}. Change one to set a keyframe there.', 'ค่าที่เวลา {time} แก้ค่าใดก็จะตั้งคีย์เฟรมตรงนั้น', { time: seconds(ms) })
          : t('Move the playhead on the time line to choose a moment. Values shown are at the {end}.', 'เลื่อนหัวอ่านบนไทม์ไลน์เพื่อเลือกเวลา ค่าที่แสดงคือค่าตอน{end}', { end: share ? t('end', 'จบ') : t('start', 'เริ่ม') })}</p>
        {tracks.map(({ prop, keys: own }) => (
          <div key={prop} className="an-prop">
            <button type="button" className={`an-diamond${own.some(k => sameAt(k.at, share)) ? ' is-on' : ''}`} onClick={() => keyAtPlayhead(anim.id, { [prop]: valueAt(anim, prop, share) })}
              aria-label={t('Set a keyframe for {name} here', 'ตั้งคีย์เฟรมของ {name} ตรงนี้', { name: propInfo(prop).name })}><Diamond size={13} aria-hidden /></button>
            <span className="an-prop-name">{propInfo(prop).name}</span>
            <ValueField prop={prop} value={valueAt(anim, prop, share)} onChange={v => keyAtPlayhead(anim.id, { [prop]: v }, `anim-key-${anim.id}-${prop}`)} />
            <IconButton size="s" icon={X} label={t('Remove {name}', 'นำ {name} ออก', { name: propInfo(prop).name })} onClick={() => removeProp(anim.id, prop)} />
          </div>
        ))}
        {!tracks.length && <p className="an-none">{t('Nothing changes yet. Add a property, or switch on recording and move the element.', 'ยังไม่มีอะไรเปลี่ยน เพิ่มคุณสมบัติ หรือเปิดการบันทึกแล้วขยับวัตถุ')}</p>}
        <Menu trigger={<Button size="s" icon={Plus} disabled={!free.length}>{t('Add property', 'เพิ่มคุณสมบัติ')}</Button>}
          items={free.map(p => ({ label: propInfo(p).name, onSelect: () => addProp(anim.id, p) }))} />
      </Section>
    </>
  );
}

function PickedKeys({ anim }: { anim: Animation }) {
  const refs = useAnimUi(s => s.keys).filter(k => k.anim === anim.id);
  const found = refs.flatMap(r => { const k = anim.tracks?.find(x => x.prop === r.prop)?.keys.find(x => sameAt(x.at, r.at)); return k ? [{ ref: r, key: k }] : []; });
  if (!found.length) return null;
  const props = new Set(found.map(f => f.ref.prop)), times = new Set(found.map(f => f.key.at)), values = new Set(found.map(f => f.key.value));
  const curves = new Set(found.map(f => JSON.stringify(f.key.easing))), own = found[0].key.easing, only = props.size === 1 ? [...props][0] : undefined;
  const time = times.size === 1 ? found[0].key.at * anim.duration : undefined;
  return (
    <Section title={found.length > 1 ? t('{n} keyframes', '{n} คีย์เฟรม', { n: found.length }) : `${propInfo(found[0].ref.prop).name}`}
      actions={<IconButton size="s" icon={Trash2} tone="danger" label={t('Delete keyframe', 'ลบคีย์เฟรม')} onClick={removePickedKeys} />}>
      <Row label={t('Time', 'เวลา')}>
        <NumberField label={t('Time from the start of the animation', 'เวลานับจากเริ่มแอนิเมชัน')} unit={t('s', 'วิ')} step={0.01} min={0} max={anim.duration / 1000} value={time === undefined ? undefined : time / 1000}
          onChange={v => movePickedKeys(v * 1000 - (time ?? found[0].key.at * anim.duration), 'anim-key-time')} />
      </Row>
      {only && <Row label={t('Value', 'ค่า')}><ValueField prop={only} value={values.size === 1 ? found[0].key.value : undefined} label={propInfo(only).name} onChange={v => changePickedKeys(k => ({ ...k, value: v }), 'anim-key-value')} /></Row>}
      <EasingField value={curves.size === 1 ? own ?? anim.easing : undefined} onChange={setPickedEasing}
        extra={{ label: t('As the animation', 'ตามแอนิเมชัน'), active: curves.size === 1 && own === undefined, pick: () => setPickedEasing(undefined) }} />
      <p className="ui-hint">{t('The curve is for the way here from the keyframe before.', 'จังหวะนี้ใช้กับช่วงจากคีย์เฟรมก่อนหน้ามาถึงตรงนี้')}</p>
    </Section>
  );
}
