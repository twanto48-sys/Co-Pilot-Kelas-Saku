import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AutoUpdateBanner } from './components/AutoUpdateBanner.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { setupAutoUpdate } from './utils/autoUpdate.ts';
import './index.css';

setupAutoUpdate();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
    <AutoUpdateBanner />
  </ErrorBoundary>
);
