/** Locale key for a feedback tag ("Veg-friendly breakfast" → "veg_friendly_breakfast"). */
export const tagKey = (tag: string) =>
  tag
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
