# Werkelijke lokale API-proef — bezichtigingen V1

Deze aanvullende proef staat op een aparte testbranch zodat de Verify-workflow van #667 niet wordt onderbroken. Geen hosting, nieuw betaald project, production dump, secrets of echte dossiers. Script nog niet uitgevoerd.

## Uitsluitend een nieuw wegwerp-lab
Vereist Node.js >=22, lokale Supabase CLI en een lokale Docker-runtime. Maak buiten iedere CRM-checkout een nieuwe lege directory; voer daar supabase init uit (controleer CLI-help), stel project_id exact op bito-viewing-disposable in en configureer API-poort 55421, DB-poort 55422 en overige services op vrije lokale poorten. Gebruik geen supabase link. Geen bestaande Bito-iOS-lab hergebruiken. Start alleen de lokale stack na controle van poorten, beschikbare schijfruimte en config.

Vanuit de testbranch:
```sh
node scripts/crm/prove-bezichtigingen-local-api.mjs /absoluut/pad/naar/het/nieuwe/wegwerp-lab
```

Script weigert een gelinkt project, andere host, andere containernaam/poort en een niet-lege CRM-schema/bucket. Het gebruikt uitsluitend tijdelijke lokale JWT's uit supabase status en synthetische accounts, en logt geen tokens. Het hergebruikt de versiegebonden SQL-fixture en conceptmigraties; test de echte Auth-, PostgREST- en Storage-HTTP-laag inclusief upload/download, private toegang, externe/anonieme weigering, ongeldige bestanden, maximale omvang, contactmoment en canonieke taak bij afronden. Historische upload en verwijdering moeten worden geblokkeerd.

Dit is een eenmalige proef in een wegwerplab. Bij mislukking: bewaar alleen foutcategorie, geen credentials; inspecteer het lab lokaal. Na afloop het afzonderlijke lab stoppen; verwijder het pas na verificatie van de projectnaam en locatie. Nooit scripts tegen hosted CRM draaien. Geen automatische productieactivatie. Agenda HTTP-end-to-end en races zijn nog niet gedekt; synthetisch schema is geen bewijs van volledige productieschema-pariteit.
