import { describe, expect, it } from 'vitest';
import { buildMapsUrl, googleMapsAddressLinks } from './maps';

const web = buildMapsUrl({ adres: 'Teststraat 2 A & B', postcode: '1234 AB', plaats: 'Utrecht' })!;
const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', maxTouchPoints: 5 };
describe('Legacy CRM Google Maps adres openen', () => {
  it('uses the installed Google Maps iOS app for the address search and keeps the HTTPS alternative', () => {
    const links = googleMapsAddressLinks(web, iphone);
    expect(links.primary).toBe('comgooglemaps://?q='+encodeURIComponent('Teststraat 2 A & B, 1234 AB Utrecht, Nederland'));
    expect(links.browser).toBe(web);
    expect(links.primary).not.toContain('daddr=');
  });
  it('recognises iPadOS desktop user agent', () => {
    expect(googleMapsAddressLinks(web,{userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X)',maxTouchPoints:5}).primary).toMatch(/^comgooglemaps:/);
  });
  it.each([{userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X)',maxTouchPoints:0},{userAgent:'Mozilla/5.0 (Linux; Android 15)',maxTouchPoints:5},{userAgent:'Windows',maxTouchPoints:0}])('preserves the cross-platform search URL for other devices',device=>{
    expect(googleMapsAddressLinks(web,device)).toEqual({primary:web,browser:null});
  });
  it('does not launch anything for missing address',()=>{
    expect(googleMapsAddressLinks(buildMapsUrl({}),iphone)).toEqual({primary:null,browser:null});
  });
  it('does not convert a directions link into an app search',()=>{
    const directions='https://www.google.com/maps/dir/?api=1&destination=Utrecht';
    expect(googleMapsAddressLinks(directions,iphone)).toEqual({primary:directions,browser:null});
  });
});
