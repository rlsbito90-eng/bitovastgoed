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
