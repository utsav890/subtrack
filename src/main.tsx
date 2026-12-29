import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './services/pwaInstall'
import App from './App.tsx'
import { ErrorBoundary } from './components/ui/ErrorBoundary'

// Global error handlers: capture uncaught JS errors and unhandled promise
// rejections so they never crash the app silently. Log once and render the
// ErrorBoundary fallback instead of an unhandled white-screen crash.
window.addEventListener('error', (event) => {
  console.error('Global JS error:', event.message, event.filename, event.lineno);
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled promise rejection:', event.reason);
  event.preventDefault();
});

const rootElement = document.getElementById('root');
if (!rootElement) {
  console.error('SubTrack: #root element not found — cannot mount app.');
  throw new Error('SubTrack: #root element not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
