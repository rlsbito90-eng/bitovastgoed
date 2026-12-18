# Bito AI — beveiligde CRM-serverroute V1 (2026-12-18)

## Omvang

Deze tranche voegt de serverroute toe (`supabase/functions/bito-ai/index.ts`)
voor twee handmatige POST-acties: **status** (uitsluitend kostenstatus) en
**run** (concept, samenvatting, analyse van expliciet ingevoerde tekst).
Er is nog geen live route, UI, native toegang, dossierquery, recordmutatie of
externe communicatie. Er wordt geen CRM-inhoud automatisch opgehaald.

De bestaande CRM gebruikt Supabase Auth en de tabel `public.user_roles`
(admin/medewerker). Een uitlezende metadatacontrole in het huidige CRM-project
bevestigde de benodigde auth.sessions-kolommen en rollenfuncties. De bestaande
service_role mag auth.sessions niet selecteren; die grens blijft intact.
De historische projectref in supabase/config.toml is NIET als uitroltarget
gebruikt.

## Serverketen

1. POST + strikt JSON-contract, begrensd request (64 KiB, tekst maximaal
   24.000 UTF-8 bytes), geen queryparameters of caller-supplied actor/model.
   Browser-Origin exact op expliciete HTTPS-allowlist, geen cookies of
   wildcard. Native/bearer clients zonder Origin krijgen geen CORS-bypass
   van autorisatie.
2. Routegate staat standaard dicht. Bevestig het exacte project tegen
   BITO_AI_EXPECTED_PROJECT_REF en de door Supabase geleverde SUPABASE_URL.
3. Nieuw user-scoped Supabase-client per request met de bestaande gebruiker-JWT.
   Supabase Auth getUser(token) valideert de identiteit live; vereist
   bevestigde e-mail en aantoonbaar niet-anoniem account.
4. Met dezelfde geverifieerde JWT vraagt PostgREST de parameterloze
   `bito_ai_session_authorized()` op. In de private auth-helper wordt de
   echte auth.uid gekoppeld aan de auth.sessions-rij en de huidige adminrol.
   Verlopen, ontbrekende, ingetrokken of verwisselde sessie wordt geweigerd.
   Geen autorisatie op clientclaims/user_metadata, geen sessietabelrechten
   voor service_role of clients. De private helper is SECURITY DEFINER,
   vaste search_path, gekwalificeerde tabellen, boolean-only en de publieke
   wrapper SECURITY INVOKER. Het schema bito_ai_auth_private blijft niet
   blootgesteld in de Data API. Controleer owner (postgres) en grants bij
   latere migratie. JWT is_anonymous moet expliciet false zijn; bij een
   inkompatibele oude sessie faalt de route gesloten.
5. Pas na succesvolle autorisatie wordt het afzonderlijke service-role
   client-object voor de bestaande budget-RPC's gemaakt. Geen secrets
   naar de client. Status vereist geen OpenAI-key.
6. Run vergt aparte betaalgate en geactiveerde/geprijsde ledger; vlak voor
   betaalde reserve/uitvoering wordt de actuele adminsessie opnieuw
   gecontroleerd. De database reserveert atomair, provider kan alleen
   standaard tekstbewerking doen, bekend gebruik wordt verrekend voordat
   resultaat teruggaat. Bij mislukking/ambiguïteit blijft kostenreservering
   staan en wordt pauze aangevraagd. Geen retries, modeloverrides, tools,
   achtergrondtaken of automatisch versturen.
7. Geen payload-/tokenlogging, no-store responses, vaste foutcodes.
   SDK-netwerkverkeer gaat alleen naar de geverifieerde projectorigin, zonder
   redirects en met time-out. De provider gebruikt afzonderlijk het reeds
   begrensde officiële OpenAI Responses-endpoint.

Deze autorisatie valideert op het tijdstip direct voor reserveren; een reeds
gestart providerverzoek kan niet achteraf ongedaan worden gemaakt wanneer
de gebruiker daarna uitlogt. De afzonderlijke iOS session-authority moet
later gecontroleerd worden aangesloten; er is geen bypass via native headers.

## Configuratie (nog niet gezet; uitsluitend server-side)

| Naam | Betekenis |
|---|---|
| BITO_AI_ROUTE_ENABLED | exact true voor routevrijgave, standaard uit |
| BITO_AI_PAID_ENABLED | exact true voor betaalde run-acties, standaard uit |
| BITO_AI_EXPECTED_PROJECT_REF | expliciet gecontroleerd doelproject |
| BITO_AI_ALLOWED_ORIGINS | komma-gescheiden exacte HTTPS-browserorigins, geen wildcard |
| SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY | bestaande Edge runtime-credentials |
| BITO_AI_OPENAI_API_KEY | afzonderlijke project/API-key, pas instellen na budget-/privacyvrijgave |

Status toont boekingsbedragen in USD-micros en afzonderlijk de betaalgate;
de betaalgate op zichzelf betekent nog niet dat de provider gereed is.
De daadwerkelijke databasepolicy start uit. Kostenplafond in EUR moet nog
conservatief worden vertaald naar USD, inclusief eventuele belastingbuffer.

## Bewijs en productie-gates

- Node: 41 contracttests inclusief 20 routeproeven met gemockte Supabase SDK
  en provider: session/role denial, dubbele autorisatie, CORS, payload,
  projectgrens, afzonderlijke gate, statuscontract, reservering/fouten.
- PostgreSQL-proef: bestaande budget- en gelijktijdigheidstests plus echte
  SQL authority-functie/grants met geïsoleerde gesimuleerde Supabase
  auth-tabellen/claims. Geen productie- of stagingrecords toegevoegd.
- SDK import exact dezelfde versie als de bestaande CRM-previewfunctie
  (2.108.2). Deno/Supabase gateway-runtime en echte Auth tokens moeten nog
  in een gecontroleerde staging-integratieproef worden gevalideerd.
- SQL-drafts zijn nog geen geregistreerde migraties. Geen deployment,
  platform-config of productiegegevens gewijzigd door deze tranche.
- Bij latere release: review private schema-exposure, daadwerkelijke owner
  en grants, Supabase advisors, JWT-gateway-instelling in doelproject,
  live user-role/session readback en afzonderlijke kosten/privacy-goedkeuring.

Volgende tranche: interne webmodule met status, invoer, conceptoutput en
duidelijke user-review; geen automatische datasetverstrekking. De module zal
zolang de backend uit staat een duidelijke niet-beschikbaarstatus tonen.
