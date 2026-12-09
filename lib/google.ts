import { google } from "googleapis";
import { getSession } from "./session";

export function googleOAuth() {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) throw new Error("Configuration Google OAuth manquante.");
  return new google.auth.OAuth2(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI);
}

export async function gmailClient() {
  const session = await getSession();
  if (session.provider !== "google" || !session.email) throw new Error("NOT_CONNECTED");
  const oauth = googleOAuth();
  oauth.setCredentials({ refresh_token: session.googleRefreshToken, access_token: session.accessToken, expiry_date: session.expiresAt });
  oauth.on("tokens", async tokens => {
    if (tokens.refresh_token) session.googleRefreshToken = tokens.refresh_token;
    if (tokens.access_token) session.accessToken = tokens.access_token;
    if (tokens.expiry_date) session.expiresAt = tokens.expiry_date;
    await session.save();
  });
  return google.gmail({ version: "v1", auth: oauth });
}
