# Bito Matching — aanvullende broncontracten (review)

Status: uitsluitend ontwerp en broninventarisatie. Geen SQL uitgevoerd, geen database- of rolwijzigingen, geen productieactivering.

## Huidige HTTPS-bron

De vastgelegde v1-bron (`matchingSourceFields.ts`) bevat vastgoedtype, strategie, geografische selectie/radius, vraagprijs, rendement en leegstand. Contactrecords bevatten `persoon_id`, `relatie_id`, naam en e-mail. De mapper geeft de huidige vijf R2-criteriumgroepen terug, maar geen bevestigde hard/voorkeur-classificatie per criterium. De voorlopige gewogen score behandelt een R2-afwijking als nul punten en toont de bestaande kwalificatie; hij maakt geen nieuwe hard-conflictclaim.

## Aanvullende objectcriteria — gezamenlijke 5%

| Groep | Objectbron (kandidaat) | Zoekprofielbron (kandidaat) | Status |
| --- | --- | --- | --- |
| Bouwjaar | bouwjaar | bouwjaar_min, bouwjaar_max | reeds voorbereid in matchingExtendedSource |
| Oppervlakte | oppervlakte_gbo/bvo/vvo of bevestigde legacymaat | oppervlakte_min/max | gelijke meetbasis vereist |
| Energielabel | energielabel_v2 | energielabel_min | geordende labelvergelijking voorbereid |
| Verhuursituatie | verhuurstatus, leegstand_pct | verhuur_voorkeur, leegstand_max_pct | leegstand object aanwezig in v1, rest niet |
| WALT | geverifieerde contractberekening | walt_min | berekeningsbasis nog te bevestigen |
| Eigendom/erfpacht, monument, vergunning, planologie | geverifieerde juridische feiten | bevestigde voorkeur/eis | matchingSupplementalSource/TransactionCriteria voorbereid |
| Onderhoud | nog te bevestigen gestructureerde bron | nog te bevestigen gestructureerde bron | onbekend |

De kandidaatkolommen zijn ontleend aan bestaande projectiecode, niet aan een actuele database-inspectie. Controleer fysieke kolommen, typen, RLS en semantiek voordat een nieuwe bron wordt gemaakt. Gebruik geen vrije tekst als bevestigd feit; ontbrekende voorkeur is niet automatisch 'geen voorkeur'. De aanvullende groep mag in totaal maximaal 5 punten bijdragen, ook bij meerdere onderliggende families.

## Beveiligde vervolgstap

Maak een afzonderlijke versioned read-only bron, met bestaande v1 ongewijzigd. Zelfde autorisatie en RLS, expliciete object- en relatiebinding, volledige deterministische snapshot inclusief bronrevisie, minimale projectie, geen service-role bypass. Behoud object-specifieke uitsluitingen inclusief expliciete persoonlinks. Maak een rollback-only installatie- en rechtenproef met onafhankelijke vergelijking voor/na. Gebruik v2 pas na goedkeuring, gecontroleerde installatie en praktijkacceptatie. De preview blijft gesloten voor schrijfacties.

## Acceptatie

- Geen score bij onvoldoende bewijs, ontbrekende aanvullende groep blijft onbekend.
- Geen dubbel tellen van objectkenmerken, eigendom, planologie of verhuur.
- Een hard conflict blijft zichtbaar en blokkeert kansrijk, ook bij financiering of snelheid met 0% gewicht.
- Geen wijziging in bestaande CRM-records, RLS, rolrechten of publiek bereik.
- Geen automatische kandidaatcontacten.
