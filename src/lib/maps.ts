/**
 * Bouwt een route-URL uit losse adresvelden.
 * Op iPhone/iPad opent de locatie direct in Apple Kaarten, dat standaard
 * beschikbaar is op iOS. Op andere apparaten opent Google Maps met dezelfde
 * bestemming. Beide URLs werken ook als browserfallback.
 */
export function buildMapsUrl(parts: {
  adres?: string | null;
  postcode?: string | null;
  plaats?: string | null;
  provincie?: string | null;
  land?: string | null;
}): string | null {
  const adres = parts.adres?.trim();
  const postcode = parts.postcode?.trim();
  const plaats = parts.plaats?.trim();
  const provincie = parts.provincie?.trim();
  const land = parts.land?.trim() || 'Nederland';

  if (!adres && !postcode && !plaats) return null;

  const segments = [
    adres,
    [postcode, plaats].filter(Boolean).join(' ').trim() || null,
    provincie,
    land,
  ].filter((s): s is string => !!s && s.length > 0);

  const destination = encodeURIComponent(segments.join(', '));
  const isAppleMobile = typeof navigator !== 'undefined' &&
    (/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  if (isAppleMobile) {
    return `https://maps.apple.com/?daddr=${destination}`;
  }

  return `https://www.google.com/maps/dir/?api=1&destination=${destination}&dir_action=navigate`;
}

/**
 * Bouwt een Google Search-URL uit losse tekstdelen.
 * Lege/whitespace-only entries worden genegeerd. Retourneert null als
 * er geen bruikbare tekst over is.
 */
export function buildGoogleSearchUrl(parts: Array<string | null | undefined>): string | null {
  const cleaned = parts
    .map((p) => (p ?? '').toString().trim())
    .filter((p) => p.length > 0);
  if (cleaned.length === 0) return null;
  const query = encodeURIComponent(cleaned.join(' '));
  return `https://www.google.com/search?q=${query}`;
}

/** Convenience: Google Search-URL voor een adres. */
export function buildAdresSearchUrl(parts: {
  adres?: string | null;
  postcode?: string | null;
  plaats?: string | null;
}): string | null {
  return buildGoogleSearchUrl([parts.adres, parts.postcode, parts.plaats]);
}
