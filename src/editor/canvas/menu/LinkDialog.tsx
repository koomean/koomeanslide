import { useShallow } from 'zustand/react/shallow';
import { Button, Dialog, t } from '../../../ui';
import { LinkRows } from '../../inspector/LinkSection';
import { selectedElements, useEditor } from '../../store';
import { useCanvas } from '../canvasStore';

/** What a click on the element does while presenting. The same fields as in the inspector, in reach from the menu. */
export function LinkDialog() {
  const open = useCanvas(s => s.linkId !== null), els = useEditor(useShallow(s => (open ? selectedElements(s) : [])));
  const close = () => useCanvas.setState({ linkId: null });
  return (
    <Dialog open={open && els.length > 0} onClose={close} title={t('Link', 'ลิงก์')} width={420} description={t('What happens when someone clicks this while you present.', 'สิ่งที่เกิดขึ้นเมื่อคลิกขณะนำเสนอ')}
      footer={<Button variant="primary" onClick={close}>{t('Done', 'เสร็จ')}</Button>}>
      <LinkRows elements={els} />
    </Dialog>
  );
}
