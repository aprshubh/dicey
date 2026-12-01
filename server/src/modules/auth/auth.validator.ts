import { z } from 'zod';

const MAX_BCRYPT_PASSWORD_BYTES = 72;

const passwordValidation = z
    .string()
    .min(8, 'Password must be at least 8 characters long')
    .max(MAX_BCRYPT_PASSWORD_BYTES, 'Password cannot exceed 72 characters')
    .refine(
        (password) => Buffer.byteLength(password, 'utf8') <= MAX_BCRYPT_PASSWORD_BYTES,
        'Password cannot exceed 72 UTF-8 bytes'
    )
    .regex(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?~`])/,
        'Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character'
    );

const usernameValidation = z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Username must be at least 3 characters long')
    .max(20, 'Username cannot exceed 20 characters')
    .regex(/^[a-z0-9_]+$/, 'Username can only contain lowercase letters, numbers, and underscores');

export const registerSchema = z.object({
    body: z.object({
        name: z
            .string()
            .trim()
            .min(2, 'Name must be at least 2 characters long')
            .max(50, 'Name cannot exceed 50 characters'),
        username: usernameValidation.optional(),
        email: z
            .string()
            .trim()
            .toLowerCase()
            .email('Please provide a valid email address'),
        password: passwordValidation,
    }),
});

export const verifyEmailSchema = z.object({
    body: z.object({
        token: z.string().trim().regex(/^\d{6}$/, 'Verification code must be a 6-digit OTP'),
        email: z.string().trim().toLowerCase().email('Please provide a valid email address'),
    }),
});

export const resendVerificationSchema = z.object({
    body: z.object({
        email: z.string().trim().toLowerCase().email('Please provide a valid email address'),
    }),
});

export const loginSchema = z.object({
    body: z.object({
        email: z
            .string()
            .trim()
            .toLowerCase()
            .email('Please provide a valid email address'),
        password: z.string().min(1, 'Password cannot be empty'),
    }),
});

export const refreshTokenSchema = z.object({
    body: z
        .object({
            refreshToken: z.string().optional(),
        })
        .optional(),
});

export const changePasswordSchema = z.object({
    body: z
        .object({
            currentPassword: z.string().min(1, 'Current password is required'),
            newPassword: passwordValidation,
        })
        .refine((data) => data.currentPassword !== data.newPassword, {
            message: 'New password must be different from current password',
            path: ['newPassword'],
        }),
});

export const forgotPasswordSchema = z.object({
    body: z.object({
        email: z
            .string()
            .trim()
            .toLowerCase()
            .email('Please provide a valid email address'),
    }),
});

export const resetPasswordSchema = z.object({
    body: z.object({
        token: z.string().trim().regex(/^\d{6}$/, 'Reset code must be a 6-digit OTP'),
        newPassword: passwordValidation,
        email: z.string().trim().toLowerCase().email('Please provide a valid email address'),
    }),
});

export const updateProfileSchema = z.object({
    body: z.object({
        name: z
            .string()
            .trim()
            .min(2, 'Name must be at least 2 characters long')
            .max(50, 'Name cannot exceed 50 characters')
            .optional(),
        username: usernameValidation.optional(),
    }),
});

export const checkUsernameSchema = z.object({
    query: z.object({
        username: usernameValidation,
    }),
});

export const confirmDeleteAccountSchema = z.object({
    body: z.object({
        otp: z.string().trim().regex(/^\d{6}$/, 'Delete account code must be a 6-digit OTP'),
    }),
});

export type RegisterInput = z.infer<typeof registerSchema>['body'];
export type LoginInput = z.infer<typeof loginSchema>['body'];
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>['body'];
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>['body'];
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>['body'];
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>['body'];
export type ConfirmDeleteAccountInput = z.infer<typeof confirmDeleteAccountSchema>['body'];
