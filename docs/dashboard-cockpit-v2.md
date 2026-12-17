# Dashboard V2 — commerciële cockpit

Basis: e7efdefeb6413c75748930c48047452fc7ba847c (laatst gerapporteerde productiedeployment). Ontwikkelbranch; geen productievrijgave.

## Web en iOS-contract
- Brede hoofdkaart met actief aanbodvolume in volledig eurobedrag en ontbrekende vraagprijzen; daaronder vier KPI's: actieve objecten, verwachte courtage, gerealiseerde courtage van het kalenderjaar (niet gelijk aan ontvangen betaling), achterstallige taken. Desktop vier naast elkaar, mobiel 2×2. Gebruik de bestaande centrale feeprojectie. Bij onbekende realisatie een streepje, geen fictieve nul.
- Commerciële signalen en werkvoorraad compact; details blijven bereikbaar. Taakrij toont titel, relatie/object, planning en deadline; actieknoppen blijven bestaan. Takenmodule blijft ongewijzigd.
- Aandacht: hoofdreden, bodstatus en korte vervolgstap, uitklapbare volledige informatie. Plannen en aanvullende signalen blijven bereikbaar.
- Transacties: één per object volgens bestaande rangschikking. Fasebalk volgt bestaande pipelinevolgorde, is geen kanspercentage. Laatste bod inclusief status en datum is geen koopsom. Verlopen actie blijft expliciet zichtbaar.
- Connect en Bezichtigingen behouden autorisatie, featureflags, foutstatus en bestaande routes. Geen nieuwe database, API of abonnement.
- Toegevoegd: overzicht van de geldigheid van open uitgebrachte biedingen binnen zeven Amsterdamse kalenderdagen, inclusief vandaag. Onbekende tijden blijven onbekend. Geen afzonderlijke uiterste inschrijvingstermijn aangetroffen in dit webmodel; niet afleiden uit taakdatum of geldigheid.
- Twee compacte grafieken: gerealiseerde fee per maand volgens dezelfde centrale jaarselectie; faseverdeling van alle lopende objecttrajecten volgens dezelfde canonieke selectie, niet beperkt tot de drie zichtbare kaarten. Geen percentages van slagingskans.
- Nog open: visuele beoordeling, integrale testuitvoering, afzonderlijke uiterste biedingsdeadline indien een canoniek veld beschikbaar blijkt, volledige native iOS-implementatie.

## Acceptatie
Test bestaande dashboard-, taak- en Connect-regressies plus KPI onbekend versus nul, uitklappen, deadlines, taakacties, fasevolgorde, mobiele en desktopweergave en licht/donker. Controleer feitelijke productiebron vóór samenvoegen. Build 6 blijft onaangetast.

## Afhandelbare aandacht — gesloten uitbreidingskandidaat
- Afhandelen opent de bestaande dossier-, contactregistratie- en taakplanningacties; nooit een object verwijderen om een signaal kwijt te raken.
- Opt-in VITE_CRM_AANDACHT_REVIEW_V1 (standaard uit): geplande zachte opvolging, wachten op reactie en tijdelijk uitstellen worden apart weergegeven; alleen echte actiepunten tellen mee. Heropenen is mogelijk. Wachten/uitstellen heeft reden en toekomstige controledatum (max 90 dagen) en geen extra taak. Eén actuele beoordeling per gebruiker/object; bestaande dossierhistorie blijft intact, geen apart historisch beoordelingslog in deze versie.
- Beoordeling vervalt bij gewijzigde onderliggende signalen, op controledag, bij achterstand, meerdere open biedingen of ongeldige biedingstijd. Controledatum strikt vóór relevante harde datum. Harde deadlines worden nooit weggefilterd door deze beoordeling. Uitstel is conservatief; geen algemene negeerknop.
- SQL-voorstel docs/dashboard-aandacht-review-closed.sql: niet geïnstalleerd, geen migratiebestand; afzonderlijke geïsoleerde RLS-proef en onafhankelijke voor-/nacontrole vereist vóór activering. Native moet hetzelfde servercontract gebruiken, geen lokale parallelle status.

- Aanvulling: een vóór de geldigheid ingeplande vervolgactie voor de juiste relatie kan bij één open bod het signaal in Gepland plaatsen. Een andere relatie, meerdere open biedingen of een naderende harde datum kunnen niet op die manier worden afgedekt. CI voert naast webtests een aparte PostgreSQL-proef uit tegen uitsluitend synthetische rollen en objecten; productierollen blijven apart te verifiëren.

## Gedeelde KPI-presentatie
De webpagina gebruikt buildCockpitMetrics als presentatiecontract, met eurocenten, expliciete onbekendwaarden en taskScope=visible. Native V9 heeft vooralsnog scope=own. De fixture is synthetisch; er is nog geen gemeenschappelijke geautoriseerde serverprojectie. De legacy dealfallback bij een fout in de centrale feeprojectie wordt niet langer als gelijkwaardig financieel totaal getoond. De huidige DataStore biedt nog geen volledige broncompleetheidsstatus bij alle fouten of paginalimieten; vóór servervrijgave is die verificatie verplicht.

## Gesloten financiële serverprojectie
`docs/dashboard-cockpit-financial-closed.sql` bevat een afzonderlijke SECURITY INVOKER-kandidaat zonder runtimegrants. Berekent over de volledige toegestane selectie (niet een clientpagina), ontdubbelt portefeuille/deelobject zoals de bestaande TS-regel, en gebruikt de bestaande object_fee_reporting-view zonder actieve-filter voor gerealiseerde fee. Kalenderjaar en maanden Amsterdam. Geen nieuwe tabel, API of productietoegang. De CI-proef gebruikt een mock view en synthetische RLS; daadwerkelijke view, tijdzonepariteit van web, rolbinding van native flight, volledigheid van bronnen en aandacht/taakprojectie blijven te valideren. Nooit de bestaande beperkte V9-projectierol uitbreiden enkel om bedragen zichtbaar te maken.

## Bronvolledigheid
Exacte rijtelling bij de bestaande relevante queries, geen periodieke extra dataverzoeken. Een fout, ontbrekende count of kleinere resultaatset leidt tot een onbekend kengetal; taakplanning moet alle zichtbare taak-ID's afdekken. Aandacht blijft voorlopig zichtbaar bij onvolledigheid, maar uitstel/heropening vanuit dit dashboard worden niet aangeboden. Werkvoorraad en transacties presenteren geen lege-successtatus bij een incomplete bron. De bestaande contactmomentlimiet blijft bewust behouden: bij overschrijding geen claim op volledige signalering. Een toekomstige serverprojectie moet dit zonder clientlimiet oplossen. Deze checks zijn geen transactionele snapshot over alle bronnen; serverbinding, gelijktijdige mutaties en echte productieautorisatie blijven afzonderlijke acceptatiepunten.

## Commerciële uitvoer voor native
projectCockpitCommercial projecteert bestaande canonieke werklijst, aandacht, transacties, biedingsgeldigheid en fee-maanden naar een beperkt read-only contract. Actieve en beheerde aandacht hebben afzonderlijke totalen; maximaal 20 van elk, geen volledige historie of interne review-sleutel. Transactieaantallen en faseverdeling vereisen de volledige selectie, niet de drie dashboardkaarten. Een bron met ongeldige biedingsregistraties wordt niet als volledig gepresenteerd. Contractfixture is synthetisch en wordt ook door Swift gelezen. Serverautorisatie en daadwerkelijke datasetlevering zijn afzonderlijk vereist.

DashboardPage gebruikt de projectie nu voor de drie signaaltellingen en de maandgrafiek. Uitgebreide bestaande webcomponenten en afhandelacties blijven ongewijzigd. Connect/bezichtigingen zijn nog afzonderlijke bronnen. Geen extra netwerkaanroep; de projectie is een lokale pure berekening op dezelfde reeds geladen selectie.

## Gedeelde selectiekern
cockpitSelection.ts bevat de bestaande taakprioriteit, matching, aandacht- en transactieselecties; DashboardPage gebruikt dezelfde functies. buildCanonicalCockpitSnapshot is een serveraanroepbare pure kern met afzonderlijke bronvolledigheid en Nederlandse tijdzone. Geen Supabase-client, browser, autorisatieclaim of schrijfactie in de kern. De aanroepende server moet de account/workspace/session, volledige records en eigen beoordelingen aantoonbaar binden. Nog geen gehoste bronloader of API-vrijgave; de huidige productie blijft onaangetast.

De Node-build gebruikt de reeds gelockte esbuild uit Vite en produceert een private CI-artifact met de exacte broncommit en SHA-256. De build weigert browser-, hook-, Supabase-client- en pakketafhankelijkheden. Afzonderlijke Node-proef zonder browser of credentials verifieert dezelfde selectiekern en ontbrekende bronnen. Artifact is uitvoerbare bedrijfslogica, geen gehoste dienst of geautoriseerde gegevensbron. Native backend moet de gevalideerde revisie pas gebruiken met een bewezen bronloader. Geen nieuwe afhankelijkheid of deployment.

## Afhandelvalidatie revisie 2
Review-sleutel bevat nu ook de versies van betekenisvolle contactmomenten (geen inhoud of systeemlogs). Een wijziging op dezelfde dag kan de oude review laten vervallen. Oudere reviews openen eenmalig opnieuw door versieverschil; geen dataverlies. Bij een zeer lange contacthistorie kan de sleutel boven de bestaande 8000-grens komen, dan blijft uitstel gesloten. De webdialoog bewaart de getoonde sleutel en valideert opnieuw tegen actuele ingeladen signalen; heropening vereist een actuele beheerde beoordeling. Exacte count op eigen reviewrijen en seriële lokale opslag. Dit is geen atomische servermutatie; een volgende serverpoort moet de bronselectie en opslag onder dezelfde sessie en transactie uitvoeren. Productieflag en opslag blijven ongewijzigd.

## Servervoorbereiding aandachtmutatie
Dezelfde uitvoerbare webkern exporteert nu private canonicalReviewCapabilities en prepareCanonicalCockpitReview. Alleen de maximaal 20 getoonde actieve/beheerde rijen komen in aanmerking; geplande taken geven geen heropenrecht. Alle relevante bronnen en planning moeten volledig zijn. De uitvoer bevat interne sleutels en vorige review uitsluitend voor de servertransactie; niet direct naar HTTP-clients sturen. Een native server moet hier een sessiegebonden opaque capability van maken en direct vóór de write opnieuw toetsen. Geen opslagrecht, route of productieactivatie toegevoegd. Tests valideren actieve/wacht/heropenovergang, verouderde invoer, dubbele actie en ontbrekende bron.
