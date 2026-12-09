import { getIronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";

export type MailSession = {
  provider?: "google" | "microsoft";
  email?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  googleRefreshToken?: string;
  oauthState?: string;
};

function getSessionOptions(): SessionOptions {
  const password = process.env.SESSION_PASSWORD;

  // Validate at request time, not during Next.js build-time route analysis.
  if (process.env.NODE_ENV === "production" && (!password || password.length < 32)) {
    throw new Error("Configuration serveur manquante : SESSION_PASSWORD doit contenir au moins 32 caractères.");
  }

  return {
    cookieName: "oramail_session",
    password: password || "development-only-session-password-change-me-123456",
    cookieOptions: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7
    }
  };
}

export async function getSession() {
  return getIronSession<MailSession>(await cookies(), getSessionOptions());
}
