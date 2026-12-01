import { createHash } from 'node:crypto';
import { Router, type Request } from 'express';
import authController from './auth.controller.js';
import { authenticate } from '../../shared/middlewares/authenticate.middleware.js';
import { validate } from '../../shared/middlewares/validate.middleware.js';
import { rateLimiter } from '../../shared/middlewares/rate-limiter.middleware.js';
import {
    registerSchema,
    loginSchema,
    refreshTokenSchema,
    changePasswordSchema,
    forgotPasswordSchema,
    resetPasswordSchema,
    updateProfileSchema,
    verifyEmailSchema,
    resendVerificationSchema,
    checkUsernameSchema,
    confirmDeleteAccountSchema,
} from './auth.validator.js';

const router = Router();

const ipAndEmailKey = (prefix: string) => (req: Request): string => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!rawEmail) return `${prefix}:${ip}`;
    const emailHash = createHash('sha256').update(rawEmail).digest('hex').slice(0, 24);
    return `${prefix}:${ip}:${emailHash}`;
};

const emailKey = (prefix: string) => (req: Request): string => {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!rawEmail) {
        const ip = req.ip || req.socket.remoteAddress || 'unknown';
        return `${prefix}:ip:${ip}`;
    }
    const emailHash = createHash('sha256').update(rawEmail).digest('hex').slice(0, 24);
    return `${prefix}:${emailHash}`;
};

const userKey = (prefix: string) => (req: Request): string => {
    const id = req.user?.userId || req.ip || req.socket.remoteAddress || 'unknown';
    return `${prefix}:${id}`;
};

// Public routes with rate limiting
router.post(
    '/register',
    rateLimiter({ prefix: 'ratelimit:register', maxRequests: 10, windowSeconds: 3600 }),
    validate(registerSchema),
    authController.register
);

router.post(
    '/login',
    rateLimiter({ prefix: 'ratelimit:login:ip', maxRequests: 30, windowSeconds: 900 }),
    rateLimiter({
        prefix: 'ratelimit:login:account',
        maxRequests: 5,
        windowSeconds: 900,
        keyGenerator: ipAndEmailKey('ratelimit:login:account'),
    }),
    rateLimiter({
        prefix: 'ratelimit:login:email',
        maxRequests: 15,
        windowSeconds: 900,
        keyGenerator: emailKey('ratelimit:login:email'),
    }),
    validate(loginSchema),
    authController.login
);

router.post(
    '/verify-email',
    rateLimiter({ prefix: 'ratelimit:verify-email', maxRequests: 10, windowSeconds: 3600 }),
    validate(verifyEmailSchema),
    authController.verifyEmail
);

router.post(
    '/resend-verification',
    rateLimiter({ prefix: 'ratelimit:resend-verification', maxRequests: 3, windowSeconds: 900 }),
    validate(resendVerificationSchema),
    authController.resendVerification
);

router.post(
    '/refresh-token',
    rateLimiter({ prefix: 'ratelimit:refresh', maxRequests: 20, windowSeconds: 900 }),
    validate(refreshTokenSchema),
    authController.refreshToken
);

router.post(
    '/logout',
    rateLimiter({ prefix: 'ratelimit:logout', maxRequests: 30, windowSeconds: 60 }),
    authController.logout
);

router.post(
    '/forgot-password',
    rateLimiter({ prefix: 'ratelimit:forgot-password', maxRequests: 3, windowSeconds: 900 }),
    validate(forgotPasswordSchema),
    authController.forgotPassword
);

router.post(
    '/reset-password',
    rateLimiter({ prefix: 'ratelimit:reset-password', maxRequests: 5, windowSeconds: 900 }),
    validate(resetPasswordSchema),
    authController.resetPassword
);

// Public username availability check
router.get(
    '/username-available',
    rateLimiter({ prefix: 'ratelimit:username-check', maxRequests: 60, windowSeconds: 60 }),
    validate(checkUsernameSchema),
    authController.checkUsername
);

// Optional session probe (returns 200 with user: null when unauthenticated, avoiding noisy browser 401 logs)
router.get(
    '/session',
    rateLimiter({ prefix: 'ratelimit:session', maxRequests: 60, windowSeconds: 60 }),
    authController.getSession
);

// Protected routes (require valid JWT access token)
router.get(
    '/me',
    authenticate,
    rateLimiter({
        prefix: 'ratelimit:me:get',
        maxRequests: 60,
        windowSeconds: 60,
        keyGenerator: userKey('ratelimit:me:get'),
    }),
    authController.getProfile
);

router.patch(
    '/me',
    authenticate,
    rateLimiter({
        prefix: 'ratelimit:me:update',
        maxRequests: 20,
        windowSeconds: 60,
        keyGenerator: userKey('ratelimit:me:update'),
    }),
    validate(updateProfileSchema),
    authController.updateProfile
);

router.post(
    '/change-password',
    authenticate,
    rateLimiter({
        prefix: 'ratelimit:change-password',
        maxRequests: 5,
        windowSeconds: 900,
        keyGenerator: userKey('ratelimit:change-password'),
    }),
    validate(changePasswordSchema),
    authController.changePassword
);

router.post(
    '/logout-all',
    rateLimiter({ prefix: 'ratelimit:logout-all', maxRequests: 10, windowSeconds: 900 }),
    authenticate,
    authController.logoutAll
);

router.post(
    '/delete-account/request-otp',
    authenticate,
    rateLimiter({
        prefix: 'ratelimit:delete-account:request',
        maxRequests: 10,
        windowSeconds: 900,
        keyGenerator: userKey('ratelimit:delete-account:request'),
    }),
    authController.requestDeleteAccountOtp
);

router.post(
    '/delete-account/confirm',
    authenticate,
    rateLimiter({
        prefix: 'ratelimit:delete-account:confirm',
        maxRequests: 10,
        windowSeconds: 900,
        keyGenerator: userKey('ratelimit:delete-account:confirm'),
    }),
    validate(confirmDeleteAccountSchema),
    authController.confirmDeleteAccount
);

export default router;
