# Dashboard V2 — commerciële cockpit

Basis: e7efdefeb6413c75748930c48047452fc7ba847c (laatst gerapporteerde productiedeployment). Ontwikkelbranch; geen productievrijgave.

## Web en iOS-contract
- Vier KPI's: actief aanbodvolume inclusief objectaantal en ontbrekende vraagprijzen; verwachte courtage; gerealiseerde courtage van het kalenderjaar (niet gelijk aan ontvangen betaling); achterstallige taken. Gebruik de bestaande centrale feeprojectie. Bij onbekende realisatie een streepje, geen fictieve nul.
- Commerciële signalen en werkvoorraad compact; details blijven bereikbaar. Taakrij toont titel, relatie/object, planning en deadline; actieknoppen blijven bestaan. Takenmodule blijft ongewijzigd.
- Aandacht: hoofdreden, bodstatus en korte vervolgstap, uitklapbare volledige informatie. Plannen en aanvullende signalen blijven bereikbaar.
- Transacties: één per object volgens bestaande rangschikking. Fasebalk volgt bestaande pipelinevolgorde, is geen kanspercentage. Laatste bod inclusief status en datum is geen koopsom. Verlopen actie blijft expliciet zichtbaar.
- Connect en Bezichtigingen behouden autorisatie, featureflags, foutstatus en bestaande routes. Geen nieuwe database, API of abonnement.
- Nog te ontwerpen/verifiëren: afzonderlijke biedingsdeadlineprognose (niet verwarren met geldigheid), maximaal twee zinvolle grafieken op basis van canonieke cijfers, volledige iOS-implementatie.

## Acceptatie
Test bestaande dashboard-, taak- en Connect-regressies plus KPI onbekend versus nul, uitklappen, deadlines, taakacties, fasevolgorde, mobiele en desktopweergave en licht/donker. Controleer feitelijke productiebron vóór samenvoegen. Build 6 blijft onaangetast.
