export type LegalRoutePath = '/privacy' | '/terms' | '/delete-account';

export interface LegalSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface LegalPageConfig {
  path: LegalRoutePath;
  navLabel: string;
  badge: string;
  title: string;
  description: string;
  h1: string;
  lead: string;
  updatedAt: string;
  cta?: { label: string; href: string };
  sections: LegalSection[];
}

export const LEGAL_PAGES: Record<LegalRoutePath, LegalPageConfig> = {
  '/privacy': {
    path: '/privacy',
    navLabel: 'Privacy Policy',
    badge: 'PRIVACY POLICY',
    title: 'Privacy Policy | Dicey',
    description:
      'Privacy Policy for Dicey (web and Android app). Learn what data Dicey collects, how it is protected in transit, and how you can delete your account.',
    h1: 'Dicey Privacy Policy',
    lead: 'This Privacy Policy explains how Dicey ("we", "our", "us") collects, uses, and protects your information across the Dicey web app (www.dicey.in) and the Dicey mobile app (in.dicey.arcade).',
    updatedAt: 'December 2026',
    sections: [
      {
        heading: '1. Information We Collect',
        paragraphs: [
          'Offline modes (Pass & Play and vs Computer) work without an account and do not require sending personal information to our servers.',
          'When you create an online Dicey account or play online multiplayer, we collect only the information needed to run the game:',
        ],
        bullets: [
          'Account details: display name, unique username, email address, and a securely hashed password.',
          'Gameplay & social data: user ID, friends list, room invites, match statistics, and active room state.',
          'Room text chat: messages sent in online rooms are stored temporarily to deliver room chat and investigate player reports.',
          'Live voice chat: optional microphone audio is transmitted in real time over WebRTC only while you are unmuted. Voice audio is ephemeral and is not recorded or stored on our servers.',
          'Moderation & safety records: player or message reports you submit or receive so we can review abuse.',
          'Diagnostics (optional): minimal error or connectivity diagnostics when enabled, never containing passwords or private chat content.',
        ],
      },
      {
        heading: '2. How We Use Your Information',
        paragraphs: [
          'We use your data strictly to provide and secure Dicey:',
        ],
        bullets: [
          'Authenticate your account, verify your email with one-time codes, and support password resets.',
          'Host real-time multiplayer Ludo and Snakes & Ladders rooms, friends lists, and room invites.',
          'Enforce Community Guidelines, prevent spam or abuse, and review moderation reports.',
          'We do not sell your personal data, and we do not show third-party advertising or use Advertising IDs.',
        ],
      },
      {
        heading: '3. Data Security & Encryption',
        paragraphs: [
          'All network traffic between the Dicey apps and our servers is encrypted in transit using HTTPS and secure WebSockets (WSS). Passwords are hashed using bcrypt, and mobile session tokens are stored in encrypted device storage.',
        ],
      },
      {
        heading: '4. Data Retention & Account Deletion',
        paragraphs: [
          'You can permanently delete your Dicey account at any time inside the app (Profile → Delete Account), on the web, or by visiting our Account Deletion page.',
          'When you confirm account deletion, your profile, credentials, active sessions, friendships, and pending room invites are permanently removed immediately. Historical multiplayer match records are retained in anonymized form ("Deleted Player") so opponents’ match statistics remain intact, and safety/moderation report records may be retained for up to 90 days to prevent abuse.',
        ],
      },
      {
        heading: '5. Children’s Privacy',
        paragraphs: [
          'Dicey online multiplayer includes live user-to-user text and voice chat and is intended for users aged 13 and older. We do not knowingly collect personal information from children under 13. If you believe a child under 13 has created an account, contact us so we can delete it.',
        ],
      },
      {
        heading: '6. Contact Us',
        paragraphs: [
          'If you have questions about this Privacy Policy or your data, email us at support@dicey.in.',
        ],
      },
    ],
  },

  '/terms': {
    path: '/terms',
    navLabel: 'Terms of Service',
    badge: 'TERMS OF SERVICE',
    title: 'Terms of Service & Community Guidelines | Dicey',
    description:
      'Terms of Service and Community Guidelines for Dicey online Ludo and Snakes & Ladders.',
    h1: 'Dicey Terms of Service',
    lead: 'By using Dicey on the web (www.dicey.in) or mobile (in.dicey.arcade), you agree to these Terms of Service and our Community Guidelines.',
    updatedAt: 'December 2026',
    sections: [
      {
        heading: '1. Free Casual Board Game — No Real-Money Gambling',
        paragraphs: [
          'Dicey is a free-to-play casual board game offering Ludo and Snakes & Ladders. Dicey does not offer real-money gambling, wagering, cash prizes, or paid virtual currency.',
        ],
      },
      {
        heading: '2. Accounts & Eligibility',
        paragraphs: [
          'Online multiplayer accounts are intended for users aged 13 and older. You are responsible for keeping your login credentials secure and for activity under your account.',
        ],
      },
      {
        heading: '3. Community Guidelines (Text & Voice Chat)',
        paragraphs: [
          'To keep rooms welcoming for everyone, you must not use room chat, voice chat, display names, or usernames to:',
        ],
        bullets: [
          'Harass, threaten, bully, or impersonate other players.',
          'Share hate speech, slurs, explicit sexual content, or illegal material.',
          'Spam links, scams, or disrupt games through automated scripts or exploits.',
        ],
      },
      {
        heading: '4. Reporting, Blocking & Enforcement',
        paragraphs: [
          'You can block any player in a room to immediately hide their chat messages and mute their voice audio, and you can report players or messages directly in the app. We may suspend or terminate accounts that violate these guidelines.',
        ],
      },
      {
        heading: '5. Service Availability & Changes',
        paragraphs: [
          'Dicey is provided "as is" without warranties of uninterrupted availability. We may update features, perform maintenance, or revise these Terms as the service evolves.',
        ],
      },
      {
        heading: '6. Contact',
        paragraphs: [
          'For support, moderation inquiries, or questions about these Terms, contact support@dicey.in.',
        ],
      },
    ],
  },

  '/delete-account': {
    path: '/delete-account',
    navLabel: 'Delete Account',
    badge: 'ACCOUNT DELETION',
    title: 'Delete Your Dicey Account | Dicey',
    description:
      'How to permanently delete your Dicey account and associated data from the mobile app, web browser, or via support.',
    h1: 'Delete Your Dicey Account',
    lead: 'You can permanently delete your Dicey account and personal data at any time — even if you have already uninstalled the mobile app.',
    updatedAt: 'December 2026',
    cta: { label: 'Sign In & Delete Account Now', href: '/profile/delete-account' },
    sections: [
      {
        heading: 'Option 1: Delete Immediately on the Web',
        paragraphs: [
          'If you have access to your registered email address, you can delete your account right now from any browser:',
        ],
        bullets: [
          'Open the Delete Account page in your profile using the button above (you will be asked to sign in first if you are not logged in).',
          'Request a 6-digit verification OTP sent to your registered email.',
          'Enter the OTP and confirm permanent deletion.',
        ],
      },
      {
        heading: 'Option 2: Delete Inside the Dicey Mobile App',
        paragraphs: [
          'Open the Dicey app, go to Profile → Account → Delete account, request the email OTP, and confirm deletion. All local session tokens are cleared immediately.',
        ],
      },
      {
        heading: 'Option 3: Request Deletion by Email',
        paragraphs: [
          'If you cannot sign in, send an email from your registered address to support@dicey.in with the subject "Account Deletion Request" and your Dicey username. We will verify ownership and process your request within 7 days.',
        ],
      },
      {
        heading: 'What Data Is Deleted vs. Retained',
        paragraphs: [
          'Once confirmed, account deletion is permanent and cannot be undone:',
        ],
        bullets: [
          'Permanently deleted immediately: your name, username, email address, password hash, active sessions, friendships, and pending room invites.',
          'Anonymized immediately: historical multiplayer match records have your display name replaced with "Deleted Player" so opponents’ match stats remain accurate.',
          'Temporarily retained (up to 90 days): abuse and moderation report records involving reported chat content, retained solely for trust and safety compliance before automatic removal.',
        ],
      },
    ],
  },
};

export const LEGAL_ROUTE_LIST: LegalPageConfig[] = Object.values(LEGAL_PAGES);

export function isLegalRoutePath(pathname: string): pathname is LegalRoutePath {
  return pathname in LEGAL_PAGES;
}
