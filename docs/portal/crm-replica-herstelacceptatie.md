# Connect V1 — lokale CRM-replica, autorisaties en herstel

Status: review-only; NO-GO productie. Datum 5 december 2026.
Beoordeelde kandidaat: df7cdb0ce7a9cf73dfb38c8f2f0bf9234eb48e94.
De gebruiker heeft de lokale proefuitvoer bevestigd via Terminal-screenshots.
Geen productie-exportbestanden, bedrijfsrijen, sessietokens, wachtwoorden of back-upbytes in GitHub.

## Bevestigde lokale resultaten

- Eenmalige gecombineerde schema-export van public/auth/storage en import in een netwerkloze PostgreSQL 17-container, zonder bronrecords.
- 153 bestaande tabellen (116 public, 27 auth, 10 storage).
- 26/29 oorspronkelijke catalogusgroepen exact gelijk; twee afwijkingen in fysieke kolomposities door historisch verwijderde kolommen, logische kolommen gelijk; één CHECK-afwijking (maturity_check op scenario_financing_facilities) na opnieuw parsen van de brondefinitie gelijk. De overige 277 CHECKs en 14 financieringschecks exact gelijk. Geen volledige providergelijkwaardigheid.
- Alle 26 bestaande reviewfragmenten geïnstalleerd in afzonderlijke lokale kandidaat; 46 private tabellen, 116 functies, 9 triggers. Bestaande gecontroleerde catalogus ongewijzigd; platform gesloten.
- Autorisatierepetitie V3 geslaagd: 21 CRM-transportrollen, exact 47 ingress-functierechten, geen directe tabelrechten/login; interne sessie positief/verlopen/verkeerde gebruiker/onbekend/ingetrokken; zeven gereproduceerde RLS-gaten gericht gecorrigeerd; bestaande policies behouden.
- Synthetische keten op echte gereconstrueerde CRM-structuur geslaagd: publicatie, registratie, goedkeuring, NDA/fee, interesse, bezichtiging, bod, opvolging, bewijs, stop/pauze/opschorting, native triggers, deduplicatie en biedingsaudit; geen bezorgrecords.
- Afzonderlijke netwerkloze herstelcluster: testketen vastgelegd, databasearchief hersteld naar nieuwe database binnen die cluster; alle gecontroleerde catalogusgroepen, ACL (inclusief schema/kolom/default ACL), records en sequences gelijk; herstelde transportmatrix opnieuw geslaagd; oude interne sessies ingetrokken; gesloten platform; oorspronkelijke kandidaat en basisreplica ongewijzigd; herstelcontainer verwijderd.
- De gebruiker heeft ook de uitvoer van candidate-recovery-evidence.json getoond. De onderstaande velden zijn getranscribeerd uit de screenshot en stemmen overeen met de eerder getoonde hersteluitvoer. Het oorspronkelijke JSON-bestand is niet ontvangen of cryptografisch geverifieerd; geen onafhankelijke server-side herhaling.

| Herstelbewijs (getoonde JSON) | Waarde |
|---|---|
| reviewedHead | df7cdb0ce7a9cf73dfb38c8f2f0bf9234eb48e94 |
| sourceCiRun | 47451518058 |
| syntheticChainCommittedInSeparateLocalCluster | true |
| backupRestorePassed | true |
| catalogAndAclMatch | true |
| rowAndSequenceMatch | true |
| checkedGroups | 39 |
| checkedRelationsAndSequences | 203 |
| crmIngressRoles | 21 |
| internalSessionsInvalidated | true |
| closedAfterRestore | true |
| sourceUnchanged | true |
| clusterGlobalsRestoreNotTested | true |
| externalAuthNotTested | true |
| providerStorageNotTested | true |
| releaseApproved | false |

Lokale herstelacceptatie is hiermee gedocumenteerd binnen deze afgebakende scope. Formele migraties en het productie-autorisatiepakket blijven afzonderlijke vrijgavevoorwaarden.

## Exacte beproefde correcties voor het latere autorisatiepakket F

Onderstaande SQL is uitsluitend een reviewreferentie van de lokaal geteste aanvullingen. Geen uitvoerbare productie- of automatische migratie. Niet los uitvoeren; vereist de volledig gereconcilieerde grant-, eigenaar-, membership- en functiematrix, de vooraf gecontroleerde rolidentiteiten, en een gesloten platform. De bestaande 26 fragmenten zijn hierdoor niet gewijzigd.

### Zeven uitvoerders: expliciete RLS-leesroute op user_roles

```sql
CREATE POLICY connect_rehearsal_internal_roles_read ON public.user_roles
FOR SELECT TO
  portal_ci_fresh_publication_executor,
  portal_ci_fresh_internal_history_executor,
  portal_ci_fresh_account_executor,
  portal_ci_fresh_legal_admin_executor,
  portal_ci_fresh_mandate_executor,
  portal_ci_fresh_mandate_task_executor,
  portal_ci_fresh_media_executor
USING (role IN ('admin'::public.app_role,'medewerker'::public.app_role));
```

Preflight: bestaande RLS aan, exact bekende beperkte SELECT-kolomrechten user_id/role, geen bestaande toepasselijke permissieve SELECT-policy voor de zeven rollen, geen login/membership/elevated rights. Lokale proef heeft vóór/na effectieve zichtbaarheid gecontroleerd. De interne uitvoerders zijn niet de transportlogins. Behoud alle bestaande policies. Geen RLS uitschakelen of BYPASSRLS toekennen. Productienamen en eigenaars dienen expliciet vastgesteld te worden.

### Interne sessiecontrole

De 26 fragmenten bevatten de interne sessiecontrole niet. De eerdere fysieke CI gebruikte hiervoor een afzonderlijke fixture. In de werkelijke Auth-replica heeft auth.sessions RLS zonder toepasselijke policy; een zelfstandige NOLOGIN-functie-eigenaar is nodig. De beproefde SQL:

```sql
CREATE ROLE portal_ci_fresh_crm_session_executor
NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB
NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA auth,bito_portal_private
TO portal_ci_fresh_crm_session_executor;
GRANT SELECT(id,user_id,not_after) ON auth.sessions
TO portal_ci_fresh_crm_session_executor;
CREATE POLICY connect_rehearsal_session_lookup ON auth.sessions
FOR SELECT TO portal_ci_fresh_crm_session_executor USING (true);
CREATE FUNCTION bito_portal_private.runtime_internal_session_exists(
  p_user uuid,p_session uuid
) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $session$
  SELECT EXISTS(
    SELECT 1 FROM auth.sessions s
    WHERE s.id=p_session AND s.user_id=p_user
      AND (s.not_after IS NULL OR s.not_after>now())
  )
$session$;
REVOKE ALL ON FUNCTION
  bito_portal_private.runtime_internal_session_exists(uuid,uuid)
FROM PUBLIC,anon,authenticated,service_role;
GRANT CREATE ON SCHEMA bito_portal_private
TO portal_ci_fresh_crm_session_executor;
ALTER FUNCTION bito_portal_private.runtime_internal_session_exists(uuid,uuid)
OWNER TO portal_ci_fresh_crm_session_executor;
ALTER FUNCTION bito_portal_private.runtime_internal_session_exists(uuid,uuid)
SECURITY DEFINER;
REVOKE CREATE ON SCHEMA bito_portal_private
FROM portal_ci_fresh_crm_session_executor;
GRANT EXECUTE ON FUNCTION
  bito_portal_private.runtime_internal_session_exists(uuid,uuid)
TO bito_portal_account_admin;
```

Dit is een bestaans-/vervalcontrole, geen zelfstandige JWT-authenticatie. Ingress moet eerst de geverifieerde identiteit en sessie-ID binden. De eigenaar krijgt alleen de drie genoemde kolommen, geen tabelbrede rechten, geen mutatierechten, geen login/membership en geen blijvend CREATE. Geen direct auth.sessions-recht voor de transportrol. Reconcile providerrestricties op DDL in auth afzonderlijk; lokale superuserrechten bewijzen niet dat de managed productieomgeving dezelfde DDL toestaat.

## Herhaalbaarheid en bewijs

Lokale SHA-256 van gebruikte scripts (niet van de gebruikersuitvoer):
- migratierepetitie: a3dc9515e4d3cdad2fd0fa3a393051d8f1da0955dacabfef6516da7076965b93
- autorisatierepetitie-v3: 862d8fe74619aca1a9b81205a4f67775511b0fd8b51bb5e4735a4d91a0e7e0d7
- investeerdersketen: f9b69f385138264145be5e27fab7c3056ca435295af97823d311854a5d831f3e
- herstelproef: ac241af2f30e5e611f4a388f06a9d23f70cae6d88a3bec8ee4338b04077cfa36
- SQL-ketenpayload: 3f516ee087f563c67c0feae5b23670ad8b5013b981148265f03c8f1a240dc1ff

## Nog open

- Formele migratiebestanden en volledig gereconcilieerd pakket F (inclusief bovenstaande twee correcties), exacte versie en bestaande CRM-drift herbeoordelen. Niet automatisch de CI-executorrollen promoveren.
- Externe Auth in afzonderlijke echte omgeving, geverifieerde JWT/session binding en intrekking, hosting en resterende zes CRM-praktijkchecks. De eerdere geblokkeerde credentialoverdracht wordt niet omzeild; tijdelijke testvensters uitsluitend via bevoegd beheer, geen geheimen in chat.
- Provideropslag, mediaworker en werkelijke documentverwerking; geen live worker of nieuwe betaalde dienst goedgekeurd.
- Formele juridische goedkeuring en daadwerkelijke productie-back-up, herstel van provideropslag/clusterrollen, terugvalplan en expliciete vrijgave. Lokale proef bevat geen echte klantgegevens en is geen herstelgarantie voor productie.
- De specifieke CI-databaseworkflow van de beoordeelde branch-head is niet bevestigd. De eerdere volledig groene CI-run 47451518058 en de lokale schema-/herstelproeven zijn verschillende bewijzen; niet als één actuele CI-goedkeuring presenteren.

Productievrijgave: NEE.
