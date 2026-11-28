// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { scrollWorkspaceTab, installWorkspaceTabScroll } from '@/lib/workspaceTabScroll';

function geometry(element: HTMLElement, top: number, height: number) {
  const rect = { x: 0, y: top, top, bottom: top + height, left: 0, right: 400, width: 400, height, toJSON: () => ({}) } as DOMRect;
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(rect);
  vi.spyOn(element, 'getClientRects').mockReturnValue([rect] as unknown as DOMRectList);
}

function fixture(reduced = false) {
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: reduced && query.includes('prefers-reduced-motion') })));
  document.body.innerHTML = '<main style="overflow-y:auto"><nav style="position:sticky;top:0px" data-crm-tab-scroll><button aria-controls="panel">Tab</button></nav><section id="panel"></section></main>';
  const main = document.querySelector('main')!;
  const nav = document.querySelector('nav')!;
  const trigger = document.querySelector('button')!;
  const target = document.getElementById('panel')!;
  Object.defineProperties(main, { scrollHeight: { value: 2000 }, clientHeight: { value: 600 } });
  main.scrollTop = 100;
  main.scrollLeft = 9;
  main.scrollTo = vi.fn();
  geometry(main, 64, 600);
  geometry(nav, 64, 48);
  geometry(target, 420, 100);
  return { main, nav, trigger, target };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('CRM workspace tab navigation', () => {
  it('scrolls only the actual vertical container below its sticky navigation', () => {
    const { main, nav, trigger } = fixture();
    expect(scrollWorkspaceTab(nav, trigger)).toBe(true);
    expect(main.scrollTo).toHaveBeenCalledWith({ top: 396, behavior: 'smooth' });
    expect(main.scrollLeft).toBe(9);
  });

  it('supports object workspace anchors, reduced motion and an extra sticky toolbar', () => {
    const { main, nav, trigger } = fixture(true);
    nav.dataset.crmTabScrollTarget = 'panel';
    nav.style.top = '49px';
    trigger.removeAttribute('aria-controls');
    expect(scrollWorkspaceTab(nav, trigger)).toBe(true);
    expect(main.scrollTo).toHaveBeenCalledWith({ top: 347, behavior: 'auto' });
  });

  it('does not scroll on a missing or hidden target', () => {
    const { main, nav, trigger, target } = fixture();
    target.remove();
    expect(scrollWorkspaceTab(nav, trigger)).toBe(false);
    expect(main.scrollTo).not.toHaveBeenCalled();
  });

  it('ignores programmatic clicks used for restoring previous positions', () => {
    const { main, trigger } = fixture();
    const stop = installWorkspaceTabScroll();
    try {
      trigger.click();
      expect(main.scrollTo).not.toHaveBeenCalled();
    } finally { stop(); }
  });
});
