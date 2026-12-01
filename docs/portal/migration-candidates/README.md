# Bito Connect V1 — migratiekandidaten (review-only)

Geen bestanden in supabase/migrations, geen actieve of BAG-shadow database benaderd, geen nieuwe cloudresources. Deze bestanden zijn alleen SQL-fragmenten voor een gecontroleerde transactie; geen uitvoerbare productie-uitrol. Bron: bestaande lokale concepten, geteste cutovers en de CRM-broncontractcontrole van 29 november 2026. De werkelijke catalogus moet nog geautoriseerd opnieuw worden gecontroleerd.

| Volgorde | Inhoud | Status |
|---|---|---|
| 01 | Private schema, instellingen, accounts en toegangshistorie | Kandidaat opgesteld |
| 02 | Verkopersbewijs, mandaat, publicatie en ontvangers | Kandidaat opgesteld |
| 03 | Juridische versies, onboarding, bewijs en contactcontrole | Nog te reconciliëren |
| 04 | Media, bronbindings, brochures en publicatieconfiguratie | Nog te reconciliëren |
| 05 | Interesses, bezichtigingen, biedingen en CRM-opvolging | Nog te reconciliëren |
| 06 | Beperkte runtimefuncties, rollen, ingress, auth en optionele voorkeuren | Nog te reconciliëren |

01/02 worden in bestaande CI vóór de historische fixturefundering aangemaakt, gecontroleerd en volledig teruggedraaid. Geen test-issuer, testrollen, kunstmatige CRM-velden, live instellingen of runtimefuncties in deze twee kandidaten. De enige initiële rij is een uitgeschakelde instelling zonder externe issuer. Alle private tabellen hebben RLS en geen browser/service_role grants. Nieuwe referenties: publicatieversie verwijst naar exact seller_permission ID; mandaat heeft samengestelde FK naar dezelfde toestemming, object en partij. Same-object binding van publicatie en toestemming blijft een runtime-releasevoorwaarde. Mandaatstart vereist einddatum; intrekking vereist reden. Dit zijn technische kandidaatkeuzes, geen juridische vrijgave. Tests nog te bevestigen.

Voor definitieve migratie: behoud de laatste geteste functieversie, niet blind alle historische fixturebestanden samenvoegen. Gebruik de catalogus-inventaris uit de nieuwste geslaagde CI; traceer iedere worker, function owner, grant, RLS en afhankelijkheid. Herleid CRM-kolommen en types (incl. enum, FK, delete behavior), controleer bestaande CRM-consumenten en security advisors. Verwijder fixturevelden en legacy routes alleen op basis van expliciete afhankelijkheden. Retentie/deletion semantics van historische accounts, legal evidence, toestemming en CRM-relaties zijn nog niet overeengekomen. RESTRICT is voorlopig; beoordeel gevolgen voor bestaande verwijderprocessen. Geen runtime-rol of credential aanmaken vóór afzonderlijke review. Configuratie en activering uitsluitend na expliciete goedkeuring. Alle kandidaten moeten eerst op een verse schema-realistische omgeving worden getest.
