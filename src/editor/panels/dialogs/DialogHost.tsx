import { lazy, Suspense } from 'react';
import type { Deck } from '../../../model/types';
import { openDialog, useUi } from '../uiStore';

const SizeDialog = lazy(() => import('./SizeDialog'));
const VersionsDialog = lazy(() => import('./VersionsDialog'));
const ImportSlidesDialog = lazy(() => import('./ImportSlidesDialog'));
const TemplateDialog = lazy(() => import('./TemplateDialog'));
const ShortcutsDialog = lazy(() => import('./ShortcutsDialog'));
const ShareDialog = lazy(() => import('../../../share/ShareDialog').then(m => ({ default: m.ShareDialog })));
const ExportDialog = lazy(() => import('../../../exporters/ExportDialog').then(m => ({ default: m.ExportDialog })));

const close = () => openDialog(null);

/** One dialog at a time. Each is loaded when it is first opened. */
export function DialogHost({ onRestored }: { onRestored(deck: Deck): void }) {
  const dialog = useUi(s => s.dialog);
  if (!dialog) return null;
  return (
    <Suspense fallback={null}>
      {dialog === 'size' && <SizeDialog onClose={close} />}
      {dialog === 'versions' && <VersionsDialog onClose={close} onRestored={onRestored} />}
      {dialog === 'import' && <ImportSlidesDialog onClose={close} />}
      {dialog === 'template' && <TemplateDialog onClose={close} />}
      {dialog === 'shortcuts' && <ShortcutsDialog onClose={close} />}
      {dialog === 'share' && <ShareDialog open onClose={close} />}
      {dialog === 'export' && <ExportDialog open onClose={close} />}
    </Suspense>
  );
}
