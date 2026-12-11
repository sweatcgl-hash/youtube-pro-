import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { registerAppServiceWorker } from './hooks/usePWAInstall';
import './index.css';

registerAppServiceWorker();
createRoot(document.getElementById('root')!).render(<App />);
