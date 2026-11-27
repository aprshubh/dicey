export type SeoRoutePath =
  | '/play-ludo-with-friends'
  | '/ludo-vs-computer'
  | '/ludo-pass-and-play'
  | '/ludo-rules'
  | '/ludo-rules-in-hindi';

export type SeoPlayAction = 'online' | 'vs-computer' | 'pass-and-play';

export interface SeoPageConfig {
  path: SeoRoutePath;
  lang: 'en' | 'hi';
  navLabel: string;
  badge: string;
  title: string;
  description: string;
  h1: string;
  lead: string;
  primaryCta: { label: string; action: SeoPlayAction };
  secondaryCta: { label: string; action: SeoPlayAction };
  highlights: Array<{ title: string; body: string }>;
  sections: Array<{ heading: string; paragraphs: string[]; bullets?: string[] }>;
  faqs: Array<{ question: string; answer: string }>;
}

export const HOME_SEO_META = {
  path: '/',
  lang: 'en' as const,
  title: 'Dicey — Play Ludo Online Free (Multiplayer, VS Bot & Pass & Play)',
  description:
    'Play Ludo online free on Dicey right in your browser with no download. Create private multiplayer rooms with friends, challenge smart AI bots, or play local Pass & Play.',
};

export const SEO_PAGES: Record<SeoRoutePath, SeoPageConfig> = {
  '/play-ludo-with-friends': {
    path: '/play-ludo-with-friends',
    lang: 'en',
    navLabel: 'Play Ludo with Friends',
    badge: 'PRIVATE ROOMS',
    title: 'Play Ludo Online with Friends — Free Private Rooms | Dicey',
    description:
      'Play Ludo online with friends in free private 6-character rooms on Dicey. No download required—supports 2 to 4 players, 2v2 team mode, 3D dice, and live room chat.',
    h1: 'Play Ludo Online with Friends',
    lead: 'Create a private Ludo room in seconds and share a 6-character code with 2 to 4 friends. Plays smoothly in any mobile or desktop browser with zero downloads.',
    primaryCta: { label: 'Create or Join Private Room', action: 'online' },
    secondaryCta: { label: 'Practice vs Bot', action: 'vs-computer' },
    highlights: [
      {
        title: '6-Character Room Codes',
        body: 'Host a private table in one tap and share your code on WhatsApp, Discord, or text—only invited friends can join.',
      },
      {
        title: '2, 3, or 4 Players + 2v2 Teams',
        body: 'Play classic free-for-all or pair up in 2v2 team Ludo where diagonal partners share victory.',
      },
      {
        title: 'Real-Time Sync & Room Chat',
        body: 'Server-authoritative dice rolls, live turn timers, automatic reconnect, and built-in room chat keep every match fair.',
      },
    ],
    sections: [
      {
        heading: 'How to Host a Private Ludo Room on Dicey',
        paragraphs: [
          'Getting a multiplayer Ludo game started with friends takes under 30 seconds and requires no app store installation.',
        ],
        bullets: [
          'Tap "Create or Join Private Room" and sign in to your free Dicey account.',
          'Choose your player count (2 to 4), win target (1, 2, or 4 tokens), and optional 2v2 team mode.',
          'Copy the 6-character room code and send it to your friends.',
          'Once everyone joins the lobby, tap Start Match and roll the 3D dice.',
        ],
      },
      {
        heading: 'Why Players Pick Dicey for Online Ludo',
        paragraphs: [
          'Unlike bloated mobile apps packed with forced ads and coin paywalls, Dicey is a lightweight browser Ludo table built for fast matches with friends. Every roll is generated server-side so games stay fair, and if someone drops off Wi-Fi they can rejoin the exact same room state.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Do my friends need to download an app to join my Ludo room?',
        answer:
          'No. Anyone can open www.dicey.in in Chrome, Safari, Edge, or Firefox on Android, iPhone, or laptop and join with your 6-character code.',
      },
      {
        question: 'Can we play 2v2 Team Ludo online?',
        answer:
          'Yes. When creating a 4-player online room, toggle 2v2 Team Mode so opposite corners team up together.',
      },
    ],
  },

  '/ludo-vs-computer': {
    path: '/ludo-vs-computer',
    lang: 'en',
    navLabel: 'Ludo vs Computer',
    badge: 'OFFLINE AI',
    title: 'Play Ludo vs Computer Free in Browser — Smart AI Bot | Dicey',
    description:
      'Play Ludo vs Computer free right in your browser on Dicey. No sign-up or download needed—challenge smart offline AI bots in 2, 3, or 4 player matches.',
    h1: 'Play Ludo vs Computer Free',
    lead: 'Jump straight into a fast offline Ludo match against smart AI opponents. No login, no ads, and works smoothly even on slow connections.',
    primaryCta: { label: 'Start Match vs Computer', action: 'vs-computer' },
    secondaryCta: { label: 'Play Online with Friends', action: 'online' },
    highlights: [
      {
        title: 'Instant Start — No Login',
        body: 'Pick 2, 3, or 4 players and start rolling immediately without creating an account.',
      },
      {
        title: 'Tactical AI Opponents',
        body: 'Dicey bots prioritize safe stars, chase captures, protect leading tokens, and race efficiently to home.',
      },
      {
        title: 'Quick or Full Matches',
        body: 'Choose 1-token sprint, 2-token quick game, or classic 4-token Ludo depending on how much time you have.',
      },
    ],
    sections: [
      {
        heading: 'How to Play Ludo Against the Computer',
        paragraphs: [
          'VS Bot mode runs 100% locally in your browser with the exact same rule engine used in online multiplayer rooms.',
        ],
        bullets: [
          'Tap "Start Match vs Computer" to open the quick setup dialog.',
          'Select 2, 3, or 4 total players and pick your favorite color.',
          'Optionally enable 2v2 team mode or quick win targets.',
          'Roll a 6 to bring your first token out and outsmart the AI to reach the center triangle.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Does Ludo vs Computer work without signing in?',
        answer:
          'Yes. VS Bot mode requires zero registration—just pick your settings and play right away.',
      },
      {
        question: 'Are the dice rolls fair against the AI?',
        answer:
          'Yes. Both you and the computer bots roll using the exact same unbiased 1–6 random dice generator.',
      },
    ],
  },

  '/ludo-pass-and-play': {
    path: '/ludo-pass-and-play',
    lang: 'en',
    navLabel: 'Pass & Play (Hot Seat)',
    badge: 'SAME DEVICE',
    title: 'Ludo Pass and Play (Hot Seat) — Play on Same Phone | Dicey',
    description:
      'Play Ludo Pass and Play (Hot Seat) with 2 to 4 friends or family on the same phone, tablet, or laptop. Free browser Ludo with zero downloads or sign-up.',
    h1: 'Ludo Pass & Play (Hot Seat)',
    lead: 'Turn any phone, tablet, or laptop into a classic tabletop Ludo board. Pass the device around for 2 to 4 players—no internet or login required.',
    primaryCta: { label: 'Start Pass & Play Match', action: 'pass-and-play' },
    secondaryCta: { label: 'Play vs Computer', action: 'vs-computer' },
    highlights: [
      {
        title: '2 to 4 Local Players',
        body: 'Perfect for road trips, family game nights, college breaks, and hanging out offline.',
      },
      {
        title: 'Clear Turn Indicators',
        body: 'Active player trays light up and only legal tokens pulse, so passing the phone is effortless.',
      },
      {
        title: 'Zero App Install',
        body: 'Open Dicey in your mobile browser and start playing in seconds without taking up phone storage.',
      },
    ],
    sections: [
      {
        heading: 'Best Settings for Same-Phone Ludo',
        paragraphs: [
          'Whether you want a 5-minute quick round or a full 4-player showdown, Hot Seat mode lets you customize the table before the first roll.',
        ],
        bullets: [
          '2 Players: Opposite corners (Red vs Yellow) for a classic head-to-head race.',
          '4 Players Free-for-All: Every player competes to get all tokens home first.',
          '4 Players 2v2 Teams: Sit across from your partner and coordinate safe stars and captures.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Can we play Pass & Play without an internet connection once loaded?',
        answer:
          'Yes. Hot Seat mode runs completely on your device without needing any backend server during the match.',
      },
      {
        question: 'How many people can play on one phone?',
        answer:
          '2, 3, or 4 players can share a single phone, tablet, or computer in Hot Seat mode.',
      },
    ],
  },

  '/ludo-rules': {
    path: '/ludo-rules',
    lang: 'en',
    navLabel: 'Ludo Rules',
    badge: 'RULEBOOK',
    title: 'Ludo Rules — Safe Stars, Captures, Blockades & 2v2 Team Mode | Dicey',
    description:
      'Learn official Ludo rules fast: rolling a 6, safe star tiles, capturing opponent tokens, triple-6 rule, blockades, and 2v2 team mode. Then play free on Dicey.',
    h1: 'Complete Ludo Rules Guide',
    lead: 'Everything you need to know to play and win at Ludo—from bringing tokens out of the yard to mastering safe stars, captures, bonus rolls, and 2v2 team strategy.',
    primaryCta: { label: 'Play Ludo Now (VS Bot)', action: 'vs-computer' },
    secondaryCta: { label: 'Play Online with Friends', action: 'online' },
    highlights: [
      {
        title: 'Roll a 6 to Enter',
        body: 'A token leaves its home yard onto your colored start square only when you roll a 6.',
      },
      {
        title: 'Safe Star Squares',
        body: '8 safe squares (4 colored start tiles + 4 star tiles) protect tokens from being captured.',
      },
      {
        title: 'Bonus Turns',
        body: 'Earn an extra dice roll whenever you roll a 6, capture an opponent, or reach the center home.',
      },
    ],
    sections: [
      {
        heading: '1. Starting & Moving Tokens',
        paragraphs: [
          'Each player starts with 4 tokens in their colored yard. Roll a 6 to place a token onto your starting square. On every turn, move one legal token clockwise by the exact number shown on the die.',
        ],
      },
      {
        heading: '2. Safe Stars & Capturing Opponents',
        paragraphs: [
          'If your token lands on an opponent token on a regular (non-safe) tile, the opponent token is captured and sent back to its yard—and you immediately get a bonus roll.',
          'Tokens sitting on the 8 marked safe squares (start tiles and star tiles) can never be captured, even if multiple colors share the square.',
        ],
      },
      {
        heading: '3. Extra Turns & Triple-6 Rule',
        paragraphs: [
          'Rolling a 6 gives you an extra turn. However, rolling three consecutive 6s in a single turn forfeits that third roll so no player can stall the board indefinitely.',
        ],
      },
      {
        heading: '4. Entering Home & Winning (Including 2v2 Team Mode)',
        paragraphs: [
          'After completing a full lap around the outer 52-tile track, your token enters your private colored home lane where opponents cannot touch it. You must roll the exact number needed to enter the center home triangle.',
          'In classic mode, the first player to bring all required tokens home wins. In 2v2 Team Mode, diagonally opposite partners (Red + Yellow vs Green + Blue) combine their progress and win once both teammates finish.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Can a token be captured inside its own colored home column?',
        answer:
          'No. Once a token turns into its colored home lane, opponents cannot enter that lane or capture it.',
      },
      {
        question: 'Do I get an extra turn when a token reaches home?',
        answer:
          'Yes! Reaching the center home triangle with an exact roll awards a bonus dice roll.',
      },
    ],
  },

  '/ludo-rules-in-hindi': {
    path: '/ludo-rules-in-hindi',
    lang: 'hi',
    navLabel: 'Ludo Rules in Hindi',
    badge: 'हिंदी गाइड',
    title: 'Ludo Kaise Khele — Ludo Rules in Hindi (लुडो के नियम) | Dicey',
    description:
      'Ludo kaise khele aur jeete: 6 aane par goti nikalna, safe star tiles, capture bonus turn, triple-6 rule aur 2v2 team mode ke pure niyam Hindi me. Dicey par free khelein.',
    h1: 'लुडो कैसे खेलें — Ludo Rules in Hindi',
    lead: 'लुडो खेलना बेहद आसान है। यहाँ 6 आने पर गोटी निकालने से लेकर सेफ स्टार, गोटी काटने (Capture), एक्स्ट्रा टर्न और 2v2 टीम मोड के सभी ज़रूरी नियम आसान हिंदी में दिए गए हैं।',
    primaryCta: { label: 'अभी फ्री में लुडो खेलें (VS Bot)', action: 'vs-computer' },
    secondaryCta: { label: 'दोस्तों के साथ ऑनलाइन खेलें', action: 'online' },
    highlights: [
      {
        title: '6 आने पर गोटी बाहर आती है',
        body: 'यार्ड (घर) से अपनी गोटी को स्टार्ट बॉक्स पर लाने के लिए पासे (Dice) में 6 आना ज़रूरी है।',
      },
      {
        title: 'सेफ स्टार (Safe Tiles)',
        body: 'बोर्ड पर 8 सेफ खानें (4 स्टार्ट + 4 स्टार) होते हैं जहाँ आपकी गोटी को कोई काट नहीं सकता।',
      },
      {
        title: 'एक्स्ट्रा चांस (Bonus Roll)',
        body: '6 आने पर, किसी की गोटी काटने पर, या अपनी गोटी होम (बीच) में पहुँचाने पर आपको एक और बारी मिलती है।',
      },
    ],
    sections: [
      {
        heading: '1. खेल की शुरुआत कैसे करें',
        paragraphs: [
          'हर खिलाड़ी के पास अपने रंग की 4 गोटियाँ होती हैं। 2, 3 या 4 खिलाड़ी एक साथ खेल सकते हैं। अपनी बारी पर पासा फेंकें—जब 6 आए तो एक गोटी यार्ड से बाहर निकालें और पासे के नंबर के हिसाब से घड़ी की दिशा (Clockwise) में आगे बढ़ाएं।',
        ],
      },
      {
        heading: '2. गोटी काटना (Capture) और सेफ ज़ोन',
        paragraphs: [
          'अगर आपकी गोटी किसी दूसरे खिलाड़ी की गोटी वाले साधारण खाने पर पहुँचती है, तो उसकी गोटी कटकर वापस उसके यार्ड में चली जाती है और आपको तुरंत एक एक्स्ट्रा चांस मिलता है।',
          'स्टार (★) और स्टार्ट वाले खानों पर कोई भी गोटी सुरक्षित रहती है—वहाँ एक से ज़्यादा रंग की गोटियाँ साथ बैठ सकती हैं।',
        ],
      },
      {
        heading: '3. लगातार तीन 6 आने का नियम (Triple-6)',
        paragraphs: [
          'अगर आपकी बारी में लगातार तीन बार 6 आ जाते हैं, तो तीसरा 6 कैंसिल हो जाता है और बारी अगले खिलाड़ी के पास चली जाती है।',
        ],
      },
      {
        heading: '4. होम (Home) में पहुँचना और जीतना',
        paragraphs: [
          'पूरा चक्कर लगाने के बाद आपकी गोटी अपने रंग की सेफ होम लाइन में जाती है। बीच के होम ट्रायंगल में पहुँचने के लिए सटीक (Exact) नंबर लाना ज़रूरी है। जो खिलाड़ी सबसे पहले अपनी सभी गोटियाँ होम में पहुँचाता है, वही विजेता बनता है।',
        ],
      },
    ],
    faqs: [
      {
        question: 'क्या Dicey पर बिना ऐप डाउनलोड किए लुडो खेल सकते हैं?',
        answer:
          'हाँ! Dicey सीधे आपके मोबाइल या कंप्यूटर के ब्राउज़र (Chrome/Safari) में फ्री चलता है—कोई डाउनलोड या पैसे नहीं लगते।',
      },
      {
        question: 'दोस्तों के साथ ऑनलाइन प्राइवेट रूम में कैसे खेलें?',
        answer:
          'Play Online पर टैप करें, लॉगिन करें और Create Room से 6 अक्षरों का कोड बनाकर WhatsApp पर दोस्तों को भेजें।',
      },
    ],
  },
};

export const SEO_ROUTE_LIST: SeoPageConfig[] = Object.values(SEO_PAGES);

export function isSeoRoutePath(pathname: string): pathname is SeoRoutePath {
  return pathname in SEO_PAGES;
}

export function normalizePathname(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.replace(/\/+$/, '') || '/';
}

function upsertMeta(selector: string, attrName: 'name' | 'property', attrValue: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function applySeoMeta(pathname: string, titleOverride?: string | null): void {
  if (typeof document === 'undefined') return;
  const normalized = normalizePathname(pathname);
  const meta = isSeoRoutePath(normalized) ? SEO_PAGES[normalized] : HOME_SEO_META;
  const canonicalUrl = `https://www.dicey.in${meta.path === '/' ? '/' : meta.path}`;

  document.documentElement.lang = meta.lang;
  document.title = titleOverride || meta.title;

  upsertMeta('meta[name="description"]', 'name', 'description', meta.description);
  upsertMeta('meta[property="og:title"]', 'property', 'og:title', titleOverride || meta.title);
  upsertMeta('meta[property="og:description"]', 'property', 'og:description', meta.description);
  upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
  upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', titleOverride || meta.title);
  upsertMeta('meta[name="twitter:description"]', 'name', 'twitter:description', meta.description);

  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.appendChild(canonical);
  }
  canonical.href = canonicalUrl;
}
