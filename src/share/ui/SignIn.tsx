import { useEffect, useRef, useState } from 'react';
import { signIn, signInForDevelopment, type Me } from '../client';
import { GoogleError, googleSignIn } from '../google';
import { Button, getLang, Spinner, t } from '../../ui';
import { shareProblem } from './problems';

/** Google's own button. A new attempt starts after an answer that the service did not accept. */
export function SignIn({ clientId, onSignedIn }: { clientId: string; onSignedIn(me: Me): void }) {
  const slot = useRef<HTMLDivElement>(null), done = useRef(onSignedIn);
  done.current = onSignedIn;
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [turn, setTurn] = useState(0);
  useEffect(() => {
    const parent = slot.current, abort = new AbortController();
    if (!parent || !clientId) return;
    // React does not know what Google puts in here, so the button gets an element of its own each time.
    const own = document.createElement('div');
    parent.append(own);
    void (async () => {
      try {
        const token = await googleSignIn(own, clientId, { signal: abort.signal, locale: getLang(), width: 260, theme: document.documentElement.dataset.theme === 'dark' ? 'filled_black' : 'outline' });
        setBusy(true);
        const me = await signIn(token);
        if (!abort.signal.aborted) done.current(me);
      } catch (e) {
        if (abort.signal.aborted || (e instanceof GoogleError && e.code === 'closed')) return;
        setError(shareProblem(e)); setBusy(false);
      }
    })();
    return () => { abort.abort(); own.remove(); };
  }, [clientId, turn]);
  return (
    <div className="sh-sign">
      <p>{t('Sign in with Google to make a link. Your name is shown with the shared slides.', 'ลงชื่อเข้าใช้ด้วย Google เพื่อสร้างลิงก์ ชื่อของคุณจะแสดงคู่กับสไลด์ที่แชร์')}</p>
      <div ref={slot} className="sh-google" hidden={busy || !!error} />
      {busy && <Spinner label={t('Signing in', 'กำลังลงชื่อเข้าใช้')} />}
      {!clientId && <p className="sh-error" role="alert">{t('Google sign-in is not set up on this server yet.', 'เซิร์ฟเวอร์นี้ยังไม่ได้ตั้งค่าการลงชื่อเข้าใช้ของ Google')}</p>}
      {error && <><p className="sh-error" role="alert">{error}</p><Button onClick={() => { setError(null); setTurn(turn + 1); }}>{t('Try again', 'ลองอีกครั้ง')}</Button></>}
      {import.meta.env.DEV && <DevSignIn onSignedIn={onSignedIn} />}
    </div>
  );
}

function DevSignIn({ onSignedIn }: { onSignedIn(me: Me): void }) {
  const [error, setError] = useState('');
  return (
    <div className="sh-dev">
      <Button size="s" onClick={() => { signInForDevelopment('Dev').then(onSignedIn, e => setError(shareProblem(e))); }}>{t('Sign in for development', 'ลงชื่อเข้าใช้สำหรับนักพัฒนา')}</Button>
      {error && <span className="sh-error">{error}</span>}
    </div>
  );
}
