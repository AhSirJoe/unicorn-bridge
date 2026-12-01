/*
 * Who is signed in.
 *  - Production: Cloudflare Access sends a one-time code to a Columbia email and adds a signed
 *    token to every request (Cf-Access-Jwt-Assertion). We verify it against the team's keys.
 *  - Local development (AUTH_MODE=dev): the app's own sign-in screen shows the code on screen
 *    and sets a cookie, so the app can be tested without Cloudflare.
 */
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Env } from "./env";

export const COLUMBIA_EMAIL = /^[^\s@]+@([a-z0-9-]+\.)*columbia\.edu$/i;
const DEV_COOKIE = "bridge_dev_email";

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let jwksDomain = "";

export interface Identity {
  email: string;
  isTeam: boolean;
}

export async function identify(req: Request, env: Env): Promise<Identity | null> {
  let email: string | null = null;
  if (env.AUTH_MODE === "dev") {
    email = readCookie(req, DEV_COOKIE);
  } else {
    const token = req.headers.get("Cf-Access-Jwt-Assertion");
    if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
    if (!jwks || jwksDomain !== env.ACCESS_TEAM_DOMAIN) {
      jwks = createRemoteJWKSet(new URL(`https://${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`));
      jwksDomain = env.ACCESS_TEAM_DOMAIN;
    }
    try {
      const { payload } = await jwtVerify(token, jwks, { issuer: `https://${env.ACCESS_TEAM_DOMAIN}`, audience: env.ACCESS_AUD });
      email = typeof payload.email === "string" ? payload.email : null;
    } catch {
      return null;
    }
  }
  if (!email) return null;
  email = email.toLowerCase();
  const team = (env.TEAM_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  // "*" makes every signed-in user an admin (CMC tools and team view). Access still decides who can sign in.
  return { email, isTeam: team.includes("*") || team.includes(email) };
}

export function devCookie(email: string | null): string {
  return email
    ? `${DEV_COOKIE}=${encodeURIComponent(email)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 14}`
    : `${DEV_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function readCookie(req: Request, name: string): string | null {
  const raw = req.headers.get("Cookie") ?? "";
  for (const part of raw.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return null;
}
