# Privacyvrijgave — gecombineerde acceptatie, 14 december 2026

Status: voorbereid, niet geïnstalleerd of vrijgegeven. Basis: actuele interne productiebron d8ce5ae887979394c262937f82e5901c9bf40d95, vier gecontroleerde officiële versies (NDA rev2, gebruiksvoorwaarden rev2, verkopersmandaat rev1, koperfee rev1). Privacy rev1 hash ffcb67095b64ff8fe4f9c1bc02db16418f49375ee19ed0406f80b35e0222f43c, geen vrijgave. Externe accounts en activaties nul, settings.enabled=false. Geen wijziging aan bestaande vier documenten, CRM of externe toegang.

## Vóór vaststelling
1. Juridische identiteit achter handelsnaam onafhankelijk verifiëren; adres en privacycontact uit gecontroleerd operatorprofiel opnemen in de uiteindelijke tekst. Geen onbekende juridische naam invullen.
2. Feitelijke gegevensstroom per categorie toetsen. Onboardingcontract bevestigt partijnaam, adres, land, registratienummer, vertegenwoordiger, versie/hash, accountrevisie, bevoegdheid en akkoord. NotificationPreferences vermeldt dat e-mailverzending nog niet actief is. Controleer bronnen, objectstukken, delen met wederpartijen, bewaarbeperkingen, rechtenprocedure, grondslagen en gedocumenteerde belangenafweging. Niet aannemen dat conceptbeleid reeds wordt uitgevoerd.
3. Leverancierscontracten controleren. Supabase DPA vormt onderdeel van toepasselijke overeenkomst; beide eerder gecontroleerde databaseregio's eu-north-1. Vercel DPA geldt volgens leverancier voor Pro/Enterprise; teamconnector retourneert alleen name/slug/id/saml, abonnement niet bevestigd. Live Vercel regio iad1; Europese functieregio fra1 als kandidaat, afzonderlijk verifiëren op deployment en functies; geen garantie op uitsluitend EER. DPA-toepasselijkheid, subverwerkers, doorgiftegrondslagen, eventuele TIA en feitelijke logs/retentie documenteren. Geen onnodige planupgrade zonder kostenbesluit.
4. Bewaarbeleid uit concept vaststellen, werking testen op fictieve gegevens. Geen bulkverwijdering van productiegegevens. Registreer wettelijke uitzonderingen, bewijsbewaring, backups, periodieke handmatige controle en verantwoordelijke. Waar technische automatisering ontbreekt, voer aantoonbaar beheerproces in. Verwijdering en bewijsregister in samenhang testen.
5. Definitieve privacytekst zonder conceptlabels, open invulvelden of onbewezen beloftes vastleggen. Privacyverklaring is informatieverstrekking, niet generieke toestemming; toon vóór eerste registratie en bij relevante wijziging, separate privacykennisname waar bewijs nodig is. Geen blokkade op marketingtoestemming.

## Technische kandidaat (pas na definitieve tekst)
- Behoud de vier huidige hashes, bestaande rechten en versies. Privacy key afzonderlijk toevoegen aan exact begrensde reviewroute, hash en operatorrevisie pinnen, geen generieke nieuwe schrijfroute. UI alleen via bestaande canonical interne origin en gecontroleerde deployment.
- Tests: verkeerde tekst/hash/revisie/key/rol/sessie/origin geweigerd; concept opslaan, echte beoordeling, goedgekeurde snapshot en officiële interne versie slagen op fictieve database; privacy mag niet automatisch activatie of accounttoegang toestaan; alle vier bestaande officiële ketens ongewijzigd.
- Regionale configuratie in kandidaat controleren (root vercel.json heeft geen regions; build-production-review genereert functies, ook die uitvoer verifiëren). Geen productiepromotie tot kandidaat, regressietests en rollback zijn gecontroleerd. Onafhankelijke voor-/nacontrole inclusief rechten, data, releasehashes, externe blokkade.
- Externe runtime blijft dicht, geen PILOT_LEGAL_STORAGE_APPROVED of APPROVED_PRODUCTION_TARGETS activering, geen externe akkoordbewijzen. Afzonderlijke bewuste pilotacceptatie vereist.
 
## Geraadpleegde bronnen (14 december 2026)
- AP informatieplicht: https://autoriteitpersoonsgegevens.nl/themas/basis-avg/privacyrechten-avg/recht-op-informatie
- AP bewaartermijnen: https://autoriteitpersoonsgegevens.nl/nl/over-privacy/persoonsgegevens/bewaren-van-persoonsgegevens
- Vercel DPA: https://vercel.com/legal/dpa
- Vercel functies: https://vercel.com/docs/functions/configuring-functions/region
- Supabase DPA: https://supabase.com/legal/customer-resources/data-processing-addendum
- Supabase doorgifte: https://supabase.com/legal/privacy-resources/data-residency-and-transfers-faq
