import bitoMark from '@/assets/bito-icon.png';
import { BEZICHTIGINGEN_V1_ENABLED } from '@/lib/bezichtigingen/feature';
import { BITO_AI_PATH, BITO_AI_V1_ENABLED } from '@/lib/bitoAi/feature';
import { ReactNode, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  Search,
  Building2,
  Handshake,
  CheckSquare,
  CalendarDays,
  BarChart3,
  Menu,
  X,
  LogOut,
  Shield,
  Library,
  GitBranch,
  Target,
  PanelLeftClose,
  PanelLeftOpen,
  Calculator,
  Radar,
  Plus,
  Lightbulb,
  Network,
  Sparkles,
} from "lucide-react";
import ScrollToTopButton from "@/components/ScrollToTopButton";
import { useSwipeMenu } from "@/hooks/useSwipeMenu";
import { useAuth } from "@/hooks/useAuth";
import PasskeySetupMenuItem from "@/components/auth/PasskeySetupMenuItem";
import { IS_OFFLINE_PREVIEW } from "@/lib/auth/offlinePreview";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import MatchAlertBadge from "@/components/MatchAlertBadge";
import NotificationsBell from "@/components/NotificationsBell";
import NotificationsBellV2 from "@/components/NotificationsBellV2";
import PullToRefresh from "@/components/PullToRefresh";
import { isTaskPageScrollRoute, isRelatiePageScrollRoute, isObjectPageScrollRoute, useTaskPageScrollBoundary } from "@/hooks/useTaskPageScrollBoundary";
import { hasGlobalQuickTaskDock, hasInlineQuickTaskBar } from "@/lib/ui/floatingControls";
import RefreshButton from "@/components/RefreshButton";
import TaakFormDialog from "@/components/forms/TaakFormDialog";
import { QuickCreateRelationDialog } from "@/components/forms/QuickCreateRelationDialog";
import ObjectQuickCreateDialog from "@/components/forms/ObjectQuickCreateDialog";
import { useAutoRefreshOnFocus } from "@/hooks/useAppRefresh";
import {
  VR_WORKSPACE_NAV_ITEMS,
  resolveVrWorkspaceSection,
} from "@/lib/vastgoedrekenen/workspaceNavigation";

import {connectAccess,connectSections,isConnectPath} from '@/lib/portal/connectNavigation';
import {ConnectSubmenu} from '@/components/portal/ConnectNavigationLinks';

const NOTIFICATION_ENGINE_V2_ENABLED = import.meta.env.VITE_NOTIFICATION_ENGINE_V2 === "true";
const ActiveNotificationsBell = NOTIFICATION_ENGINE_V2_ENABLED ? NotificationsBellV2 : NotificationsBell;

type NavGroup = "Werk" | "Vastgoed" | "Transacties" | "Acquisitie" | "Inzicht" | "Bito Connect";

type NavItem = {
  path: string;
  label: string;
  icon: any;
  group: NavGroup;
  groupEnd?: boolean;
  adminOnly?: boolean;
};

const navItems: NavItem[] = [
  { path: "/", label: "Dashboard", icon: LayoutDashboard, group: "Werk" },
  { path: "/taken", label: "Taken", icon: CheckSquare, group: "Werk" },
  ...(BITO_AI_V1_ENABLED ? [{ path: BITO_AI_PATH, label: "Bito AI", icon: Sparkles, group: "Werk" as const, adminOnly: true }] : []),
  ...(BEZICHTIGINGEN_V1_ENABLED ? [{path:"/bezichtigingen",label:"Bezichtigingen",icon:CalendarDays,group:"Werk" as const}] : []),
  { path: "/relaties", label: "Relaties", icon: Users, group: "Werk", groupEnd: true },
  { path: "/objecten", label: "Aanbod", icon: Building2, group: "Vastgoed" },
  { path: "/zoekprofielen", label: "Matching", icon: Search, group: "Vastgoed" },
  { path: "/referentieobjecten", label: "Referenties", icon: Library, group: "Vastgoed" },
  { path: "/vastgoedrekenen", label: "Vastgoedrekenen", icon: Calculator, group: "Vastgoed", groupEnd: true },
  { path: "/deals", label: "Deals", icon: Handshake, group: "Transacties" },
  { path: "/pipeline", label: "Pipeline", icon: GitBranch, group: "Transacties", groupEnd: true },
  { path: "/vastgoedkansen", label: "Vastgoedkansen", icon: Lightbulb, group: "Acquisitie" },
  { path: "/acquisitie", label: "Acquisitie", icon: Target, group: "Acquisitie" },
  { path: "/acquisitie/funnel", label: "Acquisitie-funnel", icon: BarChart3, group: "Acquisitie" },
  { path: "/off-market", label: "Off-Market Radar", icon: Radar, group: "Acquisitie", groupEnd: true },
  { path: "/rapportage", label: "Rapportage", icon: BarChart3, group: "Inzicht" },
];

export function isNavItemActive(itemPath: string, pathname: string): boolean {
  if (itemPath === "/") return pathname === "/";
  if (itemPath === "/connect") return isConnectPath(pathname);
  if (itemPath === "/acquisitie") {
    return pathname === "/acquisitie"
      || pathname.startsWith("/acquisitie/targets/")
      || pathname.startsWith("/acquisitie/campagnes/");
  }
  return pathname.startsWith(itemPath);
}

function VastgoedrekenenSubmenu({
  pathname,
  search,
  onNavigate,
}: {
  pathname: string;
  search: string;
  onNavigate?: () => void;
}) {
  if (!pathname.startsWith("/vastgoedrekenen")) return null;
  const actief = resolveVrWorkspaceSection(search);
  return (
    <ul className="mt-1 ml-5 space-y-0.5 border-l border-sidebar-border/60 pl-2" data-testid="vr-submenu">
      {VR_WORKSPACE_NAV_ITEMS.map((item) => (
        <li key={item.section}>
          <Link
            to={item.href}
            onClick={() => onNavigate?.()}
            data-testid={`vr-submenu-${item.section}`}
            aria-current={item.section === actief ? "page" : undefined}
            className={`block rounded-md px-2 py-2 text-xs transition-colors ${
              item.section === actief
                ? "bg-sidebar-accent text-sidebar-foreground font-medium"
                : "text-sidebar-foreground/65 hover:text-sidebar-foreground hover:bg-sidebar-accent/40"
            }`}
          >
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function GebruikerMenu({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const { user, isAdmin, signOut } = useAuth();
  const navigatingToUsers = useRef(false);
  if (IS_OFFLINE_PREVIEW) {
    return <div className="px-2 py-2 text-xs text-sidebar-foreground/65">Demo · geen login</div>;
  }
  if (!user) {
    return (
      <div className={`px-2 py-1.5 text-xs text-sidebar-foreground/60 ${collapsed ? "text-center" : ""}`}>
        {collapsed ? "—" : "Login tijdelijk uitgeschakeld"}
      </div>
    );
  }

  const initialen = (user.email || "?").slice(0, 2).toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={`flex min-h-11 w-full items-center gap-2 rounded-md px-2 py-2 text-left transition-colors hover:bg-sidebar-accent ${collapsed ? "justify-center" : ""}`}
          title={collapsed ? (user.email ?? "") : undefined}
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sidebar-primary/20 text-xs font-medium text-sidebar-primary">
            {initialen}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-sidebar-foreground">{user.email}</p>
              <p className="text-xs text-sidebar-foreground/60">{isAdmin ? "Admin" : "Medewerker"}</p>
            </div>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56" onCloseAutoFocus={event => {
        if (navigatingToUsers.current) {
          navigatingToUsers.current = false;
          event.preventDefault();
          requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="admin-gebruikersbeheer-workspace"] h1')?.focus({ preventScroll: true }));
        }
      }}>
        <DropdownMenuLabel className="font-normal">
          <p className="text-xs text-muted-foreground">Ingelogd als</p>
          <p className="truncate text-sm">{user.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {isAdmin && (
          <DropdownMenuItem asChild>
            <Link to="/admin/gebruikersbeheer" onClick={() => { navigatingToUsers.current = true; onNavigate?.(); }} data-testid="menu-gebruikersbeheer">
              <Shield className="mr-2 h-4 w-4" /> Gebruikersbeheer
            </Link>
          </DropdownMenuItem>
        )}
        {isAdmin && <PasskeySetupMenuItem />}
        <DropdownMenuItem onClick={() => { onNavigate?.(); signOut(); }}>
          <LogOut className="mr-2 h-4 w-4" /> Uitloggen
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function GlobalSearch() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const term = q.trim();
    if (!term) return;
    navigate(`/relaties?q=${encodeURIComponent(term)}`);
  }

  return (
    <form onSubmit={submit} className="hidden w-full max-w-md items-center gap-2 md:flex">
      <div className="relative w-full">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Zoek relaties, objecten, deals…"
          className="h-9 w-full rounded-lg border border-transparent bg-muted/60 pl-9 pr-16 text-sm text-foreground outline-none transition-all placeholder:text-muted-foreground focus:border-border focus:bg-card focus:ring-2 focus:ring-ring/30"
        />
        <kbd className="absolute right-2 top-1/2 hidden -translate-y-1/2 items-center gap-0.5 rounded border border-border/70 bg-card px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground lg:inline-flex">
          ⌘K
        </kbd>
      </div>
    </form>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth();
  const visibleNavItems = navItems.filter(item => !item.adminOnly || isAdmin);
  const location = useLocation();
  const navigate = useNavigate();
  const connectPermissions=connectAccess(useAuth(),IS_OFFLINE_PREVIEW);
  const connectIndex=visibleNavItems.findIndex(i=>i.path==='/vastgoedkansen');
  const menuItems=connectSections(connectPermissions).length?[...visibleNavItems.slice(0,connectIndex),{path:'/connect',label:'Bito Connect',icon:Network,group:'Bito Connect' as const,groupEnd:true},...visibleNavItems.slice(connectIndex)]:visibleNavItems;
  const mainScrollRef = useRef<HTMLElement>(null);
  const isPipelinePage = /^\/pipeline\/?$/.test(location.pathname);
  const isTaskPage = isTaskPageScrollRoute(location.pathname);
  const isRelatiePage = isRelatiePageScrollRoute(location.pathname);
  const isObjectPage = isObjectPageScrollRoute(location.pathname);
  const boundedPage = isTaskPage || isRelatiePage || isObjectPage;
  const hasFloatingDock = hasGlobalQuickTaskDock(location.pathname);
  useTaskPageScrollBoundary(mainScrollRef, boundedPage);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [nieuweTaakOpen,setNieuweTaakOpen] = useState(false);
  const [nieuweRelatieOpen,setNieuweRelatieOpen] = useState(false);
  const [nieuwObjectOpen,setNieuwObjectOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem("bito.sidebar.collapsed") === "1";
  });

  useEffect(() => {
    try {
      window.localStorage.setItem("bito.sidebar.collapsed", desktopCollapsed ? "1" : "0");
    } catch {
      // ignore
    }
  }, [desktopCollapsed]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  useSwipeMenu({
    isOpen: mobileOpen,
    onOpen: () => setMobileOpen(true),
    onClose: () => setMobileOpen(false),
  });

  useAutoRefreshOnFocus();

  return (
    <div
      className="flex h-screen min-h-0 overflow-x-hidden bg-background"
      style={{ '--app-sidebar-width': desktopCollapsed ? '5rem' : '16rem' } as React.CSSProperties}
    >
      <aside
        className={`hidden shrink-0 flex-col border-r border-sidebar-border/60 glass-dark text-sidebar-foreground transition-[width] duration-200 ease-out lg:flex ${
          desktopCollapsed ? "lg:w-20" : "lg:w-64"
        }`}
      >
        <Link
          to="/"
          className={`flex h-24 items-center border-b border-sidebar-border transition-colors hover:bg-sidebar-accent/40 ${
            desktopCollapsed ? "justify-center px-0" : "px-3"
          }`}
          title={desktopCollapsed ? "Bito Vastgoed" : undefined}
        >
          {desktopCollapsed ? (
            <img src={bitoMark} alt="Bito Vastgoed" className="h-8 w-8 object-contain" />
          ) : (
            <img src="/logo-bito-vastgoed.png" alt="Bito Vastgoed" className="h-24 w-auto max-w-full object-contain" />
          )}
        </Link>
        <nav className={`flex-1 space-y-0.5 overflow-y-auto py-4 ${desktopCollapsed ? "px-2" : "px-3"}`}>
          {menuItems.map((item) => {
            const isActive = isNavItemActive(item.path, location.pathname);
            return (
              <div key={item.path}>
                <Link
                  to={item.path}
                  data-active={isActive ? "true" : "false"}
                  title={desktopCollapsed ? item.label : undefined}
                  className={`relative flex items-center rounded-lg text-sm transition-all duration-200 ${
                    desktopCollapsed ? "justify-center px-0 py-2.5" : "gap-3 px-3 py-2.5"
                  } ${
                    isActive
                      ? "bg-sidebar-accent text-sidebar-foreground font-medium shadow-[0_0_0_1px_hsl(var(--accent)/0.25),0_8px_22px_-12px_hsl(var(--accent)/0.55)] ring-1 ring-accent/30"
                      : "text-sidebar-foreground/65 hover:bg-sidebar-accent/40 hover:text-sidebar-foreground"
                  }`}
                >
                  {isActive && <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r bg-accent" aria-hidden />}
                  <item.icon className={`h-[18px] w-[18px] ${isActive ? "text-accent" : ""}`} />
                  {!desktopCollapsed && <span className="tracking-tight">{item.label}</span>}
                </Link>
                {item.path === "/vastgoedrekenen" && !desktopCollapsed && (
                  <VastgoedrekenenSubmenu pathname={location.pathname} search={location.search} />
                )}
                {item.path === "/connect" && !desktopCollapsed && <ConnectSubmenu access={connectPermissions}/>}
                {item.groupEnd && <div className={`my-2 border-t border-sidebar-border/40 ${desktopCollapsed ? "mx-2" : "mx-1"}`} aria-hidden />}
              </div>
            );
          })}
        </nav>
        <div className="border-t border-sidebar-border/60 p-3">
          <GebruikerMenu collapsed={desktopCollapsed} />
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden">
        <header
          className="sticky top-0 z-40 flex shrink-0 items-center justify-between border-b border-border/60 px-3 glass-topbar lg:hidden"
          style={{
            height: "calc(var(--mobile-header-height, 3.5rem) + env(safe-area-inset-top))",
            paddingTop: "env(safe-area-inset-top)",
          }}
        >
          <div className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setMobileOpen(!mobileOpen)}
              className="-ml-1 flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={mobileOpen ? "Navigatie sluiten" : "Menu openen"}
              aria-expanded={mobileOpen}
              aria-controls="crm-mobile-navigation"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <Link to="/" aria-label="Naar dashboard" className="flex min-h-11 min-w-10 items-center justify-center rounded-md hover:bg-muted/60">
              <img src={bitoMark} alt="Bito Vastgoed" className="h-7 w-7 object-contain" />
            </Link>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            <RefreshButton />
            <MatchAlertBadge />
            <ActiveNotificationsBell />
          </div>
        </header>

        <header className="sticky top-0 z-40 hidden h-16 shrink-0 items-center gap-4 border-b border-border/60 px-6 glass-topbar lg:flex">
          <button
            onClick={() => setDesktopCollapsed((v) => !v)}
            className="-ml-1 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label={desktopCollapsed ? "Menu uitklappen" : "Menu inklappen"}
            title={desktopCollapsed ? "Menu uitklappen" : "Menu inklappen"}
          >
            {desktopCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-1.5">
            <RefreshButton />
            <MatchAlertBadge />
            <ActiveNotificationsBell />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="btn-premium ml-2"
                  aria-label="Nieuw item aanmaken">
                  <Plus className="h-4 w-4"/>
                  <span>Nieuw</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel>Toevoegen</DropdownMenuLabel>
                <DropdownMenuItem onSelect={()=>setNieuweTaakOpen(true)}>
                  <CheckSquare className="mr-2 h-4 w-4"/> Nieuwe taak
                </DropdownMenuItem>
                <DropdownMenuSeparator/>
                <DropdownMenuItem onSelect={()=>setNieuweRelatieOpen(true)}>
                  <Users className="mr-2 h-4 w-4"/> Nieuwe relatie
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={()=>setNieuwObjectOpen(true)}>
                  <Building2 className="mr-2 h-4 w-4"/> Nieuw object
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {nieuweTaakOpen&&<TaakFormDialog open={nieuweTaakOpen} onOpenChange={setNieuweTaakOpen}/>}
        {nieuweRelatieOpen&&<QuickCreateRelationDialog open={nieuweRelatieOpen} onOpenChange={setNieuweRelatieOpen}
          onCreated={relatie=>{setNieuweRelatieOpen(false);navigate(`/relaties/${relatie.id}`);}}/>}
        {nieuwObjectOpen&&<ObjectQuickCreateDialog open={nieuwObjectOpen} onOpenChange={setNieuwObjectOpen}/>}
        {IS_OFFLINE_PREVIEW && (
          <div role="status" className="sticky top-0 z-40 shrink-0 border-b border-amber-500/30 bg-amber-50 px-3 py-2 text-center text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-100">
            TESTOMGEVING · fictieve gegevens · uitsluitend lokaal in deze browser · geen verbinding met het echte CRM
          </div>
        )}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 glass-overlay lg:hidden" onClick={() => setMobileOpen(false)}>
            <aside
              className="fixed bottom-0 left-0 top-0 flex w-[min(86vw,20rem)] flex-col border-r border-sidebar-border/50 p-4 glass-dark text-sidebar-foreground"
              onClick={(e) => e.stopPropagation()}
              aria-label="Mobiele navigatie"
              id="crm-mobile-navigation"
            >
              <div className="mb-3 flex shrink-0 items-center justify-between">
                <Link to="/" onClick={() => setMobileOpen(false)} className="rounded-md px-1 py-1 hover:bg-sidebar-accent">
                  <img src="/logo-bito-vastgoed.png" alt="Bito Vastgoed" className="h-10 w-auto max-w-[130px] object-contain" />
                </Link>
                <button
                  onClick={() => setMobileOpen(false)}
                  className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-sidebar-accent"
                  aria-label="Menu sluiten"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <nav className="min-h-0 flex-1 overflow-y-auto pr-1" aria-label="Hoofdnavigatie">
                {menuItems.map((item, index) => {
                  const isActive = isNavItemActive(item.path, location.pathname);
                  const showGroup = index === 0 || menuItems[index - 1].group !== item.group;
                  return (
                    <div key={item.path}>
                      {showGroup && (
                        <p className="mb-1 mt-4 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-sidebar-foreground/45 first:mt-0">
                          {item.group}
                        </p>
                      )}
                      <Link
                        to={item.path}
                        onClick={() => setMobileOpen(false)}
                        className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                          isActive
                            ? "bg-sidebar-accent font-medium text-sidebar-foreground ring-1 ring-accent/20"
                            : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
                        }`}
                      >
                        <item.icon className={`h-[18px] w-[18px] shrink-0 ${isActive ? "text-accent" : ""}`} />
                        <span>{item.label}</span>
                      </Link>
                      {item.path === "/connect" && <ConnectSubmenu access={connectPermissions} onNavigate={()=>setMobileOpen(false)}/>}
                      {item.path === "/vastgoedrekenen" && (
                        <VastgoedrekenenSubmenu pathname={location.pathname} search={location.search} onNavigate={() => setMobileOpen(false)} />
                      )}
                    </div>
                  );
                })}
              </nav>

              <div className="shrink-0 border-t border-sidebar-border pt-3">
                <GebruikerMenu onNavigate={() => setMobileOpen(false)} />
              </div>
            </aside>
          </div>
        )}

        <main ref={mainScrollRef} data-task-scroll-boundary={isTaskPage ? "true" : undefined}
          data-relatie-scroll-boundary={isRelatiePage ? "true" : undefined}
          data-object-scroll-boundary={isObjectPage ? "true" : undefined}
          data-floating-task-dock={hasFloatingDock ? "true" : undefined}
          className={`min-h-0 flex-1 overflow-y-auto overflow-x-hidden max-sm:scroll-pb-28 ${isPipelinePage ? "flex flex-col" : ""} ${boundedPage ? "overscroll-y-none" : "overscroll-y-contain"}`}>
          <PullToRefresh>{children}</PullToRefresh>
          {/* Mobiele zwevende acties mogen nooit de laatste paginering, knoppen
              of invoervelden onbereikbaar maken. Dit is scrollbare eindruimte,
              geen transparante laag boven de pagina. Taken heeft al eigen ruimte. */}
          {!isPipelinePage && !hasInlineQuickTaskBar(location.pathname) && (
            <div data-testid="crm-floating-controls-clearance" aria-hidden="true"
              className={`pointer-events-none shrink-0 sm:hidden ${hasFloatingDock
                ? "h-[calc(7.5rem+env(safe-area-inset-bottom))]"
                : "h-[calc(4.5rem+env(safe-area-inset-bottom))]"}`} />
          )}
        </main>
      </div>
      <ScrollToTopButton />
    </div>
  );
}
