import React from 'react';
import { SEO_ROUTE_LIST, type SeoPageConfig, type SeoPlayAction } from '../seo/pages.js';
import type { GameType } from '../types.js';

interface SeoLandingPageProps {
  page: SeoPageConfig;
  onNavigate: (path: string) => void;
  onPlayAction: (action: SeoPlayAction, gameType: GameType) => void;
  children?: React.ReactNode;
}

export const SeoLandingPage: React.FC<SeoLandingPageProps> = ({
  page,
  onNavigate,
  onPlayAction,
  children,
}) => {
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
        <button
          type="button"
          className="top-pill-btn room-pill-code"
          onClick={() => onPlayAction(page.primaryCta.action, page.gameType)}
        >
          PLAY NOW
        </button>
      </header>

      <article className="seo-landing-article">
        <section className="seo-landing-hero">
          <span className="sticker-tag">{page.badge}</span>
          <h1 className="seo-landing-h1">{page.h1}</h1>
          <p className="seo-landing-lead">{page.lead}</p>
          <div className="seo-landing-actions">
            <button
              type="button"
              className="seo-cta-primary"
              onClick={() => onPlayAction(page.primaryCta.action, page.gameType)}
            >
              {page.primaryCta.label}
            </button>
            <button
              type="button"
              className="seo-cta-secondary"
              onClick={() => onPlayAction(page.secondaryCta.action, page.gameType)}
            >
              {page.secondaryCta.label}
            </button>
          </div>
        </section>

        <section className="seo-grid" aria-label="Highlights">
          {page.highlights.map((item) => (
            <div key={item.title} className="seo-mini-card">
              <h2>{item.title}</h2>
              <p>{item.body}</p>
            </div>
          ))}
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

        <section className="seo-card">
          <h2 className="seo-heading">Frequently Asked Questions</h2>
          <div className="seo-faq-list">
            {page.faqs.map((faq) => (
              <details key={faq.question} className="seo-faq-item">
                <summary>{faq.question}</summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <nav className="seo-card" aria-label="More Dicey Ludo guides">
          <h2 className="seo-heading">Explore More Dicey Modes &amp; Guides</h2>
          <div className="seo-guide-links">
            <a
              href="/"
              className="seo-guide-chip"
              onClick={(event) => handleLinkClick(event, '/')}
            >
              Play Dicey Home
            </a>
            {SEO_ROUTE_LIST.filter((other) => other.path !== page.path).map((other) => (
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
