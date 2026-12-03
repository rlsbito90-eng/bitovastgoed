# Bito Connect — hosted Auth-acceptatie (V1)
**NO-GO productie; uitsluitend de twee bestaande geïsoleerde Supabase-omgevingen.**
Doel: werkelijke Supabase Auth-sessies, interne autorisatie, conceptpublicatie en toegangsweigering bewijzen. De eerdere 17/17 PostgreSQL TLS-loginproef is geen bewijs van browser- of HTTP-autorisatie.

## Voorbereiding door eigenaar
1. Open het externe Connect Auth-project qjidjzhqftohhfuqlsbj > Settings > API Keys. Maak een afzonderlijke moderne secret key met label connect-crm-preview-server. Zet deze rechtstreeks in het Vercel-project bito-connect-crm-preview als BITO_CONNECT_EXTERNAL_SECRET, uitsluitend Preview, Sensitive. Geen bestaande sleutel intrekken of naar chat/Git kopiëren.
2. In Authentication > Users > Add user (Create new user, niet Invite) van het CRM-rehearsalproject omdxaxicsolspjzbsjfb: create connect-crm-test@example.invalid met een uniek sterk wachtwoord en Auto Confirm User. Geen echt e-mailadres, geen uitnodiging. In extern Connect Auth-project qjidjzhqftohhfuqlsbj op dezelfde wijze connect-investor-test@example.invalid met een ander uniek wachtwoord. Bewaar wachtwoorden alleen in een eigen wachtwoordmanager. Als het dashboard het gereserveerde domein weigert, stop; geen echte e-mail gebruiken of bevestigingsinstellingen wijzigen.
3. Verifieer via SQL dat ieder account precies één keer in het bedoelde project bestaat, e-mail bevestigd, niet anoniem, geen ban. Beide databases waren bij de laatste controle leeg van Auth-gebruikers. CRM-profiel en admin-rol pas koppelen na controle van het exacte testaccount. Extern account krijgt nooit een interne CRM-rol.
4. Houd alle appflags en role LOGIN uitgeschakeld. De bestaande beschermde deployments met tijdelijke diagnose mogen niet actief worden gecombineerd met operationele rolcredentials. Voor de volgende pilot eerst diagnosecode niet meebouwen, tijdelijke wachtwoorden vervangen en nieuwe builds op exact gecontroleerde preview-origins deployen. Geen productie- of gedeelde CRM-auth.

## Gerichte rolprovisioning (uitsluitend CRM-rehearsal, na verificatie)
De SQL is een handmatige review-kandidaat. Niet uitvoeren in een ander project. Controleer vooraf project-ref via connector en bestaand schema, testaccount, lege user_roles of exact bekende testrollen, en profielkolommen. Geen Auth-tabellen schrijven.
```sql
do $$
declare uid uuid;
begin
  if (select count(*) from auth.users) <> 1
     or exists (select 1 from public.user_roles)
     or not exists (
       select 1 from public.objecten
       where id = 'b1700000-0000-4000-8000-000000000001'
         and objectnaam = 'SYNTHETISCH - Connect acceptatiedossier'
     ) then
    raise exception 'Unexpected rehearsal state';
  end if;
  select id into strict uid from auth.users
  where email = 'connect-crm-test@example.invalid'
    and email_confirmed_at is not null
    and coalesce(is_anonymous,false) = false
    and (banned_until is null or banned_until <= now());
  insert into public.profiles(id,email)
    values (uid,'connect-crm-test@example.invalid')
    on conflict (id) do nothing;
  if not exists (
    select 1 from public.profiles
    where id=uid and email='connect-crm-test@example.invalid'
  ) then raise exception 'Profile mismatch'; end if;
  insert into public.user_roles(user_id,role) values (uid,'admin');
end $$;
```
Na uitvoering exact één test-admin en profiel verifiëren. Bij afwijking stoppen. De externe gebruiker blijft zonder CRM-account, CRM-rol of wettelijke akkoordversie.

## Gecontroleerde acceptatiereeks
- T0: afzonderlijke issuers, exact project/commit/origin, beschermd Vercel, appflags uit; geen interne route op investeerdershost en geen investeerdersroute op CRM-host. Test spoofing van ingressheaders. Geen productieconfig.
- T1: twee echte wachtwoordaanmeldingen, via de eigen publishable key en eigen provider. Controleer getClaims/getUser, email_confirmed_at, iss, aud, sub, session_id en de actieve sessie; externe JWT op interne endpoint weigeren. Verifieer sessie-intrekking na uitloggen. Geen token, wachtwoord, sleutel of e-mail in logs.
- T2: intern testaccount opent accountlijst en het vaste synthetische dossier. Maak maximaal één concept via de normale API; controleer id/objectId/revisie/status. Verkeerde revisie en verzoek om publicatie zonder gecontroleerd mandaat/actieve juridische voorwaarden moeten mislukken. Geen juridische documenten activeren.
- T3: test externe registratie en gecontroleerde koppeling, alleen met expliciet als synthetisch gemarkeerde akkoordversies. Leg dezelfde actor/partij/relatie en bewijsversies vast. Eerst inhoudelijk reviewen; nooit de echte juridische concepten activeren. Test blokkering, verkeerde issuer, sessie-intrekking, dubbele actie en ongeautoriseerde objecttoegang.
- T4: beschermde brochure/mediatest uitsluitend synthetische bytes; test groottegrens, onjuiste media-id, intrekking en bewijsbinding. Geen echte documenten uploaden.
- T5: na integrale eigenaaracceptatie en juridische goedkeuring, pas een aparte vrijgavebeslissing voor productie, formele migraties, back-up/rollback, hosting, workers en live gegevens. Eindhoven blijft concept; exclusief verkopersmandaat en actuele biedingsdeadline bevestigen.

## Opschonen
Bij elke blokkade: beide appflags terug false voor volgende builds, geen nieuwe publicatie, alle 22 transportrollen NOLOGIN; controleer feitelijke catalogusstatus. Verwijder later synthetische sessies/accounts via ondersteunde Auth-adminfuncties en verwijder synthetische data uitsluitend uit de testomgeving op basis van exacte IDs. Log geen secrets. Tijdelijke branchkosten blijven lopen; houd de eerder goedgekeurde limiet aan.

## Diagnostic retirement
After 17/17 successful hosted TLS checks, the deployed diagnostic entrypoint and server export are removed from the next portal build. The diagnostic implementation stays only for regression tests. Build refuses an enabled diagnostic flag and verifies that the route/export are absent. Prior immutable deployments still exist; leave all logins disabled and rotate the previous credentials before operational acceptance. The absence of the route must be verified online after the new deployment. No test accounts have yet been created.

## First owner acceptance guard
The real isolated CRM Vercel project requires a time-limited (max 24h) explicit acceptance scope: exact internal Auth subject, exact external confirmed test subject, exact synthetic object. Only account inbox first page and read/create concept commands are permitted, after authenticating the internal issuer and authoritative session via a narrow boolean CRM session gate and validating the external test user's current confirmed identity through the server secret. All other operations, including publishing and activating legal terms, are denied before dispatch. The browser email field is fixed to the synthetic CRM address. Other transport roles remain NOLOGIN. This is not a full external/investor pilot.

Internal session gate uses bito_portal_private.runtime_internal_session_exists, distinct from external bito_connect_auth.session_exists. The additional disposable CRM session fixture is applied only in the physical-port CI test and exercises current, wrong-user, expired and removed sessions, function ACL and no direct Auth access. No production migration is implied.

## Vercel protected browser transport
The reusable production-facing clients specify credentials:omit. The isolated CRM rehearsal console supplies a narrow transport adapter for exactly the relative account-list and publication endpoints, retaining the Vercel Authentication same-origin cookie only for those POST requests. Authorization still uses a separate verified Supabase bearer token; redirects, cross-origin targets, and arbitrary paths are prohibited. The adapter does not change the production CRM, the underlying shared clients or deployment protection. Reference: https://vercel.com/docs/deployment-protection and https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication.

## Hosted owner retry, 2026-12-03
User confirmed page, password login and visible management controls; all five checks on 1ea994174b2af6624cc577cceac893d5fcb463aa passed. SQL confirmed active internal Auth session and no publications/accounts. Both owner commands initially failed. Supavisor logs 15:44 UTC show 28P01 on account and budget roles after rotation; cache refresh observed, then account session check reached database. Exact budget function rehearsal via role succeeded with rollback. No business data changed. Add one bounded retry of connection reservation/identity only for explicit transient pooler credential rejection; never replay a dispatched command. Active owner acceptance builds now must successfully authenticate all three scoped DB roles before serving browser assets. Closed builds do not connect. UI reports HTTP status only, no raw error or sensitive details. Retain all original identity, role, time and origin checks. Do not rotate credentials again solely because of the known cache issue. External roles stay NOLOGIN.
