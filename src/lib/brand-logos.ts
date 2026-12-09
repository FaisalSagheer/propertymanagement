/**
 * Saved display settings may still hold the old default wordmark paths. Those
 * files were repurposed (and may be cached by browsers under the old names), so
 * map them to the current files. Custom uploaded logos pass through unchanged.
 */
const LEGACY: Record<string, string> = {
  "/images/logo-light.png": "/images/tenure-logo-light.png",
  "/images/logo-dark.png": "/images/tenure-logo-dark.png",
};

export const resolveLogoPath = (url: string): string => LEGACY[url] ?? url;
