# CRM — commerciële prioriteit en ondernemingen per persoon

Status: ontwikkelbranch, nog niet vrijgegeven voor productie. De productie-Supabase is alleen read-only onderzocht. Er is geen afzonderlijke actieve testbranch beschikbaar; geen betaalde branch aangemaakt.

## Prioriteit
- Object: hoog/normaal/laag, default normaal. Kandidaat: optionele expliciete afwijking; null erft de objectprioriteit. Normaal is een geldige expliciete afwijking.
- Concrete deals lezen en wijzigen dezelfde kandidaatprioriteit. Geen derde concurrerende bron. Legacy deals tonen de bestaande object-/kandidaatcontext.
- Objecten, Deals, beide Kanban-borden, objectkandidaten en dashboard zijn geïntegreerd. Opgeslagen object- en dealfilters blijven behouden bij terugkeer. Harde deadlines, biedingsstatus en werkelijke transactiefase behouden voorrang in de operationele dashboardweergave.
- Geen wijzigingen aan matchscore, interesse, fase, fees, taakprioriteit of herinneringen door een prioriteitswijziging.

## Personen en ondernemingen
- Bestaande relaties zijn de ondernemingsrecords met KvK, website, profielen en transacties. Alle bestaande relatie- en contact-ID's blijven behouden.
- Een expliciete gedeelde persoonidentiteit op contactrijen verbindt ondernemingen. Een onderneming kan meerdere contactpersonen hebben. Functie, e-mail, telefoon, taal, notities en zoekprofielen blijven per onderneming gescheiden.
- Vanuit Relaties > Personen of het contactpersonenpaneel is een centraal, leesbaar persoonsprofiel beschikbaar. Het toont de gekoppelde ondernemingen, naamvarianten, bedrijfsgebonden contactgegevens en aantallen actieve zoekprofielen en kandidaattrajecten. Bewerken gebeurt in het betreffende relatiedossier. Het register toont uitsluitend geregistreerde contactpersonen, geen automatisch uit legacy-tekst afgeleide personen.
- Een bestaande onderneming koppelen, een bestaande persoon bij een andere onderneming selecteren en een koppeling losmaken kan vanuit het contactpersonenpaneel. Losmaken verandert alleen de groepsidentiteit, niet de contact-ID of historie.
- De koperselectie groepeert voorstellen op expliciete identiteit wanneer er slechts één contactpersoon per onderneming is. Meerdere contactpersonen maken deze automatische toewijzing ambigu; zulke ondernemingen blijven afzonderlijk zichtbaar. Meerdere voorstellen voor dezelfde persoon kunnen bewust als afzonderlijke kandidaten worden geregistreerd na een waarschuwing.
- Handelsnamen zijn aanvullende zoekbare namen van dezelfde onderneming en creëren geen aparte kandidaat, relatie of investeringsprofiel. Afzonderlijke rechtspersonen houden hun eigen relatie. Geen automatische samenvoeging op naam, KvK, e-mail of telefoon.

## Migratie en veiligheid
- Formele, met Supabase CLI gegenereerde migratie: `supabase/migrations/20261129163504_crm_commerciele_prioriteit_ondernemingen.sql`. Vier additieve kolommen, een unieke koppeling per persoon/relatie en een index; geen nieuwe tabellen, endpoints, grants of policies.
- Productiemetadata bevestigt interne RLS op alle vier tabellen en een BEFORE UPDATE-trigger op contactpersonen. Daarom wordt de persoonsidentiteit toegevoegd met een volatile UUID-default, zodat iedere bestaande contactrij onafhankelijk blijft en de bestaande update-trigger niet door een expliciete backfill wordt geactiveerd.
- Een geïsoleerde PostgreSQL-fixture controleert defaults, behoud van contactwijzigingsdatum, koppelen/losmaken, dubbele koppelingen, ongeldige waarden en behoud van RLS. Dit is geen volledige productiekopie.
- De eerste geïsoleerde PostgreSQL-controle en de CLI-generatie zijn geslaagd. De gegenereerde bestandsnaam is overgenomen na read-only controle van de productiemigratiehistorie (laatst geregistreerd 20261129143550); de formele migratie wordt in de fixture rechtstreeks getest. De migratie is nog niet toegepast op productie.
- Geen productie-uitrol voordat de volledige regressietests, build, database- en browseracceptatie, RLS-controle en tellingen van bestaande records zijn beoordeeld. Geen echte persoonsgegevens in testfixtures.

## Acceptatie
1. Bestaande objecten, relaties, contactpersonen, profielen, taken, biedingen en transacties behouden alle ID's en oorspronkelijke gegevens.
2. Objectprioriteit wijzigen, herladen, filteren en sorteren; kandidaat erft de prioriteit tenzij expliciet ingesteld.
3. Een verlopen bod of harde deadline blijft urgent, ongeacht commerciële prioriteit.
4. Twee ondernemingen koppelen aan dezelfde persoon, apart profiel behouden, vanuit persoonsregister navigeren en losmaken zonder dataverlies.
5. Handelsnamen toevoegen, zoeken, verwijderen; geen nieuw relatie- of kandidaat-ID.
6. Dubbele persoonsselectie signaleren zonder afzonderlijke bedrijven te blokkeren; afgewezen partijen en eerdere beslissingen blijven gerespecteerd.
7. Geen wijziging van publieke toegangsrechten of bestaande interne RLS.
8. Werkelijke database- en browseracceptatie, volledige test-suite, typecheck en productiebuild vóór release.
