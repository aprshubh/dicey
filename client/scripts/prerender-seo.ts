import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HOME_FAQS,
  HOME_SEO_META,
  SEO_ROUTE_LIST,
  SITE_ORIGIN,
  buildHomeStructuredData,
  buildPageStructuredData,
  type SeoPageConfig,
} from '../src/seo/pages.js';
import { LEGAL_ROUTE_LIST, type LegalPageConfig } from '../src/legal/pages.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, '../dist');
const templatePath = path.join(distDir, 'index.html');

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function replaceMetaTag(html: string, pattern: RegExp, replacement: string): string {
  if (!pattern.test(html)) {
    throw new Error(`Expected template tag matching ${pattern} was not found in dist/index.html`);
  }
  return html.replace(pattern, replacement);
}

function renderHomeFallbackMarkup(): string {
  const faqItems = HOME_FAQS.map(
    (faq) =>
      `<details class="seo-faq-item"><summary>${escapeHtml(faq.question)}</summary><p>${escapeHtml(faq.answer)}</p></details>`,
  ).join('');

  const guideLinks = SEO_ROUTE_LIST.map(
    (page) => `<a href="${escapeHtml(page.path)}" class="seo-guide-chip">${escapeHtml(page.navLabel)}</a>`,
  ).join('');

  return `<main class="screen-shell home-shell">
  <section class="home-seo" aria-labelledby="about-dicey-heading">
    <div class="seo-card">
      <h1 id="about-dicey-heading" class="seo-heading">Dicey — Play Ludo &amp; Snakes and Ladders Online Free</h1>
      <p class="seo-copy">${escapeHtml(HOME_SEO_META.description)}</p>
    </div>
    <div class="seo-grid">
      <article class="seo-mini-card">
        <h3>Online Multiplayer &amp; Live Chat</h3>
        <p>Create or join real-time 2 to 4 player Ludo (classic &amp; 2v2 teams) and Snakes &amp; Ladders rooms with built-in live room chat.</p>
      </article>
      <article class="seo-mini-card">
        <h3>Snakes &amp; Ladders (Saamp Seedhi)</h3>
        <p>Race from 1 to 100 in classic Snakes &amp; Ladders / Chutes &amp; Ladders with Classic or Open-on-6 rules, online or offline.</p>
      </article>
      <article class="seo-mini-card">
        <h3>VS Computer &amp; Pass &amp; Play</h3>
        <p>Play free offline Ludo and Saamp Seedhi against smart AI bots or pass one phone around in Hot Seat mode with zero sign-up required.</p>
      </article>
    </div>
    <div class="seo-card">
      <h2 class="seo-heading">Dicey Online Ludo &amp; Snakes and Ladders — FAQ</h2>
      <div class="seo-faq-list">${faqItems}</div>
    </div>
    <div class="seo-card">
      <h2 class="seo-heading">Explore Dicey Modes &amp; Guides</h2>
      <nav class="seo-guide-links" aria-label="Dicey Ludo and Snakes and Ladders guides">${guideLinks}</nav>
    </div>
  </section>
</main>`;
}

function renderSeoPageFallbackMarkup(page: SeoPageConfig): string {
  const highlights = page.highlights
    .map(
      (item) =>
        `<div class="seo-mini-card"><h2>${escapeHtml(item.title)}</h2><p>${escapeHtml(item.body)}</p></div>`,
    )
    .join('');

  const sections = page.sections
    .map((section) => {
      const paragraphs = section.paragraphs
        .map((paragraph) => `<p class="seo-copy seo-copy-spaced">${escapeHtml(paragraph)}</p>`)
        .join('');
      const bullets = section.bullets
        ? `<ul class="seo-bullet-list">${section.bullets.map((bullet) => `<li>${escapeHtml(bullet)}</li>`).join('')}</ul>`
        : '';
      return `<section class="seo-card"><h2 class="seo-heading">${escapeHtml(section.heading)}</h2>${paragraphs}${bullets}</section>`;
    })
    .join('');

  const faqs = page.faqs
    .map(
      (faq) =>
        `<details class="seo-faq-item"><summary>${escapeHtml(faq.question)}</summary><p>${escapeHtml(faq.answer)}</p></details>`,
    )
    .join('');

  const relatedLinks = SEO_ROUTE_LIST.filter((other) => other.path !== page.path)
    .map(
      (other) =>
        `<a href="${escapeHtml(other.path)}" class="seo-guide-chip">${escapeHtml(other.navLabel)}</a>`,
    )
    .join('');

  const playNowHref =
    page.gameType === 'snakes_and_ladders'
      ? '/online/create?game=snakes-and-ladders'
      : '/online/create';

  return `<main class="screen-shell home-shell seo-landing-shell">
  <header class="home-header">
    <a href="/" class="top-pill-btn"><span>←</span><span>DICEY HOME</span></a>
    <a href="${playNowHref}" class="top-pill-btn room-pill-code">PLAY NOW</a>
  </header>
  <article class="seo-landing-article">
    <section class="seo-landing-hero">
      <span class="sticker-tag">${escapeHtml(page.badge)}</span>
      <h1 class="seo-landing-h1">${escapeHtml(page.h1)}</h1>
      <p class="seo-landing-lead">${escapeHtml(page.lead)}</p>
    </section>
    <section class="seo-grid" aria-label="Highlights">${highlights}</section>
    ${sections}
    <section class="seo-card">
      <h2 class="seo-heading">Frequently Asked Questions</h2>
      <div class="seo-faq-list">${faqs}</div>
    </section>
    <nav class="seo-card" aria-label="More Dicey Ludo guides">
      <h2 class="seo-heading">Explore More Dicey Modes &amp; Guides</h2>
      <div class="seo-guide-links">
        <a href="/" class="seo-guide-chip">Play Dicey Home</a>
        ${relatedLinks}
      </div>
    </nav>
  </article>
</main>`;
}

function buildPageHtml(template: string, page: SeoPageConfig): string {
  const canonicalUrl = `${SITE_ORIGIN}${page.path}`;
  const ogLocale = page.lang === 'hi' ? 'hi_IN' : 'en_IN';
  const escapedTitle = escapeHtml(page.title);
  const escapedDescription = escapeHtml(page.description);
  const escapedKeywords = escapeHtml(page.keywords);
  const jsonLd = escapeJsonLd(buildPageStructuredData(page));

  let html = template;
  html = replaceMetaTag(html, /<html\s+lang="[^"]*"/i, `<html lang="${page.lang}"`);
  html = replaceMetaTag(html, /<title>[\s\S]*?<\/title>/i, `<title>${escapedTitle}</title>`);
  html = replaceMetaTag(
    html,
    /<meta\s+name="description"[\s\S]*?\/>/i,
    `<meta name="description" content="${escapedDescription}" />`,
  );
  html = replaceMetaTag(
    html,
    /<meta\s+name="keywords"[\s\S]*?\/>/i,
    `<meta name="keywords" content="${escapedKeywords}" />`,
  );
  html = replaceMetaTag(
    html,
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/i,
    `<link rel="canonical" href="${canonicalUrl}" />`,
  );
  html = replaceMetaTag(
    html,
    /<meta\s+property="og:title"[\s\S]*?\/>/i,
    `<meta property="og:title" content="${escapedTitle}" />`,
  );
  html = replaceMetaTag(
    html,
    /<meta\s+property="og:description"[\s\S]*?\/>/i,
    `<meta property="og:description" content="${escapedDescription}" />`,
  );
  html = replaceMetaTag(
    html,
    /<meta\s+property="og:url"[\s\S]*?\/>/i,
    `<meta property="og:url" content="${canonicalUrl}" />`,
  );
  html = replaceMetaTag(
    html,
    /<meta\s+property="og:locale"[\s\S]*?\/>/i,
    `<meta property="og:locale" content="${ogLocale}" />`,
  );
  html = replaceMetaTag(
    html,
    /<meta\s+name="twitter:title"[\s\S]*?\/>/i,
    `<meta name="twitter:title" content="${escapedTitle}" />`,
  );
  html = replaceMetaTag(
    html,
    /<meta\s+name="twitter:description"[\s\S]*?\/>/i,
    `<meta name="twitter:description" content="${escapedDescription}" />`,
  );
  html = replaceMetaTag(
    html,
    /<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/i,
    `<script type="application/ld+json">${jsonLd}</script>`,
  );
  html = replaceMetaTag(
    html,
    /<div\s+id="root"><\/div>/i,
    `<div id="root">${renderSeoPageFallbackMarkup(page)}</div>`,
  );

  return html;
}

function renderLegalPageFallbackMarkup(page: LegalPageConfig): string {
  const sections = page.sections
    .map((section) => {
      const paragraphs = section.paragraphs
        .map((paragraph) => `<p class="seo-copy seo-copy-spaced">${escapeHtml(paragraph)}</p>`)
        .join('');
      const bullets = section.bullets
        ? `<ul class="seo-bullet-list">${section.bullets.map((bullet) => `<li>${escapeHtml(bullet)}</li>`).join('')}</ul>`
        : '';
      return `<section class="seo-card"><h2 class="seo-heading">${escapeHtml(section.heading)}</h2>${paragraphs}${bullets}</section>`;
    })
    .join('');

  const relatedLinks = LEGAL_ROUTE_LIST.filter((other) => other.path !== page.path)
    .map(
      (other) =>
        `<a href="${escapeHtml(other.path)}" class="seo-guide-chip">${escapeHtml(other.navLabel)}</a>`,
    )
    .join('');

  const ctaHtml = page.cta
    ? `<div class="seo-landing-actions"><a href="${escapeHtml(page.cta.href)}" class="seo-cta-primary">${escapeHtml(page.cta.label)}</a></div>`
    : '';

  return `<main class="screen-shell home-shell seo-landing-shell">
  <header class="home-header">
    <a href="/" class="top-pill-btn"><span>←</span><span>DICEY HOME</span></a>
    <a href="mailto:support@dicey.in" class="top-pill-btn room-pill-code">SUPPORT</a>
  </header>
  <article class="seo-landing-article">
    <section class="seo-landing-hero">
      <span class="sticker-tag">${escapeHtml(page.badge)}</span>
      <h1 class="seo-landing-h1">${escapeHtml(page.h1)}</h1>
      <p class="seo-landing-lead">${escapeHtml(page.lead)}</p>
      <p class="seo-copy">Last updated: ${escapeHtml(page.updatedAt)}</p>
      ${ctaHtml}
    </section>
    ${sections}
    <nav class="seo-card" aria-label="Dicey legal and account links">
      <h2 class="seo-heading">Legal &amp; Support</h2>
      <div class="seo-guide-links">
        <a href="/" class="seo-guide-chip">Play Dicey Home</a>
        ${relatedLinks}
      </div>
    </nav>
  </article>
</main>`;
}

function buildLegalPageHtml(template: string, page: LegalPageConfig): string {
  const canonicalUrl = `${SITE_ORIGIN}${page.path}`;
  const escapedTitle = escapeHtml(page.title);
  const escapedDescription = escapeHtml(page.description);

  let html = template;
  html = replaceMetaTag(html, /<html\s+lang="[^"]*"/i, `<html lang="en"`);
  html = replaceMetaTag(html, /<title>[\s\S]*?<\/title>/i, `<title>${escapedTitle}</title>`);
  html = replaceMetaTag(
    html,
    /<meta\s+name="description"[\s\S]*?\/>/i,
    `<meta name="description" content="${escapedDescription}" />`,
  );
  html = replaceMetaTag(
    html,
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/i,
    `<link rel="canonical" href="${canonicalUrl}" />`,
  );
  html = replaceMetaTag(
    html,
    /<meta\s+property="og:title"[\s\S]*?\/>/i,
    `<meta property="og:title" content="${escapedTitle}" />`,
  );
  html = replaceMetaTag(
    html,
    /<meta\s+property="og:description"[\s\S]*?\/>/i,
    `<meta property="og:description" content="${escapedDescription}" />`,
  );
  html = replaceMetaTag(
    html,
    /<meta\s+property="og:url"[\s\S]*?\/>/i,
    `<meta property="og:url" content="${canonicalUrl}" />`,
  );
  html = replaceMetaTag(
    html,
    /<meta\s+name="twitter:title"[\s\S]*?\/>/i,
    `<meta name="twitter:title" content="${escapedTitle}" />`,
  );
  html = replaceMetaTag(
    html,
    /<meta\s+name="twitter:description"[\s\S]*?\/>/i,
    `<meta name="twitter:description" content="${escapedDescription}" />`,
  );
  html = replaceMetaTag(
    html,
    /<div\s+id="root"><\/div>/i,
    `<div id="root">${renderLegalPageFallbackMarkup(page)}</div>`,
  );

  return html;
}

function main(): void {
  if (!fs.existsSync(templatePath)) {
    throw new Error(`dist/index.html not found at ${templatePath}. Run vite build first.`);
  }

  const rawTemplate = fs.readFileSync(templatePath, 'utf8');

  // 1. Prerender homepage into dist/index.html
  const homeJsonLd = escapeJsonLd(buildHomeStructuredData());
  let homeHtml = replaceMetaTag(
    rawTemplate,
    /<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/i,
    `<script type="application/ld+json">${homeJsonLd}</script>`,
  );
  homeHtml = replaceMetaTag(
    homeHtml,
    /<div\s+id="root"><\/div>/i,
    `<div id="root">${renderHomeFallbackMarkup()}</div>`,
  );
  fs.writeFileSync(templatePath, homeHtml, 'utf8');

  // 2. Prerender each SEO landing page into dist/<slug>.html
  for (const page of SEO_ROUTE_LIST) {
    const slug = page.path.replace(/^\/+/, '');
    const outPath = path.join(distDir, `${slug}.html`);
    const pageHtml = buildPageHtml(rawTemplate, page);
    fs.writeFileSync(outPath, pageHtml, 'utf8');
  }

  // 3. Prerender each legal & Play Store compliance page into dist/<slug>.html
  for (const page of LEGAL_ROUTE_LIST) {
    const slug = page.path.replace(/^\/+/, '');
    const outPath = path.join(distDir, `${slug}.html`);
    const pageHtml = buildLegalPageHtml(rawTemplate, page);
    fs.writeFileSync(outPath, pageHtml, 'utf8');
  }

  console.log(
    `[prerender-seo] Generated static SEO HTML for /, ${SEO_ROUTE_LIST.length} landing pages, and ${LEGAL_ROUTE_LIST.length} legal pages.`,
  );
}

main();
