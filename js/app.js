import { startRouter } from './router.js';
import { renderSplash } from './pages/splash.js';
import { renderNewSession } from './pages/newSession.js';
import { renderSession } from './pages/session.js';
import { renderHistory } from './pages/history.js';
import { renderSessionDetail } from './pages/sessionDetail.js';
import { renderSettings } from './pages/settings.js';

const root = document.getElementById('app');

startRouter(root, [
  { pattern: '/', render: renderSplash },
  { pattern: '/new', render: renderNewSession },
  { pattern: '/session/:id', render: renderSession },
  { pattern: '/history', render: renderHistory },
  { pattern: '/history/:id', render: renderSessionDetail },
  { pattern: '/settings', render: renderSettings }
]);

// Service worker registration — only when served over a secure context.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW registration failed', err));
  });
}
