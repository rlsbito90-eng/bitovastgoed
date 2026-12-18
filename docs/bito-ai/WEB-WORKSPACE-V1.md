# Bito AI — webwerkruimte V1

## Functionaliteit

- `/bito-ai` is een lazy CRM-route onder de bestaande admin-only
  ProtectedRoute en een extra componentguard voor de actuele gebruikerssessie.
- Bito AI staat met een Sparkles-icoon onder Werk in het gedeelde desktop-
  en mobiele navigatiemenu. Medewerkers zien de route niet.
- Nieuwe expliciete frontendflag: `VITE_BITO_AI_V1=true`. Standaard uit,
  nooit aan in de offline preview. Deze buildflag opent geen server- of
  betaalgate. Er is niets aan Vercel- of Supabase-config gewijzigd.
- Formulier biedt conceptbericht, samenvatting en commerciële analyse.
  Alleen de expliciet door de admin ingevoerde tekst gaat naar de bestaande
  V1-route. Geen automatisch dossiercontext, bijlagen, databasewrites,
  externe communicatie, cron of betaalde achtergrondtaken.
- Resultaat wordt alleen als gewone tekst getoond, met reviewverplichting
  en werkelijke geboekte kosten. Copy is expliciete gebruikersactie.
- Kostenbeheer toont echte dag-/maandgegevens, reserveringen en
  aantal opdrachten, in USD (micros omgerekend naar USD, niet EUR).
  Onbekende status toont geen fictieve nulbedragen. Status-only gate kan
  budgetinfo tonen zonder betaalde opdrachten mogelijk te maken.

## Beveiliging en betrouwbaarheid

De browser gebruikt uitsluitend de bestaande publieke Supabase-key en
de huidige CRM-gebruiker-JWT, naar het exact geconfigureerde Supabase-
projectadres; geen alternatieve origin/redirect, cookies, opslag of retry.
Aparte frontendguard vervangt nooit de server-authority en ledger.

De UI blokkeert indien onbekende status, ontbrekende budget/headroom,
betaalgate uit, pause of inputlimiet. Iedere handmatige submit heeft een
nieuwe UUID; een synchrone in-flight guard blokkeert dubbelklikken.
Na iedere poging wordt uitsluitend de kostenstatus opnieuw uitgelezen.
Onzekere boeking of netwerkuitval blokkeert nieuwe requests in dezelfde
werkruimte totdat de status gecontroleerd is, geen reservations openstaan
en de gebruiker expliciet een nieuwe opdracht start. Dit beschermt
tegen onbedoeld herhalen; een reload wist de lokale blokkade en het
in-/uitvoerformulier, maar de server-ledger behoudt zijn eigen regels.

Geen conversatiegeschiedenis in localStorage, sessionStorage, cache of
CRM-dossiers. Een gebruikerswissel ontkoppelt de werkruimte. Lopende
serveropdrachten kunnen na browsernavigatie nog afronden; zij worden
niet automatisch opnieuw aangeboden.

## Test & release

- 8 aanvullende Node transport-/contracttests; bestaande 41 serverproeven.
- React-tests voor status, budget, expliciete submit, dubbele submit,
  onzekerheid, inputlimiet, resultaat en admin/featureguards.
- Afgescheiden CI-job draait de bestaande locked npm dependencies,
  React-/navigatietests en productieformat-build met de frontendflag aan.
  Geen live previewdeployment, providersecret of live CRM-opdracht.
- De feitelijke Supabase Edge-runtime, auth authority-migratie, ledger-
  migratie, echte CRM-sessie en concrete USD/EUR budgetconfig moeten
  vóór productieacceptatie nog gecontroleerd worden vrijgegeven.
- Volgende fase: native iOS-integratie op hetzelfde servercontract via
  de bestaande native session-authority; geen providerkey in de app.
