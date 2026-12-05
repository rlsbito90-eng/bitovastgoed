# Bito Connect V1 — notificatie- en opvolgingsbeleid (ontwikkelconcept)

Geen automatische e-mailverzending of nieuwe push-runtime. Dit document maakt geen juridische keuzes definitief en introduceert geen productie-instellingen.

## Eén interne bron van acties

De bestaande CRM-taken en centrale notificatie-engine blijven leidend, overeenkomstig docs/architectuur/PLAN-TAKEN-NOTIFICATIES-DEADLINES.md en de bestaande notification_events/deliveries. Gebruik dezelfde gebruikersbrede meldingsstatus en deduplicatie; geen parallel intern portaal-meldingenregister.

| Gebeurtenis | Bron en beoogde afhandeling | Voorkomen dubbel werk |
|---|---|---|
| Registratiebewijs gereed voor beoordeling | Accountinbox, interne reviewer | Nog te verbinden met bestaande engine; één beoordelingsgebeurtenis per account/revisie, niet per login of statuspoll |
| Interesse | interest_events / interest_followups | Bestaande taaklink gebruiken; geen tweede taak of notificatie bij herhaalde inzending |
| Bezichtiging | Bestaande viewing-event en opvolgtaak | Geen afspraak in agenda vóór bevestiging; interne agenda nooit blootstellen |
| Bod | Bestaande bieding, bid_receipt en opvolgtaak | Deduplicatie via bestaande request-ID, niet opnieuw creëren voor een melding |
| Expliciete voortgang | activity_progress | Alleen expliciet gedeelde status, geen interne notities of automatische pipelinepublicatie |

Een melding is geen bronrecord en creëert niet automatisch een taak. Interne koppeling met bestaande engine voor accountbeoordeling en reacties is nog niet gebouwd; controleer eerst werkelijk schema, policies, ontvanger/taakeigenaar, bestaande event-keys en auto-resolve. Huidige bestaande opvolgroutes blijven ongewijzigd.

## Externe voorkeuren

De nieuwe lokale rehearsal bewaart onafhankelijk de keuze voor nieuw aanbod en een wekelijks aanbodoverzicht. Beide staan standaard uit, zonder stilzwijgende opt-in bij registratie of goedkeuring. Eigen account en actuele geverifieerde CRM-koppeling worden door de server bepaald. Opslag is append-only en gecontroleerd op accountrevisie en voorkeurversie. Na wijziging van accountrevisie worden oudere voorkeuren niet automatisch hergebruikt. Dit is een conservatieve voorlopige keuze; beoordeel met de eigenaar of opnieuw kiezen na een herbeoordeling wenselijk is. Geen localStorage als bron van waarheid.

Optionele UI achter VITE_CONNECT_EMAIL_PREFERENCES_ENABLED (default off) en een afzonderlijk server-side preferenceDb-port. Geen concrete live databaseverbinding of mailtransport. Scherm meldt dat verzending niet actief is. Bestaande magic links en noodzakelijke account-/beveiligingsberichten vallen niet onder deze voorkeuren.

## Leveringscontract — nog te implementeren en goedkeuren

- Alleen plannen voor actuele goedgekeurde accounts met geldige contactkoppeling, expliciete keuze en gecontroleerde e-mail. Opnieuw toetsen direct vóór verzending, inclusief huidige ontvangersselectie, verkoperstoestemming, exclusiviteit, publicatieversie, portaal-kill-switch en eventuele NDA. Geen bulkexport van CRM-adressen.
- Nieuw aanbod: unieke sleutel per account, publicatie en eerste externe vrijgave; niet opnieuw sturen bij iedere redactionele revisie of herpublicatie. Uitzondering voor wezenlijk nieuw aanbod alleen na afzonderlijk beleid.
- Weekoverzicht: unieke sleutel per account en lokale kalenderweek (Europe/Amsterdam). Exacte verzenddag/tijd nog niet gekozen. Een overzicht bevat uitsluitend op dat moment toegankelijke proposities; niets verzenden bij leeg aanbod.
- Afzonderlijke bewuste keuze voor beide frequenties; dezelfde propositie kan dan in het overzicht terugkomen, maar nooit twee identieke event-mails. Geen titel, adres, prijs, brochure, foto, NDA-document of token in e-mail als informatie niet expliciet voor het kanaal is vrijgegeven. Standaard generieke uitnodiging naar de inlogpagina, geen publieke dataroom-link of bijlage.
- Uitschrijven moet daadwerkelijk eenvoudig en ook bij een ingetrokken account mogelijk zijn; suppressielijst en hercontrole vóór dispatch, bounce- en complaint-afhandeling, privacygrondslag, bewaartermijnen, verzendprovider, idempotency bij retry en onzekere uitkomst eerst realiseren en beoordelen. Een eerdere opt-in is geen bewijs dat een mail is afgeleverd. Geen retry die blind een mogelijk geaccepteerde mail opnieuw verzendt.

Geen verzender, periodieke job, bulkmail, echte ontvangers of betaald product geconfigureerd. Nieuwe SQL- en HTTP/React-tests zijn toegevoegd, maar resultaten moeten nog worden bevestigd.

## Mailvoorbereiding: lokale dry-run

De nieuwe preview_offer_mail_key gebruikt de bestaande actuele accountcontrole, expliciete voorkeur en de strikte V1 detail- of lijstfunctie. Geen mailadressen, objectdetails, dispatch, outbox of scheduler in de uitvoer. De sleutel is stabiel per account/publicatie voor nieuw aanbod en per account/lokale week voor het weekoverzicht. Een toekomstige producer moet uitsluitend werkelijk nieuwe externe vrijgaven aanbieden; de preview detecteert zelf geen eerste vrijgave en slaat geen verzendhistorie op. De huidige conservatieve regel vereist ook een geaccepteerde toepasselijke NDA voor aanbodmail. Een generieke uitnodiging vóór object-NDA is niet inbegrepen. SQL-regressies voor default-off, NDA, herhaalde preview, afwijkende identiteit, uitschakelen van voorkeuren en opschorting; CI nog te bevestigen.

Voor interne opvolging is de bestaande migratie 20260818032222_notification_engine_foundation.sql gelezen: unieke (user_id, occurrence_key) op notification_events, unieke (notification_event_id, subscription_id) op deliveries. Gebruik bij een toekomstige koppeling die bestaande uniqueness en het bestaande gebruikersbrede lees-/afhandelmodel; niet een nieuw intern eventregister. Accountreview: voorgestelde sleutel connect:account_review:<accountId>:<revision> per bevoegde interne reviewer, pas nadat registratiebewijs gereed is. Reacties met gekoppelde taak blijven onder de bestaande taakpolicy vallen; geen extra push-event voor hetzelfde werk. Werkelijke eigenaar/reviewer, eventtype-allowlist en auto-resolve blijven te valideren tegen actuele engine. Geen nieuwe CRM-notificatie daadwerkelijk gecreëerd.

Uitschrijving via ingelogde voorkeuren is voorbereid. Uitschrijving zonder actuele portaaltoegang, suppressie en echte dispatch blijven releasevoorwaarden voor e-mail. Als die niet veilig gerealiseerd zijn, blijft de aanbodmailfunctie bij eerste livegang uit; de kern van het besloten platform mag niet afhankelijk worden van een ongecontroleerde verzender.


## Fresh V1 interne aansluiting

De nieuwe sync_account_review_notifications projecteert alleen een actueel registratieakkoord naar het bestaande CRM notification_events, per expliciet geconfigureerde CRM-admin en accountrevisie. Geen namen, mailadressen of akkoordtekst in de melding. Herhaling maakt geen extra melding; beoordeling, correctie, ingetrokken versie of de kill-switch sluit verouderde meldingen. De bestaande taakprojectie blijft leidend voor commerciële reacties en mandaatopvolging. Een aparte beperkte workerpoort en rollbacktest gebruiken de echte notification-engine-foundation-migratie. Er is geen scheduler, push of werkelijke ontvanger geactiveerd. Externe aanbodmail blijft technisch default-off: uitsluitend een verse providercheck en preview-sleutel; geen verzender. Voor livegang moet de eigenaar expliciet beslissen over aanbodmail, provider, uitschrijving en dispatch of uitgestelde activering. Dit is geen stilzwijgende schrapping uit V1.
