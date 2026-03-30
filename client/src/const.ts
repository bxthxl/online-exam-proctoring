export { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";

// Local login only — no external OAuth
export const getLoginUrl = () => {
  return "/login";
};