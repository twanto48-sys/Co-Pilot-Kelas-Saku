import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AutoUpdateBanner } from './components/AutoUpdateBanner.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { setupAutoUpdate } from './utils/autoUpdate.ts';
import './index.css';

setupAutoUpdate();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
    <OfflineIndicator />
    <AutoUpdateBanner />
  </ErrorBoundary>
);
