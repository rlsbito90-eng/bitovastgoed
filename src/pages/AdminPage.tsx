import { useEffect, useLayoutEffect, useRef, useState, useCallback, lazy, Suspense } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { IS_OFFLINE_PREVIEW } from '@/lib/auth/offlinePreview';
import { useDataStore } from '@/hooks/useDataStore';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NumberField } from '@/components/ui/number-field';
import { Label } from '@/components/ui/label';
import {
  ShieldCheck, User as UserIcon, Loader2, Target, Plus, Trash2, Pencil,
  Radio, MapPin, ShieldQuestion, CalendarClock, Users as UsersIcon, Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { formatCurrency } from '@/data/mock-data';
import type { JaarDoel } from '@/data/mock-data';
import FeedTokensSectie from '@/components/admin/FeedTokensSectie';
import OffMarketBronnenSectie from '@/components/admin/OffMarketBronnenSectie';
import OffMarketGeskiptRecordsSectie from '@/components/admin/OffMarketGeskiptRecordsSectie';
import OffMarketGeoBackfillPanel from '@/components/admin/OffMarketGeoBackfillPanel';
import AiAchterstandPanel from '@/components/admin/AiAchterstandPanel';
import BagAchterstandPanel from '@/components/admin/BagAchterstandPanel';
import KadasterPdfTestPanel from '@/components/admin/KadasterPdfTestPanel';
import AdminSectionCard from '@/components/admin/AdminSectionCard';
import AdminSectionNav from '@/components/admin/AdminSectionNav';
import { mapDbError } from '@/lib/errors';

import {CONNECT_NAVIGATION_V2,connectHref} from '@/lib/portal/connectNavigation';
const ConnectAccountAdmin = lazy(() => import('@/components/portal/ConnectAccountAdmin'));
const ConnectTemplateAdmin = lazy(() => import('@/components/portal/ConnectTemplateAdmin'));

type Rol = 'admin' | 'medewerker';

interface GebruikerRow {
  id: string;
  email: string;
  volledige_naam: string | null;
  created_at: string;
  rollen: Rol[];
}

const VALID_HASHES = new Set([
  'off-market-bronnen',
  'geo-verrijking',
  'ai-achterstand',
  'bag-achterstand',
  'afgekeurde-records',
  'jaardoelen',
  'agenda-feed',
  'gebruikersbeheer',
  'kadaster-pdf-test',
]);

export default function AdminPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const legacyGebruikersLink = location.pathname === '/admin' && location.hash === '#gebruikersbeheer';
  const gebruikersPagina = location.pathname === '/admin/gebruikersbeheer' || legacyGebruikersLink;
  const gebruikersHeading = useRef<HTMLHeadingElement>(null);
  const auth = useAuth();
  const showConnectTemplates = import.meta.env.VITE_CONNECT_TEMPLATES_ENABLED === 'true' && !IS_OFFLINE_PREVIEW && !!auth.user && auth.isAdmin && !auth.loading;
  const showConnectAccounts = import.meta.env.VITE_CONNECT_ACCOUNT_ADMIN_ENABLED === 'true' && !IS_OFFLINE_PREVIEW && !!auth.user && auth.isAdmin && !auth.loading;
  const [openHash, setOpenHash] = useState<string | null>(null);

  const jumpNaar = useCallback((hash: string) => {
    if (!VALID_HASHES.has(hash) && !(showConnectTemplates && hash === 'connect-templates') && !(showConnectAccounts && hash === 'connect-accounts')) return;
    if (hash === 'gebruikersbeheer') {
      navigate({ pathname: '/admin/gebruikersbeheer', search: location.search });
      return;
    }
    setOpenHash(hash);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${hash}`);
      requestAnimationFrame(() => {
        document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }, [showConnectTemplates,showConnectAccounts,navigate,location.search]);

  useEffect(() => {
    if (legacyGebruikersLink) navigate({ pathname: '/admin/gebruikersbeheer', search: location.search }, { replace: true });
  }, [legacyGebruikersLink, location.search, navigate]);

  useLayoutEffect(() => {
    if (!gebruikersPagina) return;
    const reset = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      document.querySelector('main')?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    };
    reset();
    gebruikersHeading.current?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(reset);
    return () => cancelAnimationFrame(frame);
  }, [gebruikersPagina, location.key]);

  useEffect(() => {
    if (gebruikersPagina) {
      setOpenHash(null);
      return;
    }
    const raw = location.hash.replace(/^#/, '');
    if (!raw) {
      setOpenHash(null);
      const frame = requestAnimationFrame(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
        document.querySelector('main')?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      });
      return () => cancelAnimationFrame(frame);
    }
    if (VALID_HASHES.has(raw) || (showConnectTemplates && raw === 'connect-templates') || (showConnectAccounts && raw === 'connect-accounts')) {
      setOpenHash(raw);
      const frame = requestAnimationFrame(() => {
        document.getElementById(raw)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [gebruikersPagina, location.hash, showConnectTemplates,showConnectAccounts]);

  // A direct link to user management is a focused workspace, not a scroll
  // target below unrelated administration modules. Separate keyed roots prevent
  // React from reusing a collapsed AdminSectionCard from the overview.
  if (gebruikersPagina) {
    return (
      <div key="gebruikersbeheer-workspace" className="page-shell-narrow space-y-5" data-testid="admin-gebruikersbeheer-workspace">
        <Button type="button" variant="ghost" size="sm" onClick={() => navigate({ pathname: '/admin', search: location.search, hash: '' })}>
          ← Terug naar beheer
        </Button>
        <div>
          <h1 ref={gebruikersHeading} tabIndex={-1} className="text-2xl font-semibold text-foreground outline-none">Gebruikersbeheer</h1>
          <p className="text-sm text-muted-foreground mt-1">Beheer interne CRM-gebruikers en hun toegangsrechten.</p>
        </div>
        <AdminSectionCard
          id="gebruikersbeheer-paneel"
          title="Gebruikers en rollen"
          subtitle="Ken rollen toe aan medewerkers en beheer toegang tot de werkomgeving."
          icon={<UsersIcon className="h-4 w-4" />}
          defaultOpen
        >
          <GebruikersBeheerSectie />
        </AdminSectionCard>
      </div>
    );
  }

  return (
    <div key="beheer-overzicht" className="page-shell-narrow space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Beheer</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Off-market bronnen, jaardoelen en gebruikerstoegang.
        </p>
      </div>

      <AdminSectionNav onJump={jumpNaar} showConnectTemplates={showConnectTemplates} showConnectAccounts={showConnectAccounts} />

      {showConnectAccounts && <AdminSectionCard id="connect-accounts" title="Bito Connect – investeerdersaccounts" subtitle="Beoordeel externe registraties en beheer toegang tot het besloten aanbod." icon={<UsersIcon className="h-4 w-4" />} defaultOpen={false} forceOpen={openHash === 'connect-accounts'}>
        {CONNECT_NAVIGATION_V2?<Link className="text-primary underline text-sm" to={connectHref('investeerders')}>Open investeerdersbeheer in Bito Connect</Link>:<Suspense fallback={<p className="text-sm text-muted-foreground">Accountbeheer laden…</p>}><ConnectAccountAdmin /></Suspense>}
      </AdminSectionCard>}

      {showConnectTemplates && <AdminSectionCard id="connect-templates" title="Overeenkomsten & voorwaarden" subtitle="Beheer juridische concepten en goedgekeurde snapshots voor Bito Connect." icon={<ShieldCheck className="h-4 w-4" />} defaultOpen={false} forceOpen={openHash === 'connect-templates'}>
        {CONNECT_NAVIGATION_V2?<Link className="text-primary underline text-sm" to={connectHref('documenten')}>Open documenten & voorwaarden in Bito Connect</Link>:<Suspense fallback={<p className="text-sm text-muted-foreground">Templatebeheer laden…</p>}><ConnectTemplateAdmin /></Suspense>}
      </AdminSectionCard>}

      <AdminSectionCard
        id="off-market-bronnen"
        title="Off-market bronnen"
        subtitle="Automatische import van gemeentelijke bekendmakingen. Records gaan eerst naar de ruwe buffer, daarna naar de signalenlijst."
        icon={<Radio className="h-4 w-4" />}
        forceOpen={openHash === 'off-market-bronnen'}
      >
        <OffMarketBronnenSectie />
      </AdminSectionCard>

      <AdminSectionCard
        id="geo-verrijking"
        title="Geo-verrijking"
        subtitle="Backfill van coördinaten en gemeente voor bestaande signalen."
        icon={<MapPin className="h-4 w-4" />}
        forceOpen={openHash === 'geo-verrijking'}
      >
        <OffMarketGeoBackfillPanel />
      </AdminSectionCard>

      <AdminSectionCard
        id="ai-achterstand"
        title="AI-achterstand"
        subtitle="Verwerk in één klik bestaande off-market signalen zonder AI-score. Geen BAG- of Kadaster-aanroep."
        icon={<Sparkles className="h-4 w-4" />}
        forceOpen={openHash === 'ai-achterstand'}
      >
        <AiAchterstandPanel />
      </AdminSectionCard>

      <AdminSectionCard
        id="bag-achterstand"
        title="BAG-achterstand"
        subtitle="Voer een gratis BAG-precheck uit voor bestaande AI-verrijkte signalen. Geen Kadaster-aanvraag."
        icon={<Sparkles className="h-4 w-4" />}
        forceOpen={openHash === 'bag-achterstand'}
      >
        <BagAchterstandPanel />
      </AdminSectionCard>

      <AdminSectionCard
        id="afgekeurde-records"
        title="Afgekeurde records"
        subtitle="Geskipte bekendmakingen — controleer of de radar terecht filtert. Promoveer alsnog of verberg."
        icon={<ShieldQuestion className="h-4 w-4" />}
        forceOpen={openHash === 'afgekeurde-records'}
      >
        <OffMarketGeskiptRecordsSectie />
      </AdminSectionCard>

      <AdminSectionCard
        id="kadaster-pdf-test"
        title="Kadaster PDF adresvoorstel testen"
        subtitle="Tijdelijke interne POC-test. Read-only — toont alleen tellingen en booleans, geen persoonsgegevens."
        icon={<ShieldQuestion className="h-4 w-4" />}
        forceOpen={openHash === 'kadaster-pdf-test'}
      >
        <KadasterPdfTestPanel />
      </AdminSectionCard>


      <AdminSectionCard
        id="jaardoelen"
        title="Jaardoelen"
        subtitle="Commissie- en dealwaarde-doel per jaar. Zichtbaar als voortgangsbalk op het dashboard."
        icon={<Target className="h-4 w-4" />}
        forceOpen={openHash === 'jaardoelen'}
      >
        <JaarDoelenSectie />
      </AdminSectionCard>

      <AdminSectionCard
        id="agenda-feed"
        title="Agenda-feed"
        subtitle="Persoonlijke iCal-feed-tokens voor agenda-koppelingen."
        icon={<CalendarClock className="h-4 w-4" />}
        forceOpen={openHash === 'agenda-feed'}
      >
        <FeedTokensSectie />
      </AdminSectionCard>

      <section className="section-card bg-card border border-border rounded-lg p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3" aria-label="Gebruikersbeheer openen">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">Gebruikersbeheer</h2>
          <p className="text-sm text-muted-foreground">Ken rollen toe aan medewerkers en beheer toegang tot de werkomgeving.</p>
        </div>
        <Button type="button" variant="outline" onClick={() => jumpNaar('gebruikersbeheer')}>Open gebruikersbeheer</Button>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------
// Gebruikersbeheer-sectie
// ---------------------------------------------------------------------

function GebruikersBeheerSectie() {
  const { user: huidigeGebruiker } = useAuth();
  const [gebruikers, setGebruikers] = useState<GebruikerRow[]>([]);
  const [loading, setLoading] = useState(true);

  const laden = useCallback(async () => {
    setLoading(true);
    const [profielenRes, rollenRes] = await Promise.all([
      supabase.from('profiles').select('id, email, volledige_naam, created_at').order('created_at', { ascending: false }),
      supabase.from('user_roles').select('user_id, role'),
    ]);

    if (profielenRes.error) {
      toast.error('Profielen laden mislukt');
      setLoading(false);
      return;
    }

    const rollenPerUser = new Map<string, Rol[]>();
    (rollenRes.data ?? []).forEach((r: any) => {
      const huidig = rollenPerUser.get(r.user_id) ?? [];
      huidig.push(r.role);
      rollenPerUser.set(r.user_id, huidig);
    });

    const rijen: GebruikerRow[] = (profielenRes.data ?? []).map((p: any) => ({
      id: p.id,
      email: p.email,
      volledige_naam: p.volledige_naam,
      created_at: p.created_at,
      rollen: rollenPerUser.get(p.id) ?? [],
    }));
    setGebruikers(rijen);
    setLoading(false);
  }, []);

  useEffect(() => { laden(); }, [laden]);

  const rolToekennen = async (userId: string, rol: Rol) => {
    const { error } = await supabase.from('user_roles').insert({ user_id: userId, role: rol });
    if (error) {
      toast.error(error.message?.includes('duplicate') ? 'Rol is al toegekend' : mapDbError(error, 'Rol toekennen mislukt'));
      return;
    }
    toast.success(`Rol '${rol}' toegekend`);
    laden();
  };

  const rolIntrekken = async (userId: string, rol: Rol) => {
    if (userId === huidigeGebruiker?.id && rol === 'admin') {
      toast.error('Je kunt jezelf niet de adminrol ontnemen');
      return;
    }
    const { error } = await supabase.from('user_roles').delete().eq('user_id', userId).eq('role', rol);
    if (error) {
      toast.error(mapDbError(error, 'Rol intrekken mislukt'));
      return;
    }
    toast.success(`Rol '${rol}' ingetrokken`);
    laden();
  };

  return (
    <div className="space-y-4">
      <div className="bg-warning/5 border border-warning/20 rounded-md p-4 text-sm">
        <p className="text-foreground font-medium mb-1">Hoe werkt toegang?</p>
        <p className="text-muted-foreground">
          Nieuwe gebruikers kunnen zich registreren via de loginpagina, maar krijgen pas toegang als
          jij ze de rol <strong>medewerker</strong> of <strong>admin</strong> toekent. Zonder rol zien
          zij alleen een wachtscherm.
        </p>
      </div>

      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-muted-foreground" />
            Alle gebruikers ({gebruikers.length})
          </h3>
        </div>

        {loading ? (
          <div className="px-5 py-12 flex items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="divide-y divide-border">
            {gebruikers.map(g => (
              <div key={g.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0 flex items-start gap-3">
                  <div className="h-9 w-9 rounded-full bg-muted flex items-center justify-center shrink-0">
                    <UserIcon className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">
                      {g.volledige_naam || '—'}
                      {g.id === huidigeGebruiker?.id && (
                        <span className="ml-2 text-xs text-muted-foreground">(jij)</span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">{g.email}</p>
                    <div className="flex gap-1.5 mt-1.5 flex-wrap">
                      {g.rollen.length === 0 && (
                        <Badge variant="outline" className="text-xs bg-muted text-muted-foreground">geen toegang</Badge>
                      )}
                      {g.rollen.map(r => (
                        <Badge key={r} variant="outline" className={r === 'admin' ? 'text-xs bg-accent/10 text-accent border-accent/20' : 'text-xs bg-success/10 text-success border-success/20'}>
                          {r === 'admin' && <ShieldCheck className="h-3 w-3 mr-1" />}
                          {r}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {!g.rollen.includes('medewerker') && (
                    <Button size="sm" variant="outline" onClick={() => rolToekennen(g.id, 'medewerker')}>
                      + Medewerker
                    </Button>
                  )}
                  {!g.rollen.includes('admin') && (
                    <Button size="sm" variant="outline" onClick={() => rolToekennen(g.id, 'admin')}>
                      + Admin
                    </Button>
                  )}
                  {g.rollen.map(r => (
                    <AlertDialog key={`del-${r}`}>
                      <AlertDialogTrigger asChild>
                        <Button size="sm" variant="outline" className="text-destructive border-destructive/30 hover:bg-destructive/10">
                          − {r}
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Rol intrekken?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Weet je zeker dat je de rol '{r}' wilt intrekken voor {g.email}?
                            {g.rollen.length === 1 && ' Deze gebruiker verliest dan alle toegang tot de app.'}
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Annuleren</AlertDialogCancel>
                          <AlertDialogAction onClick={() => rolIntrekken(g.id, r)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                            Intrekken
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}


// ---------------------------------------------------------------------
// JAAR-DOELEN sectie
// ---------------------------------------------------------------------

function JaarDoelenSectie() {
  const store = useDataStore();
  const [editOpen, setEditOpen] = useState(false);
  const [editing, setEditing] = useState<JaarDoel | null>(null);

  const openNieuw = () => {
    const huidigJaar = new Date().getFullYear();
    const eerstVrije = [huidigJaar, huidigJaar + 1, huidigJaar + 2]
      .find(j => !store.jaarDoelen.some(d => d.jaar === j)) ?? huidigJaar;
    setEditing({
      id: '',
      jaar: eerstVrije,
      commissieDoelBedrag: undefined,
      dealwaardeDoelBedrag: undefined,
      notities: undefined,
    });
    setEditOpen(true);
  };

  const openEdit = (doel: JaarDoel) => {
    setEditing(doel);
    setEditOpen(true);
  };

  const handleDelete = async (id: string, jaar: number) => {
    if (!confirm(`Doel voor ${jaar} verwijderen?`)) return;
    try {
      await store.deleteJaarDoel(id);
      toast.success('Doel verwijderd');
    } catch (err: any) {
      toast.error(mapDbError(err, 'Verwijderen mislukt'));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end">
        <Button variant="outline" onClick={openNieuw}>
          <Plus className="h-4 w-4 mr-1" /> Doel toevoegen
        </Button>
      </div>

      <div className="bg-card border border-border rounded-lg overflow-hidden">
        {store.jaarDoelen.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-sm text-muted-foreground">Nog geen jaardoelen ingesteld.</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {store.jaarDoelen.map(doel => (
              <div key={doel.id} className="px-5 py-4 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">{doel.jaar}</p>
                  <div className="flex flex-wrap gap-x-5 gap-y-0.5 text-xs text-muted-foreground mt-1">
                    <span>Commissie: <span className="font-mono-data text-foreground">{formatCurrency(doel.commissieDoelBedrag ?? 0)}</span></span>
                    <span>Dealwaarde: <span className="font-mono-data text-foreground">{formatCurrency(doel.dealwaardeDoelBedrag ?? 0)}</span></span>
                  </div>
                  {doel.notities && <p className="text-xs text-muted-foreground mt-1">{doel.notities}</p>}
                </div>
                <div className="flex gap-1 shrink-0">
                  <button onClick={() => openEdit(doel)} className="p-1.5 hover:bg-muted rounded transition-colors" aria-label="Bewerken">
                    <Pencil className="h-4 w-4 text-muted-foreground" />
                  </button>
                  <button onClick={() => handleDelete(doel.id, doel.jaar)} className="p-1.5 hover:bg-destructive/10 rounded transition-colors" aria-label="Verwijderen">
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {editOpen && editing && (
        <JaarDoelDialog
          doel={editing}
          onClose={() => setEditOpen(false)}
        />
      )}
    </div>
  );
}


function JaarDoelDialog({ doel, onClose }: { doel: JaarDoel; onClose: () => void }) {
  const store = useDataStore();
  const [form, setForm] = useState(doel);
  const [bezig, setBezig] = useState(false);
  const isNieuw = !doel.id;

  const handleSave = async () => {
    if (bezig) return;
    if (!form.jaar || form.jaar < 2020 || form.jaar > 2100) {
      toast.error('Geldig jaar tussen 2020 en 2100');
      return;
    }
    setBezig(true);
    try {
      await store.upsertJaarDoel({
        jaar: form.jaar,
        commissieDoelBedrag: form.commissieDoelBedrag,
        dealwaardeDoelBedrag: form.dealwaardeDoelBedrag,
        notities: form.notities,
      });
      toast.success(isNieuw ? 'Jaardoel aangemaakt' : 'Jaardoel bijgewerkt');
      onClose();
    } catch (err: any) {
      toast.error(mapDbError(err, 'Opslaan mislukt'));
    } finally {
      setBezig(false);
    }
  };

  return (
    <AlertDialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{isNieuw ? 'Nieuw jaardoel' : `Jaardoel ${doel.jaar} bewerken`}</AlertDialogTitle>
          <AlertDialogDescription>
            Stel je commissie- en dealwaarde-doel in. Voortgang verschijnt als balk op het dashboard.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>Jaar</Label>
            <NumberField integer value={form.jaar}
              onChange={v => setForm(p => ({ ...p, jaar: v ?? new Date().getFullYear() }))}
              disabled={!isNieuw} />
          </div>
          <div className="space-y-1.5">
            <Label>Commissie-doel (€)</Label>
            <NumberField value={form.commissieDoelBedrag}
              onChange={v => setForm(p => ({ ...p, commissieDoelBedrag: v }))}
              placeholder="bv. 300.000" />
          </div>
          <div className="space-y-1.5">
            <Label>Dealwaarde-doel (€)</Label>
            <NumberField value={form.dealwaardeDoelBedrag}
              onChange={v => setForm(p => ({ ...p, dealwaardeDoelBedrag: v }))}
              placeholder="bv. 25.000.000" />
          </div>
          <div className="space-y-1.5">
            <Label>Notities (optioneel)</Label>
            <Input value={form.notities ?? ''}
              onChange={e => setForm(p => ({ ...p, notities: e.target.value || undefined }))} />
          </div>
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={bezig}>Annuleren</AlertDialogCancel>
          <AlertDialogAction onClick={handleSave} disabled={bezig}>
            {bezig ? 'Bezig…' : 'Opslaan'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
