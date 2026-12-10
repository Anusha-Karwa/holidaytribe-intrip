import type { Role } from './enums';

/** Claims carried in our JWT access tokens. */
export interface AuthClaims {
  sub: string; // profile id
  role: Role;
  phone?: string;
  email?: string;
}

/** Standard error body returned by the API. Never includes stack traces. */
export interface ApiError {
  error: { code: string; message: string };
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
}
