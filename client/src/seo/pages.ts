import type { GameType } from '../types.js';

export type SeoRoutePath =
  | '/ludo-online-multiplayer'
  | '/ludo-game-with-chat'
  | '/play-ludo-with-friends'
  | '/ludo-vs-computer'
  | '/ludo-pass-and-play'
  | '/ludo-rules'
  | '/ludo-rules-in-hindi'
  | '/snakes-and-ladders-online'
  | '/saamp-seedhi-game-online'
  | '/chutes-and-ladders-online';

export type SeoPlayAction = 'online' | 'vs-computer' | 'pass-and-play';

export interface SeoPageConfig {
  path: SeoRoutePath;
  gameType: GameType;
  lang: 'en' | 'hi';
  navLabel: string;
  badge: string;
  title: string;
  description: string;
  keywords: string;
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
  title: 'Dicey — Ludo & Snakes and Ladders Online Free (Multiplayer & Chat)',
  description:
    'Play free Ludo and Snakes and Ladders (Saamp Seedhi / Chutes and Ladders) online in your browser on Dicey. No download—multiplayer rooms with friends, live chat, AI bots, and Pass & Play.',
  keywords:
    'Dicey, dicey game, dicey ludo, dicey snakes and ladders, ludo game, ludo game online free, ludo game online multiplayer, ludo game with chat, snakes and ladders online, snake and ladder game online free, saamp seedhi, saanp seedi, chutes and ladders online, moksha patam, साँप सीढ़ी गेम, free browser board games',
};

export const SEO_PAGES: Record<SeoRoutePath, SeoPageConfig> = {
  '/ludo-online-multiplayer': {
    path: '/ludo-online-multiplayer',
    gameType: 'ludo',
    lang: 'en',
    navLabel: 'Online Multiplayer Ludo',
    badge: 'MULTIPLAYER ONLINE',
    title: 'Ludo Game Online Multiplayer Free — 2 to 4 Players & 2v2 | Dicey',
    description:
      'Play free online multiplayer Ludo game in your browser on Dicey. Real-time 2, 3, or 4 player Ludo rooms with live chat, 2v2 team mode, 3D dice, and fair server-side rolls.',
    keywords:
      'ludo game online multiplayer, free multiplayer ludo game, 4 player ludo online, online ludo game free, 2v2 team ludo online, browser multiplayer ludo, Dicey',
    h1: 'Ludo Game Online Multiplayer — Play Free in Your Browser',
    lead: 'Host or join real-time multiplayer Ludo matches for 2, 3, or 4 players right in your browser. Zero app downloads, fair server-side dice, 2v2 team mode, and built-in live chat.',
    primaryCta: { label: 'Play Multiplayer Ludo Online', action: 'online' },
    secondaryCta: { label: 'Practice vs Computer', action: 'vs-computer' },
    highlights: [
      {
        title: 'Real-Time 2, 3 & 4 Player Rooms',
        body: 'Create an instant multiplayer table for 2 to 4 players with automatic reconnect if anyone switches networks.',
      },
      {
        title: 'Classic Free-for-All or 2v2 Teams',
        body: 'Play solo against everyone or team up with a diagonal partner in 2v2 multiplayer Ludo.',
      },
      {
        title: '100% Free & Fair Server Dice',
        body: 'Every dice roll is generated on the server with zero coin paywalls, no forced video ads, and no app install.',
      },
    ],
    sections: [
      {
        heading: 'How Online Multiplayer Ludo Works on Dicey',
        paragraphs: [
          'Dicey brings classic tabletop Ludo online with smooth WebSocket sync so every dice roll, token hop, capture, and chat message appears instantly for all players on Android, iPhone, or desktop.',
        ],
        bullets: [
          'Click "Play Multiplayer Ludo Online" and sign in to your free account.',
          'Pick 2, 3, or 4 seats, choose Quick (1 token) or Classic (4 tokens), and toggle 2v2 Team Mode if you want partner play.',
          'Share your 6-character room code with friends so they can join from any browser.',
          'Chat live in the room lobby and during the match while racing to get your tokens home.',
        ],
      },
      {
        heading: 'Why Play Free Online Multiplayer Ludo in a Browser?',
        paragraphs: [
          'Most mobile Ludo apps weigh over 100 MB, spam pop-up ads between turns, and lock private rooms behind virtual coins. Dicey loads in seconds in Chrome, Safari, Edge, or Firefox so your group can start a free multiplayer Ludo game immediately.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Is online multiplayer Ludo on Dicey completely free?',
        answer:
          'Yes. Creating private multiplayer rooms, joining friends, playing 2v2 teams, and using live room chat are 100% free with no coin charges.',
      },
      {
        question: 'Can Android, iPhone, and PC players play multiplayer Ludo together?',
        answer:
          'Yes. Because Dicey runs in the web browser, friends on Android phones, iPhones, iPads, Windows laptops, and Macs can all join the same Ludo room.',
      },
      {
        question: 'What happens if my internet disconnects during a multiplayer match?',
        answer:
          'Your room state stays live on the server. Reopen the room link or reconnect and you will drop right back into the ongoing game.',
      },
    ],
  },

  '/ludo-game-with-chat': {
    path: '/ludo-game-with-chat',
    gameType: 'ludo',
    lang: 'en',
    navLabel: 'Ludo Game with Chat',
    badge: 'LIVE ROOM CHAT',
    title: 'Ludo Game Online with Chat Free — Live Multiplayer Room Chat | Dicey',
    description:
      'Play Ludo game online free with built-in live chat on Dicey. Talk with friends in real-time room chat while rolling 3D dice in 2 to 4 player private multiplayer rooms.',
    keywords:
      'ludo game with chat, ludo game online free chat, online ludo with live chat, multiplayer ludo chat with friends, free ludo chat game, Dicey',
    h1: 'Ludo Game Online with Live Chat — Free Multiplayer Rooms',
    lead: 'Half the fun of Ludo is the banter after a clutch capture or triple-6. Dicey includes built-in live room chat right inside every online multiplayer Ludo table—completely free in your browser.',
    primaryCta: { label: 'Start Ludo Room with Chat', action: 'online' },
    secondaryCta: { label: 'Play Offline vs Bot', action: 'vs-computer' },
    highlights: [
      {
        title: 'Built-In Live Room Chat',
        body: 'Send real-time messages in the lobby and during the match without switching back to WhatsApp or Discord.',
      },
      {
        title: 'Private Rooms for Your Group',
        body: 'Chat only with the friends you invite via your 6-character room code—no random spam or public lobby clutter.',
      },
      {
        title: 'Mobile & Desktop Friendly',
        body: 'Open the chat drawer with a single tap on your phone or keep the conversation flowing on desktop while watching the board.',
      },
    ],
    sections: [
      {
        heading: 'How to Play Online Ludo with Live Chat',
        paragraphs: [
          'Every online multiplayer room on Dicey comes with synchronized real-time chat out of the box—no extra permissions or app downloads required.',
        ],
        bullets: [
          'Tap "Start Ludo Room with Chat" and create a private room (2 to 4 players).',
          'Send the 6-character invite code to your friends or family.',
          'Use the in-room chat panel to coordinate 2v2 team moves, celebrate captures, or joke around between turns.',
        ],
      },
      {
        heading: 'Safe, Invite-Only Ludo Chat Experience',
        paragraphs: [
          'Unlike open chat rooms full of bots and strangers, Dicey keeps every online Ludo chat private to your room code. Only players you invite can join your table and read or send messages.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Does Dicey Ludo have live text chat during online games?',
        answer:
          'Yes. Every online multiplayer room includes built-in real-time text chat so all 2 to 4 players can message each other in the lobby and throughout the match.',
      },
      {
        question: 'Do I need to install an app to play Ludo online with chat?',
        answer:
          'No. Both the multiplayer Ludo board and live room chat work directly in your mobile or desktop web browser for free.',
      },
      {
        question: 'Can we use chat in 2v2 team Ludo matches?',
        answer:
          'Yes. Live room chat works in 2-player, 3-player, 4-player free-for-all, and 2v2 team Ludo rooms.',
      },
    ],
  },

  '/play-ludo-with-friends': {
    path: '/play-ludo-with-friends',
    gameType: 'ludo',
    lang: 'en',
    navLabel: 'Play Ludo with Friends',
    badge: 'PRIVATE ROOMS',
    title: 'Play Ludo Online with Friends — Free Private Rooms & Chat | Dicey',
    description:
      'Play Ludo online with friends in free private 6-character rooms on Dicey. No download required—supports 2 to 4 players, 2v2 team mode, 3D dice, and live room chat.',
    keywords:
      'play ludo online with friends, ludo game with friends online free, private room ludo, ludo room code, multiplayer ludo with chat, Dicey',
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
    gameType: 'ludo',
    lang: 'en',
    navLabel: 'Ludo vs Computer',
    badge: 'OFFLINE AI',
    title: 'Play Ludo vs Computer Free in Browser — Smart AI Bot | Dicey',
    description:
      'Play Ludo vs Computer free right in your browser on Dicey. No sign-up or download needed—challenge smart offline AI bots in 2, 3, or 4 player matches.',
    keywords:
      'ludo vs computer, play ludo vs computer online free, offline ludo game browser, ludo vs bot, single player ludo game, Dicey',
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
    gameType: 'ludo',
    lang: 'en',
    navLabel: 'Pass & Play (Hot Seat)',
    badge: 'SAME DEVICE',
    title: 'Ludo Pass and Play (Hot Seat) — Play on Same Phone | Dicey',
    description:
      'Play Ludo Pass and Play (Hot Seat) with 2 to 4 friends or family on the same phone, tablet, or laptop. Free browser Ludo with zero downloads or sign-up.',
    keywords:
      'ludo pass and play, hot seat ludo, 2 player ludo same phone, 4 player ludo offline, free ludo game browser, Dicey',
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
    gameType: 'ludo',
    lang: 'en',
    navLabel: 'Ludo Rules',
    badge: 'RULEBOOK',
    title: 'Ludo Rules — Safe Stars, Captures, Blockades & 2v2 Team Mode | Dicey',
    description:
      'Learn official Ludo rules fast: rolling a 6, safe star tiles, capturing opponent tokens, triple-6 rule, blockades, and 2v2 team mode. Then play free on Dicey.',
    keywords:
      'ludo rules, how to play ludo, ludo safe star tiles, ludo triple 6 rule, 2v2 ludo rules, ludo game guide, Dicey',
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
    gameType: 'ludo',
    lang: 'hi',
    navLabel: 'Ludo Rules in Hindi',
    badge: 'हिंदी गाइड',
    title: 'Ludo Kaise Khele — Ludo Rules in Hindi (ऑनलाइन लुडो गेम के नियम) | Dicey',
    description:
      'Ludo kaise khele aur jeete: 6 aane par goti nikalna, safe star tiles, capture bonus turn, triple-6 rule aur 2v2 team mode ke pure niyam Hindi me. Dicey par free online multiplayer ludo khelein.',
    keywords:
      'ludo kaise khele, ludo rules in hindi, online ludo game free, लुडो गेम ऑनलाइन, लुडो के नियम, multiplayer ludo hindi, Dicey',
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

  '/snakes-and-ladders-online': {
    path: '/snakes-and-ladders-online',
    gameType: 'snakes_and_ladders',
    lang: 'en',
    navLabel: 'Snakes & Ladders Online',
    badge: '1–100 BOARD',
    title: 'Snakes and Ladders Online Free — Multiplayer with Friends & Chat | Dicey',
    description:
      'Play Snakes and Ladders (Snake and Ladder / Saamp Seedhi / Chutes and Ladders) online free in your browser on Dicey. 2 to 4 player private multiplayer rooms with live chat, VS Computer AI, and Pass & Play.',
    keywords:
      'snakes and ladders online, snake and ladder game online free, snakes and ladders multiplayer, snakes and ladders with friends, snakes and ladders with chat, snakes and ladders vs computer, saamp seedhi, chutes and ladders, moksha patam, Dicey',
    h1: 'Play Snakes and Ladders Online Free — Multiplayer & Live Chat',
    lead: 'Race from tile 1 to 100 in classic Snakes and Ladders right in your browser on Dicey. Play free online multiplayer with 2 to 4 friends and live room chat, challenge AI bots, or share one phone in Pass & Play.',
    primaryCta: { label: 'Play Snakes & Ladders Online', action: 'online' },
    secondaryCta: { label: 'Play vs Computer', action: 'vs-computer' },
    highlights: [
      {
        title: 'Online Multiplayer + Live Chat',
        body: 'Create a private 6-character room for 2 to 4 friends and chat live every time someone climbs a ladder or hits a snake.',
      },
      {
        title: 'Classic or Open-on-6 Entry',
        body: 'Choose Classic entry (start moving on any roll) or Open-on-6 (traditional house rule where you roll a 6 to enter tile 1).',
      },
      {
        title: 'Offline VS Bot & Pass & Play',
        body: 'No sign-up needed for instant offline Snakes & Ladders against AI bots or Hot Seat on the same phone.',
      },
    ],
    sections: [
      {
        heading: 'One Classic Game, Known Worldwide by Many Names',
        paragraphs: [
          'Snakes and Ladders originated in ancient India as Moksha Patam (also called Gyan Chaupar) and is loved across the world under different names: Saamp Seedhi (साँप सीढ़ी) or Saanp Seedi in India, Snakes and Ladders across the UK and Commonwealth, and Chutes and Ladders in the United States.',
          'Dicey brings the full 1-to-100 board straight to your mobile or desktop browser with crisp 3D dice, animated climbs and slides, and zero downloads.',
        ],
      },
      {
        heading: 'How to Play Snakes and Ladders on Dicey',
        paragraphs: [
          'The goal is simple: be the first player to reach square 100 with an exact dice roll.',
        ],
        bullets: [
          'Pick Online Multiplayer (with live room chat), VS Bot, or Pass & Play for 2 to 4 players.',
          'Roll the 3D dice to advance along the 1–100 numbered grid.',
          'Land at the base of a ladder to climb straight up to a higher square.',
          'Land on a snake head and slide down to its tail—watch out for the big snakes near 99!',
        ],
      },
    ],
    faqs: [
      {
        question: 'Can I play Snakes and Ladders online with friends and chat for free?',
        answer:
          'Yes. Create a free private room on Dicey, share your 6-character room code with 2 to 4 friends, and chat live while playing in any browser.',
      },
      {
        question: 'Can I play Snakes and Ladders against the computer without logging in?',
        answer:
          'Yes. Tap Play vs Computer to start an instant offline match against smart AI bots with zero registration.',
      },
      {
        question: 'Is Dicey Snakes and Ladders the same as Saamp Seedhi and Chutes and Ladders?',
        answer:
          'Yes! Snakes and Ladders, Saamp Seedhi (साँप सीढ़ी), and Chutes and Ladders are all names for the same classic 1–100 dice board game.',
      },
    ],
  },

  '/saamp-seedhi-game-online': {
    path: '/saamp-seedhi-game-online',
    gameType: 'snakes_and_ladders',
    lang: 'hi',
    navLabel: 'Saamp Seedhi (साँप सीढ़ी)',
    badge: 'साँप सीढ़ी 1–100',
    title: 'Saamp Seedhi Game Online Free — साँप सीढ़ी मल्टीप्लेयर और चैट | Dicey',
    description:
      'Saamp Seedhi (Saanp Seedi / Samp Sidi / साँप सीढ़ी) गेम ऑनलाइन फ्री खेलें Dicey पर। बिना डाउनलोड 2 से 4 दोस्तों के साथ प्राइवेट रूम, लाइव चैट, VS Computer और Pass & Play मोड।',
    keywords:
      'saamp seedhi game online, saanp seedi game free, samp sidi online multiplayer, साँप सीढ़ी गेम ऑनलाइन, सांप सीढ़ी गेम फ्री, snakes and ladders hindi, saamp seedhi with friends chat, Dicey',
    h1: 'साँप सीढ़ी गेम ऑनलाइन फ्री — Saamp Seedhi Multiplayer & Chat',
    lead: 'बचपन का सबसे मज़ेदार साँप सीढ़ी (Saamp Seedhi / Saanp Seedi) गेम अब सीधे अपने मोबाइल या लैपटॉप के ब्राउज़र में फ्री खेलें। दोस्तों के साथ प्राइवेट रूम बनाएं, लाइव चैट करें, या बिना लॉगिन कंप्यूटर के साथ खेलें।',
    primaryCta: { label: 'ऑनलाइन साँप सीढ़ी खेलें', action: 'online' },
    secondaryCta: { label: 'कंप्यूटर के साथ खेलें (VS Bot)', action: 'vs-computer' },
    highlights: [
      {
        title: 'दोस्तों के साथ प्राइवेट रूम + लाइव चैट',
        body: '6 अक्षरों का रूम कोड WhatsApp पर शेयर करें और 2 से 4 दोस्तों के साथ लाइव चैट करते हुए साँप सीढ़ी खेलें।',
      },
      {
        title: 'Classic और 6 से शुरू (Open on 6) नियम',
        body: 'अपनी पसंद से खेलें—सीधे किसी भी नंबर से शुरुआत करें या असली देसी नियम की तरह 6 आने पर गोटी खोलें।',
      },
      {
        title: 'बिना ऐप डाउनलोड 100% फ्री',
        body: 'कोई 100 MB का ऐप इंस्टॉल करने की ज़रूरत नहीं। Chrome या Safari में तुरंत खुलता है और Pass & Play भी सपोर्ट करता है।',
      },
    ],
    sections: [
      {
        heading: 'साँप सीढ़ी (Saamp Seedhi) ऑनलाइन कैसे खेलें?',
        paragraphs: [
          '1 से 100 तक की रेस में जो खिलाड़ी सबसे पहले सटीक (Exact) नंबर लाकर 100 पर पहुँचता है, वही जीतता है।',
        ],
        bullets: [
          'सीढ़ी (Ladder) के नीचे पहुँचने पर आपकी गोटी सीधे ऊपर चढ़ जाती है।',
          'साँप (Snake) के मुँह पर आने पर आप उसकी पूँछ तक नीचे फिसल जाते हैं।',
          'ऑनलाइन मोड में 2, 3 या 4 दोस्तों के साथ लाइव रूम चैट के मज़े लें, या ऑफलाइन VS Bot / Hot Seat खेलें।',
        ],
      },
    ],
    faqs: [
      {
        question: 'क्या Dicey पर साँप सीढ़ी गेम बिना डाउनलोड किए फ्री खेल सकते हैं?',
        answer:
          'हाँ! Dicey पर Saamp Seedhi (Snakes & Ladders) और Ludo दोनों 100% फ्री हैं और बिना किसी ऐप डाउनलोड के सीधे ब्राउज़र में चलते हैं।',
      },
      {
        question: 'क्या एक ही फोन पर परिवार के साथ Saamp Seedhi खेल सकते हैं?',
        answer:
          'हाँ, Hot Seat (Pass & Play) मोड चुनें और एक ही मोबाइल पर 2 से 4 लोग मिलकर बिना इंटरनेट के खेल सकते हैं।',
      },
    ],
  },

  '/chutes-and-ladders-online': {
    path: '/chutes-and-ladders-online',
    gameType: 'snakes_and_ladders',
    lang: 'en',
    navLabel: 'Chutes & Ladders Online',
    badge: 'CHUTES & LADDERS',
    title: 'Chutes and Ladders Online Free — Multiplayer with Friends & Chat | Dicey',
    description:
      'Play Chutes and Ladders (Snakes and Ladders) online free in your browser on Dicey. No download required—private 2 to 4 player multiplayer rooms with live chat, AI bots, and Pass & Play.',
    keywords:
      'chutes and ladders online, play chutes and ladders free, chutes and ladders multiplayer with friends, chutes and ladders browser game, snakes and ladders online free, Dicey',
    h1: 'Play Chutes and Ladders Online Free in Your Browser',
    lead: 'Enjoy the classic 1-to-100 Chutes and Ladders (Snakes and Ladders) board game online for free on Dicey. Host private multiplayer rooms with live chat, play against AI bots, or share one screen locally.',
    primaryCta: { label: 'Play Chutes & Ladders Online', action: 'online' },
    secondaryCta: { label: 'Play Offline vs Bot', action: 'vs-computer' },
    highlights: [
      {
        title: 'Instant Browser Play',
        body: 'No download, no coins, and no pop-up clutter—launch a 2 to 4 player game in seconds on phone or desktop.',
      },
      {
        title: 'Private Friend Rooms & Chat',
        body: 'Invite friends with a 6-character code and enjoy real-time room chat throughout the race to square 100.',
      },
      {
        title: 'Family-Friendly Pass & Play',
        body: 'Turn any phone, tablet, or laptop into a shared tabletop board for kids and family game nights.',
      },
    ],
    sections: [
      {
        heading: 'Chutes and Ladders vs. Snakes and Ladders',
        paragraphs: [
          'Chutes and Ladders is the popular American name for the timeless 1–100 board game also known globally as Snakes and Ladders and in India as Saamp Seedhi (Moksha Patam). Roll the die, climb ladders for shortcuts, avoid slides, and be the first player to reach 100.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Is Chutes and Ladders on Dicey free to play online?',
        answer:
          'Yes. All online multiplayer rooms, live room chat, VS Computer bots, and local Pass & Play modes are completely free.',
      },
      {
        question: 'How many players can play Chutes and Ladders together?',
        answer:
          '2, 3, or 4 players can play together online in private rooms, offline against AI bots, or locally on one device.',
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

export const SITE_ORIGIN = 'https://www.dicey.in';

export const HOME_FAQS: Array<{ question: string; answer: string }> = [
  {
    question: 'Can I play Ludo and Snakes and Ladders online for free without downloading an app?',
    answer:
      'Yes. Dicey runs directly in your mobile or desktop web browser on Android, iOS, Windows, and Mac with zero downloads and is 100% free to play.',
  },
  {
    question: 'Does Dicey online multiplayer have live chat?',
    answer:
      'Yes. Every online multiplayer Ludo and Snakes & Ladders room on Dicey includes built-in real-time room chat so you and your friends can talk in the lobby and during the match.',
  },
  {
    question: 'Can I play Snakes and Ladders (Saamp Seedhi / Chutes and Ladders) on Dicey?',
    answer:
      'Yes. Switch to Snakes & Ladders (Saamp Seedhi) right on the Dicey home screen to play 1–100 online multiplayer with friends, live chat, offline VS Bot, or local Pass & Play.',
  },
  {
    question: 'How do I play online multiplayer with friends on Dicey?',
    answer:
      'Pick Ludo or Snakes & Ladders, tap Play Online, sign in, and create a private room for 2, 3, or 4 players to get a 6-character room code. Share the code with your friends so they can join instantly.',
  },
  {
    question: 'Can I play Dicey offline against the computer or on one phone?',
    answer:
      'Yes. Choose VS Bot to play against smart offline AI or Hot Seat (Pass & Play) to play locally with 2 to 4 players on the same device—no login required.',
  },
];

export function buildHomeStructuredData(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: 'Dicey',
        alternateName: ['Dicey Arcade', 'Dicey Game'],
        url: `${SITE_ORIGIN}/`,
        logo: `${SITE_ORIGIN}/icon-512.png`,
      },
      {
        '@type': 'WebSite',
        name: 'Dicey',
        alternateName: [
          'Dicey Game',
          'Dicey Arcade',
          'Dicey Ludo',
          'Dicey Snakes and Ladders',
          'Dicey Saamp Seedhi',
        ],
        url: `${SITE_ORIGIN}/`,
      },
      {
        '@type': 'VideoGame',
        name: 'Dicey — Online Multiplayer Ludo & Snakes and Ladders',
        alternateName: [
          'Dicey',
          'Dicey Ludo',
          'Free Online Ludo Game',
          'Snakes and Ladders Online',
          'Saamp Seedhi Online',
          'Chutes and Ladders Online',
        ],
        url: `${SITE_ORIGIN}/`,
        image: `${SITE_ORIGIN}/og-image.png`,
        description: HOME_SEO_META.description,
        genre: ['Board Game', 'Strategy', 'Casual', 'Multiplayer'],
        playMode: ['MultiPlayer', 'SinglePlayer', 'CoOp'],
        applicationCategory: 'Game',
        operatingSystem: 'Web Browser',
        inLanguage: ['en', 'hi'],
        featureList: [
          'Free online multiplayer Ludo for 2 to 4 players',
          'Free online Snakes and Ladders (Saamp Seedhi / Chutes and Ladders)',
          'Built-in live room chat with friends',
          'Private 6-character room invite codes',
          '2v2 Team Ludo mode',
          'Offline VS Computer AI bots',
          'Local Pass & Play (Hot Seat) on one device',
        ],
        numberOfPlayers: {
          '@type': 'QuantitativeValue',
          minValue: 2,
          maxValue: 4,
        },
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'INR',
        },
      },
      {
        '@type': 'FAQPage',
        mainEntity: HOME_FAQS.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: faq.answer,
          },
        })),
      },
    ],
  };
}

export function buildPageStructuredData(page: SeoPageConfig): Record<string, unknown> {
  const pageUrl = `${SITE_ORIGIN}${page.path}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        name: page.title,
        description: page.description,
        url: pageUrl,
        inLanguage: page.lang,
        isPartOf: {
          '@type': 'WebSite',
          name: 'Dicey',
          url: `${SITE_ORIGIN}/`,
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Dicey Ludo Home',
            item: `${SITE_ORIGIN}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: page.navLabel,
            item: pageUrl,
          },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: page.faqs.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: faq.answer,
          },
        })),
      },
    ],
  };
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
  const isSeoPage = isSeoRoutePath(normalized);
  const isIndexable = normalized === '/' || isSeoPage;
  const meta = isSeoPage ? SEO_PAGES[normalized] : HOME_SEO_META;
  const canonicalUrl = `${SITE_ORIGIN}${meta.path === '/' ? '/' : meta.path}`;

  document.documentElement.lang = meta.lang;
  document.title = titleOverride || meta.title;

  upsertMeta('meta[name="description"]', 'name', 'description', meta.description);
  upsertMeta('meta[name="keywords"]', 'name', 'keywords', meta.keywords);
  upsertMeta('meta[name="robots"]', 'name', 'robots', isIndexable ? 'index, follow' : 'noindex, follow');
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

  if (isIndexable) {
    const ldData = isSeoPage ? buildPageStructuredData(SEO_PAGES[normalized]) : buildHomeStructuredData();
    let ldScript = document.head.querySelector<HTMLScriptElement>('script[type="application/ld+json"]');
    if (!ldScript) {
      ldScript = document.createElement('script');
      ldScript.type = 'application/ld+json';
      document.head.appendChild(ldScript);
    }
    ldScript.textContent = JSON.stringify(ldData);
  }
}
