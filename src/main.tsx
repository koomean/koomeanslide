import { createRoot } from 'react-dom/client';
import './ui/tokens.css';
import './ui/ui.css';
import './home/install'; // the browser offers installation once, early, before the home screen has loaded
import { App } from './App';
import { applyAppearance, getLang } from './ui';

applyAppearance();
// iPhones and iPads zoom into every field with small text and stay there. This stops that; pinching still zooms on them.
// Other browsers would stop pinching as well, so they keep the page as it is.
if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
  const viewport = document.querySelector<HTMLMetaElement>('meta[name=viewport]');
  if (viewport) viewport.content += ', maximum-scale=1';
}
document.documentElement.lang = getLang();
createRoot(document.getElementById('root')!).render(<App />);
