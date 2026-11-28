import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.js';
import './styles/index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Something went wrong while loading Dicey.',
    };
  }

  override componentDidCatch(error: Error): void {
    console.error('Dicey UI error boundary caught:', error);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <main className="screen-shell online-shell">
          <div className="online-center">
            <section className="glass-card online-card" role="alert">
              <h2 style={{ marginBottom: 8 }}>Something went wrong</h2>
              <p className="team-hint" style={{ marginBottom: 16 }}>
                {this.state.message}
              </p>
              <button
                type="button"
                className="btn-gold btn-full"
                onClick={() => window.location.reload()}
              >
                Reload Dicey
              </button>
            </section>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

// Activate non-blocking Google Fonts stylesheet without inline event handlers (CSP-safe)
const fontLink = document.getElementById('dicey-fonts') as HTMLLinkElement | null;
if (fontLink && fontLink.media !== 'all') {
  fontLink.media = 'all';
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>,
);
