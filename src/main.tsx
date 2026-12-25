import { createRoot } from 'react-dom/client';
import './ui/tokens.css';
import './ui/ui.css';
import './home/install'; // the browser offers installation once, early, before the home screen has loaded
import { App } from './App';
import { applyAppearance, getLang } from './ui';

applyAppearance();
document.documentElement.lang = getLang();
createRoot(document.getElementById('root')!).render(<App />);
