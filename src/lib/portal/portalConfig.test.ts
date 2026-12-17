import { describe, expect, it } from 'vitest';
import { leesPortalBrowserConfig } from './portalConfig';
const config = {
  VITE_PORTAL_ENABLED:'true',
  VITE_PORTAL_AUTH_URL:'https://abcdefghijklmnopqrst.supabase.co',
  VITE_PORTAL_CRM_AUTH_URL:'https://zyxwvutsrqponmlkjihg.supabase.co',
  VITE_PORTAL_AUTH_PUBLISHABLE_KEY:'sb_publishable_test_only',
};
describe('isolated portal browser configuration',()=>{
  it('defaults to disabled',()=>expect(leesPortalBrowserConfig({})).toBeNull());
  it('requires distinct projects and a publishable key',()=>{
    expect(leesPortalBrowserConfig(config)).toEqual({authUrl:config.VITE_PORTAL_AUTH_URL,publishableKey:config.VITE_PORTAL_AUTH_PUBLISHABLE_KEY});
    expect(leesPortalBrowserConfig({...config,VITE_PORTAL_CRM_AUTH_URL:config.VITE_PORTAL_AUTH_URL})).toBeNull();
    expect(leesPortalBrowserConfig({...config,VITE_PORTAL_CRM_AUTH_URL:''})).toBeNull();
    expect(leesPortalBrowserConfig({...config,VITE_PORTAL_AUTH_PUBLISHABLE_KEY:'sb_secret_never'})).toBeNull();
  });
  it('projects versioned terms only on explicit opt-in',()=>{
    expect(leesPortalBrowserConfig(config)?.versionedTerms).toBeUndefined();
    expect(leesPortalBrowserConfig({...config,VITE_CONNECT_VERSIONED_TERMS_ENABLED:'true'})?.versionedTerms).toBe(true);
  });
  it('requires both explicit versioned terms and onboarding opt-ins',()=>{
    expect(leesPortalBrowserConfig({...config,VITE_CONNECT_ONBOARDING_NDA_ENABLED:'true'})?.onboardingNda).toBeUndefined();
    expect(leesPortalBrowserConfig({...config,VITE_CONNECT_VERSIONED_TERMS_ENABLED:'true'})?.onboardingNda).toBeUndefined();
    expect(leesPortalBrowserConfig({...config,VITE_CONNECT_VERSIONED_TERMS_ENABLED:'true',VITE_CONNECT_ONBOARDING_NDA_ENABLED:'true'})?.onboardingNda).toBe(true);
  });
  it('rejects untrusted or noncanonical authentication origins',()=>{
    for(const url of ['http://abcdefghijklmnopqrst.supabase.co','https://abcdefghijklmnopqrst.supabase.co.evil.invalid','https://abcdefghijklmnopqrst.supabase.co/auth/v1','https://user@abcdefghijklmnopqrst.supabase.co','https://abcdefghijklmnopqrst.supabase.co?x=1']){
      expect(leesPortalBrowserConfig({...config,VITE_PORTAL_AUTH_URL:url})).toBeNull();
    }
  });
  it('accepts only the canonical external production origin when configured',()=>{
    expect(leesPortalBrowserConfig({...config,VITE_CONNECT_CANONICAL_ORIGIN:'https://connect.bitovastgoed.nl'})?.canonicalOrigin).toBe('https://connect.bitovastgoed.nl');
    for(const origin of ['https://bitovastgoed.vercel.app','https://connect.bitovastgoed.nl.evil.invalid','https://connect.bitovastgoed.nl/','https://preview.vercel.app'])expect(leesPortalBrowserConfig({...config,VITE_CONNECT_CANONICAL_ORIGIN:origin})).toBeNull();
  });
  it('projects the seller document pause only for an enabled seller workspace',()=>{
    expect(leesPortalBrowserConfig({...config,VITE_CONNECT_SELLER_DOCUMENTS_PAUSED:'true'})?.sellerDocumentsPaused).toBeUndefined();
    expect(leesPortalBrowserConfig({...config,VITE_CONNECT_SELLER_WORKSPACE_ENABLED:'true',VITE_CONNECT_SELLER_DOCUMENTS_PAUSED:'true'})?.sellerDocumentsPaused).toBe(true);
    expect(leesPortalBrowserConfig({...config,VITE_CONNECT_SELLER_WORKSPACE_ENABLED:'true'})?.sellerDocumentsPaused).toBeUndefined();
  });
  it('projects investor email preferences only on explicit opt-in',()=>{
    expect(leesPortalBrowserConfig(config)?.emailPreferences).toBeUndefined();
    expect(leesPortalBrowserConfig({...config,VITE_CONNECT_EMAIL_PREFERENCES_ENABLED:'true'})?.emailPreferences).toBe(true);
    expect(leesPortalBrowserConfig({...config,VITE_PORTAL_ENABLED:'false',VITE_CONNECT_EMAIL_PREFERENCES_ENABLED:'true'})).toBeNull();
  });

});
