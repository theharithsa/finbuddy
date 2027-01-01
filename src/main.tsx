import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from 'react-error-boundary';
import App from './App';
import { initializeRum, reportRuntimeFailure } from './lib/operation-monitoring';
import { ThemeProvider } from './contexts/ThemeContext';
import { Button } from './components/ui/button';

import '@fontsource-variable/google-sans';
import './main.css';
import './styles/material.css';
import './styles/workspace.css';
import './styles/expenses.css';
import './styles/account.css';
import './styles/household.css';
import './styles/appearance.css';
import './styles/palettes.css';
import './styles/motion.css';

// Guest payment links carry a private code in the fragment.
if (!location.hash.startsWith('#pay/')) initializeRum();

const root = document.getElementById('root');
if (!root) throw new Error('Missing FinBuddy application root');

createRoot(root).render(
  <ErrorBoundary
    onError={() => {
      reportRuntimeFailure();
      window.location.replace('/errors/500.html');
    }}
    fallback={<main className="m3-empty m3-fullscreen"><h1>FinBuddy couldn’t open</h1><Button asChild><a href="/errors/500.html">Open recovery options</a></Button></main>}
  >
    <ThemeProvider defaultTheme="light" storageKey="finbuddy-ui-theme">
      {import.meta.env.MODE === 'preprod' && <div className="finbuddy-preprod-banner">Pre-production · Synthetic data only</div>}
      <App />
    </ThemeProvider>
  </ErrorBoundary>,
);
