import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.js';
import './styles/index.css';

// Activate non-blocking Google Fonts stylesheet without inline event handlers (CSP-safe)
const fontLink = document.getElementById('dicey-fonts') as HTMLLinkElement | null;
if (fontLink && fontLink.media !== 'all') {
  fontLink.media = 'all';
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
