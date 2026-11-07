import config from '../config/config.js';

export interface EmailMessage {
    to: string;
    subject: string;
    html: string;
}

export const sendEmail = async (message: EmailMessage): Promise<boolean> => {
    if (!config.isProduction) return false;
    if (!config.resendApiKey || !config.mailFrom) {
        throw new Error('Email provider is not configured.');
    }

    const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${config.resendApiKey}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            from: config.mailFrom,
            to: [message.to],
            subject: message.subject,
            html: message.html,
        }),
        signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error(`Email provider rejected the request (${response.status}): ${detail.slice(0, 300)}`);
    }
    return true;
};
