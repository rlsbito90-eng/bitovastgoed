// Opt-in for primary CRM workspace navigation. Never use scrollIntoView here:
// it can scroll horizontal ancestors and the document as well as the CRM main.
const TAB_NAV_SELECTOR = '[data-crm-tab-scroll]';

function scrollContainer(target: HTMLElement): HTMLElement | null {
  for (let node = target.parentElement; node && node !== document.body; node = node.parentElement) {
    if (/(auto|scroll|overlay)/.test(getComputedStyle(node).overflowY)
        && node.scrollHeight > node.clientHeight + 1) return node;
  }
  return null;
}

export function scrollWorkspaceTab(nav: HTMLElement, trigger: HTMLElement): boolean {
  if (!nav.isConnected || !trigger.isConnected || !nav.getClientRects().length) return false;
  const targetId = nav.dataset.crmTabScrollTarget || trigger.getAttribute('aria-controls');
  const target = targetId ? document.getElementById(targetId) : null;
  if (!target || !target.getClientRects().length) return false;
  const container = scrollContainer(target);
  const navStyle = getComputedStyle(nav);
  const stickyTop = navStyle.position === 'sticky' ? Math.max(0, parseFloat(navStyle.top) || 0) : 0;
  const offset = nav.getBoundingClientRect().height + stickyTop + 12;
  const rootStyle = getComputedStyle(document.documentElement);
  const headerVar = window.matchMedia('(min-width: 1024px)').matches
    ? '--desktop-header-height' : '--mobile-header-height';
  const rawHeader = rootStyle.getPropertyValue(headerVar).trim();
  const fallbackHeader = headerVar === '--desktop-header-height' ? 64 : 56;
  const header = rawHeader ? (parseFloat(rawHeader) || fallbackHeader) * (rawHeader.endsWith('rem') ? parseFloat(rootStyle.fontSize) || 16 : 1) : fallbackHeader;
  const viewportTop = container ? container.getBoundingClientRect().top + container.clientTop : header;
  const delta = target.getBoundingClientRect().top - viewportTop - offset;
  const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  if (container) {
    container.scrollTo({ top: Math.max(0, container.scrollTop + delta), behavior });
  } else {
    window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior });
  }
  return true;
}

// A real click is intentional navigation. Initial rendering, programmatic
// Kadaster restoration and browser back/forward must not initiate a tab jump.
export function installWorkspaceTabScroll(): () => void {
  let frame = 0;
  const cancel = () => { if (frame) cancelAnimationFrame(frame); frame = 0; };
  const onClick = (event: MouseEvent) => {
    if (!event.isTrusted || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const trigger = event.target instanceof Element ? event.target.closest<HTMLElement>('button, [role="tab"]') : null;
    const nav = trigger?.closest<HTMLElement>(TAB_NAV_SELECTOR);
    if (!trigger || !nav || trigger.matches(':disabled, [aria-disabled="true"]')) return;
    if (!nav.dataset.crmTabScrollTarget && !trigger.hasAttribute('aria-controls')) return;
    cancel();
    // Wait for the selected panel and any URL updates to commit.
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!event.defaultPrevented) scrollWorkspaceTab(nav, trigger);
      });
    });
  };
  document.addEventListener('click', onClick, true);
  window.addEventListener('wheel', cancel, { passive: true });
  window.addEventListener('touchstart', cancel, { passive: true });
  return () => {
    cancel();
    document.removeEventListener('click', onClick, true);
    window.removeEventListener('wheel', cancel);
    window.removeEventListener('touchstart', cancel);
  };
}
