import type { Request } from "express";

type SameSite = "lax" | "strict" | "none";

export function getSessionCookieOptions(req: Request) {
  const isDev = process.env.NODE_ENV === "development";

  // If you ever run behind a proxy, this helps, but doesn't hurt locally
  // (Express uses req.secure when trust proxy is enabled)
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";

  return {
    httpOnly: true,
    path: "/",
    // ✅ In dev on localhost, DO NOT force secure cookies
    secure: isDev ? false : isHttps,
    // ✅ Lax works best for same-site app + API on localhost
    sameSite: (isDev ? "lax" : "lax") as SameSite,
  };
}