/**
 * Bouwt een Google Maps zoek-URL uit losse adresvelden.
 * Opent de locatiekaart in plaats van direct een route te starten.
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

  const query = encodeURIComponent(segments.join(', '));
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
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

/** Legacy CRM address chip: explicitly launch the installed Google Maps app
 * on iOS, not a directions request or Apple Maps. Retain the HTTPS alternative
 * because a web app cannot reliably detect whether Google Maps is installed.
 */
export function googleMapsAddressLinks(
  webUrl: string | null,
  device: { userAgent: string; maxTouchPoints: number },
): { primary: string | null; browser: string | null } {
  if (!webUrl) return { primary: null, browser: null };
  const ios = /iPhone|iPad|iPod/i.test(device.userAgent) ||
    (/Macintosh/i.test(device.userAgent) && device.maxTouchPoints > 1);
  if (!ios) return { primary: webUrl, browser: null };

  const parsed = new URL(webUrl);
  const query = parsed.searchParams.get('query');
  if (parsed.origin !== 'https://www.google.com' ||
      parsed.pathname !== '/maps/search/' ||
      parsed.searchParams.get('api') !== '1' || !query) {
    return { primary: webUrl, browser: null };
  }
  return {
    primary: 'comgooglemaps://?q=' + encodeURIComponent(query),
    browser: webUrl,
  };
}
