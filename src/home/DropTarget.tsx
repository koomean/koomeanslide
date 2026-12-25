import { useEffect, useState } from 'react';
import { t } from '../ui';

const carriesFiles = (e: DragEvent): boolean => [...(e.dataTransfer?.types ?? [])].includes('Files');

/** The whole page takes files. A frame shows that while something is held over it. */
export function DropTarget({ onFile }: { onFile(file: File): void }) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    // Moving between two elements leaves one after entering the other, so the frame waits a moment before it goes.
    let leaving = 0;
    const onOver = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'copy';
      clearTimeout(leaving);
      setOver(true);
    };
    const onLeave = () => { clearTimeout(leaving); leaving = window.setTimeout(() => setOver(false), 120); };
    const onDrop = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      clearTimeout(leaving);
      setOver(false);
      const file = e.dataTransfer?.files[0];
      if (file) onFile(file);
    };
    window.addEventListener('dragenter', onOver);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      clearTimeout(leaving);
      window.removeEventListener('dragenter', onOver); window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave); window.removeEventListener('drop', onDrop);
    };
  }, [onFile]);
  return over ? <div className="hm-drop" role="status"><p>{t('Drop the file to open it', 'ปล่อยไฟล์เพื่อเปิด')}</p></div> : null;
}
