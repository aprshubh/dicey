import config from '../../config/config.js';

export interface EmailMessage {
    to: string;
    subject: string;
    html: string;
}

const MAX_RETRIES = 3;

export const sendEmail = async (message: EmailMessage): Promise<boolean> => {
    if (!config.resendApiKey || !config.mailFrom) {
        throw new Error('Email provider is not configured.');
    }

    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
        try {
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

            if (response.ok) return true;

            const detail = await response.text().catch(() => '');
            const error = new Error(
                `Email provider rejected the request (${response.status}): ${detail.slice(0, 300)}`,
            );
            // Do not retry 4xx client/domain rejections (except 429 rate-limit)
            if (response.status < 500 && response.status !== 429) {
                return Promise.reject(error);
            }
            lastError = error;
        } catch (err) {
            lastError = err;
        }

        if (attempt < MAX_RETRIES) {
            await new Promise((resolve) => setTimeout(resolve, attempt * 400));
        }
    }

    throw lastError instanceof Error ? lastError : new Error('Email delivery failed.');
};
