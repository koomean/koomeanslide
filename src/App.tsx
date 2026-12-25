import { Component, lazy, Suspense, type ReactNode } from 'react';
import { Route, Switch } from 'wouter';
import { Button, ConfirmHost, EmptyState, Spinner, t, ToastHost, TooltipProvider, useLang } from './ui';
import { UpdatePrompt } from './UpdatePrompt';

const HomePage = lazy(() => import('./home/HomePage'));
const EditorPage = lazy(() => import('./editor/EditorPage'));
const PlayPage = lazy(() => import('./player/PlayPage'));
const ConsolePage = lazy(() => import('./player/ConsolePage'));
const AiPage = lazy(() => import('./ai/AiPage'));
const SharedPage = lazy(() => import('./player/SharedPage'));

export function App() {
  const lang = useLang();
  return (
    <TooltipProvider key={lang}>
      <Crash>
        <Suspense fallback={<div className="app-loading"><Spinner label={t('Opening', 'กำลังเปิด')} /></div>}>
          <Switch>
            <Route path="/"><HomePage /></Route>
            <Route path="/ai"><AiPage /></Route>
            <Route path="/edit/:id">{p => <EditorPage key={p.id} id={p.id} />}</Route>
            <Route path="/play/:id">{p => <PlayPage id={p.id} />}</Route>
            <Route path="/console/:id">{p => <ConsolePage id={p.id} />}</Route>
            <Route path="/s/:id">{p => <SharedPage id={p.id} />}</Route>
            <Route><NotFound /></Route>
          </Switch>
        </Suspense>
      </Crash>
      <ConfirmHost />
      <ToastHost />
      <UpdatePrompt />
    </TooltipProvider>
  );
}

function NotFound() {
  return <div className="app-loading"><EmptyState title={t('This page does not exist', 'ไม่พบหน้านี้')} action={<Button variant="primary" onClick={() => location.assign('/')}>{t('Go to your slides', 'ไปที่งานของคุณ')}</Button>} /></div>;
}

/** Decks are saved as you work, so reloading after a crash is safe. */
class Crash extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error(error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="app-loading">
        <EmptyState title={t('Something stopped working', 'มีบางอย่างหยุดทำงาน')} action={<Button variant="primary" onClick={() => location.reload()}>{t('Reload', 'โหลดใหม่')}</Button>}>
          {t('Your work is saved on this device. Reload to continue.', 'งานของคุณบันทึกไว้ในเครื่องนี้แล้ว โหลดใหม่เพื่อทำต่อ')}
        </EmptyState>
      </div>
    );
  }
}
