import { AArrowDown, AArrowUp } from 'lucide-react';
import { useState } from 'react';
import { t } from '../ui';
import { NOTE_SIZES, recallNotesSize, rememberNotesSize } from './consoleMemory';

/** The notes of one slide, in a size that can be read from where the presenter stands. */
export function ConsoleNotes({ notes }: { notes: string }) {
  const [size, setSize] = useState(recallNotesSize), at = NOTE_SIZES.indexOf(size), text = notes.trim();
  const change = (by: number) => { const next = NOTE_SIZES[at + by]; if (next) { setSize(next); rememberNotesSize(next); } };
  return (
    <section className="pl-c-notes" aria-label={t('Speaker notes', 'บันทึกผู้พูด')}>
      <header>
        <h2>{t('Speaker notes', 'บันทึกผู้พูด')}</h2>
        <button type="button" className="pl-btn" disabled={at <= 0} aria-label={t('Smaller notes', 'ลดขนาดตัวอักษร')} title={t('Smaller notes', 'ลดขนาดตัวอักษร')} onClick={() => change(-1)}><AArrowDown size={20} /></button>
        <button type="button" className="pl-btn" disabled={at >= NOTE_SIZES.length - 1} aria-label={t('Larger notes', 'เพิ่มขนาดตัวอักษร')} title={t('Larger notes', 'เพิ่มขนาดตัวอักษร')} onClick={() => change(1)}><AArrowUp size={20} /></button>
      </header>
      {/* Focusable, so the keyboard can scroll it. */}
      <div className="pl-c-notes-text" tabIndex={text ? 0 : undefined} style={{ fontSize: size }}>
        {text || <span className="pl-c-none">{t('No notes for this slide.', 'สไลด์นี้ไม่มีบันทึก')}</span>}
      </div>
    </section>
  );
}
