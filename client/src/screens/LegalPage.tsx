import React from 'react';
import { LEGAL_ROUTE_LIST, type LegalPageConfig } from '../legal/pages.js';

interface LegalPageProps {
  page: LegalPageConfig;
  onNavigate: (path: string) => void;
  children?: React.ReactNode;
}

export const LegalPage: React.FC<LegalPageProps> = ({ page, onNavigate, children }) => {
  const handleLinkClick = (event: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onNavigate(path);
  };

  return (
    <main className="screen-shell home-shell seo-landing-shell">
      <header className="home-header">
        <a
          href="/"
          className="top-pill-btn"
          onClick={(event) => handleLinkClick(event, '/')}
        >
          <span aria-hidden="true">←</span>
          <span>DICEY HOME</span>
        </a>
        <a
          href="mailto:support@dicey.in"
          className="top-pill-btn room-pill-code"
        >
          SUPPORT
        </a>
      </header>

      <article className="seo-landing-article">
        <section className="seo-landing-hero">
          <span className="sticker-tag">{page.badge}</span>
          <h1 className="seo-landing-h1">{page.h1}</h1>
          <p className="seo-landing-lead">{page.lead}</p>
          <p className="seo-copy">Last updated: {page.updatedAt}</p>
          {page.cta && (
            <div className="seo-landing-actions">
              <a
                href={page.cta.href}
                className="seo-cta-primary"
                onClick={(event) => handleLinkClick(event, page.cta!.href)}
              >
                {page.cta.label}
              </a>
            </div>
          )}
        </section>

        {page.sections.map((section) => (
          <section key={section.heading} className="seo-card">
            <h2 className="seo-heading">{section.heading}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph} className="seo-copy seo-copy-spaced">
                {paragraph}
              </p>
            ))}
            {section.bullets && (
              <ul className="seo-bullet-list">
                {section.bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            )}
          </section>
        ))}

        <nav className="seo-card" aria-label="Dicey legal and account links">
          <h2 className="seo-heading">Legal &amp; Support</h2>
          <div className="seo-guide-links">
            <a
              href="/"
              className="seo-guide-chip"
              onClick={(event) => handleLinkClick(event, '/')}
            >
              Play Dicey Home
            </a>
            {LEGAL_ROUTE_LIST.filter((other) => other.path !== page.path).map((other) => (
              <a
                key={other.path}
                href={other.path}
                className="seo-guide-chip"
                onClick={(event) => handleLinkClick(event, other.path)}
              >
                {other.navLabel}
              </a>
            ))}
          </div>
        </nav>
      </article>

      {children}
    </main>
  );
};
