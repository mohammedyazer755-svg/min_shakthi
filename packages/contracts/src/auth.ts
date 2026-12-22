import { z } from 'zod';

export const UserRoleSchema = z.enum(['viewer', 'operator', 'admin']);
export type UserRole = z.infer<typeof UserRoleSchema>;

const LoginNameSchema = z.string().trim().min(1).max(255).transform(value => value.toLowerCase());
const PasswordSchema = z.string().min(8).max(128);
export const LoginRequestSchema = z.union([
  z.object({ username: LoginNameSchema, password: PasswordSchema }).strict(),
  z.object({ email: LoginNameSchema, password: PasswordSchema }).strict(),
]);
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

const MqttIdSchema = z.string().trim().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/);
export const CreateDeviceAccountSchema = z.object({
  username: z.string().trim().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$/).transform(value => value.toLowerCase()),
  password: z.string().min(12).max(128),
  deviceId: MqttIdSchema,
  channels: z.array(MqttIdSchema).min(1).max(5).refine(ids => new Set(ids).size === ids.length).optional(),
}).strict();
export type CreateDeviceAccount = z.infer<typeof CreateDeviceAccountSchema>;

export const AuthUserSchema = z.object({
  id: z.string().uuid(),
  email: LoginNameSchema,
  deviceId: MqttIdSchema.optional(),
  displayName: z.string().min(1),
  role: UserRoleSchema,
  siteId: z.string().uuid(),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

export const LoginResponseSchema = z.object({
  accessToken: z.string().min(1),
  user: AuthUserSchema,
  expiresInSeconds: z.number().int().positive(),
  csrfToken: z.string().min(1),
});
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

export const RefreshResponseSchema = z.object({
  accessToken: z.string().min(1),
  user: AuthUserSchema,
  expiresInSeconds: z.number().int().positive(),
  csrfToken: z.string().min(1),
});
export type RefreshResponse = z.infer<typeof RefreshResponseSchema>;

export const UserSessionSchema = z.object({
  sessionId: z.string().uuid(),
  userId: z.string().uuid(),
  siteId: z.string().uuid(),
  role: UserRoleSchema,
  expiresAt: z.string().datetime(),
});
export type UserSession = z.infer<typeof UserSessionSchema>;
