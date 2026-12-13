-- Candidate only. No backfill, no new roles, grants, or policies.
alter table public.relaties add column juridische_hoedanigheid text;
alter table public.relaties add constraint relaties_juridische_hoedanigheid_check
 check (juridische_hoedanigheid is null or juridische_hoedanigheid in ('onderneming','natuurlijk_persoon_zakelijk','consument'));
comment on column public.relaties.juridische_hoedanigheid is 'Gebruikelijke, door CRM-gebruiker gekozen juridische hoedanigheid. Voorstel per transactie; geen bewijs van bevoegdheid of consumentenstatus.';
