import { createRoot } from 'react-dom/client';
import './ui/tokens.css';
import './ui/ui.css';
import { App } from './App';
import { applyAppearance, getLang } from './ui';

applyAppearance();
document.documentElement.lang = getLang();
createRoot(document.getElementById('root')!).render(<App />);
