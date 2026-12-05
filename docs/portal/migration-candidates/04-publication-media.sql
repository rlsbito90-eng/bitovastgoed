-- REVIEW CANDIDATE 04 — private schema only; not a production migration.
-- No records, legal activation, runtime privileges or external storage configuration.
-- Extracted table definitions from reviewed rehearsal sources: publication-commands.sql, publication-media.sql, publication-brochure.sql, brochure-jobs.sql, media-source-cutover.sql, object-terms-configuration.sql.
-- Runtime immutability, actor verification and exact version scope remain release gates.
create table bito_portal_private.publication_drafts(
 publication_id uuid primary key references bito_portal_private.publications(id) on delete restrict,
 niveau text not null default 'besloten' check(niveau in ('openbaar','besloten','geselecteerd','vertrouwelijk')),
 inhoud jsonb not null default '{}' check(jsonb_typeof(inhoud)='object'),
 media_voorselectie jsonb check(media_voorselectie is null or (jsonb_typeof(media_voorselectie)='array' and jsonb_array_length(media_voorselectie) between 1 and 40)),
 voorwaarden jsonb,
 kenmerken jsonb not null default '{}' check(jsonb_typeof(kenmerken)='object'),
 toestemming_versie uuid,
 relaties uuid[] not null default '{}',
 accounts uuid[] not null default '{}'
);

create table bito_portal_private.publication_events(
 publication_id uuid not null references bito_portal_private.publications(id),
 revision integer not null,
 actie text not null check(actie in ('aanmaken','opslaan','opslaan_media','opslaan_kenmerken','publiceren','pauzeren','archiveren')),
 actor_id uuid not null references auth.users(id),
 occurred_at timestamptz not null default now(),
 primary key(publication_id,revision)
);

create table bito_portal_private.prepared_media(
 id uuid primary key default gen_random_uuid(),
 object_id uuid not null references public.objecten(id),
 bron text not null check(bron in ('foto','document')),
 bron_id uuid not null,
 media_type text not null check(media_type in ('foto','plattegrond','document')),
 mime text not null check(mime in ('image/jpeg','image/png','image/webp','application/pdf')),
 data bytea not null check(octet_length(data) between 1 and 20971520),
 digest bytea generated always as (sha256(data)) stored,
 active boolean not null default true,
 check((bron='foto' and media_type in ('foto','plattegrond')) or (bron='document' and media_type in ('document','plattegrond'))),
 check(media_type<>'foto' or mime<>'application/pdf'),
 check(bron<>'document' or mime='application/pdf')
);

create unique index prepared_media_current_source on bito_portal_private.prepared_media(object_id,bron,bron_id) where active;

create table bito_portal_private.media_drafts(
 publication_id uuid not null references bito_portal_private.publications(id),
 asset_id uuid not null references bito_portal_private.prepared_media(id),
 digest bytea not null,
 position integer not null check(position between 1 and 40),
 media_type text not null check(media_type in ('foto','plattegrond','document')),
 titel text not null check(length(trim(titel)) between 1 and 160),
 hoofdfoto boolean not null check(not hoofdfoto or media_type='foto'),
 primary key(publication_id,position), unique(publication_id,asset_id)
);

create unique index media_draft_cover on bito_portal_private.media_drafts(publication_id) where hoofdfoto;

create table bito_portal_private.media_releases(
 id uuid primary key default gen_random_uuid(),
 publication_id uuid not null, revision integer not null,
 asset_id uuid not null references bito_portal_private.prepared_media(id),
 digest bytea not null,
 position integer not null check(position between 1 and 40),
 media_type text not null check(media_type in ('foto','plattegrond','document')),
 titel text not null check(length(trim(titel)) between 1 and 160),
 hoofdfoto boolean not null check(not hoofdfoto or media_type='foto'),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision),
 unique(publication_id,revision,position),unique(publication_id,revision,asset_id)
);

create table bito_portal_private.released_brochures(
 publication_id uuid not null,revision integer not null,
 -- Explicit flat conjunction: pg_dump deparses BETWEEN into two comparisons.
 data bytea not null check(octet_length(data)>=5 and octet_length(data)<=20971520 and substring(data from 1 for 5)=convert_to('%PDF-','UTF8')),
 active boolean not null default true,
 primary key(publication_id,revision),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision)
);

create table bito_portal_private.brochure_jobs(
 publication_id uuid not null,revision integer not null,
 status text not null default 'wachtrij' check(status in ('wachtrij','bezig','gereed','mislukt','vervallen')),
 attempts integer not null default 0 check(attempts between 0 and 3),
 next_attempt timestamptz not null default now(),
 lease_token uuid,lease_until timestamptz,
 primary key(publication_id,revision),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision),
 check((status='bezig' and lease_token is not null and lease_until is not null) or (status<>'bezig' and lease_token is null and lease_until is null))
);

create table bito_portal_private.prepared_media_source_bindings(
 asset_id uuid primary key references bito_portal_private.prepared_media(id),
 source_path text not null, source_kind text not null check(source_kind in ('foto','plattegrond','document')),
 source_bytes bigint not null check(source_bytes between 1 and 20971520),source_version timestamptz not null,
 prepared_digest bytea not null check(octet_length(prepared_digest)=32)
);

create table bito_portal_private.object_terms_configs(
 publication_id uuid primary key references bito_portal_private.publications(id),
 revision integer not null check(revision>0),
 selection jsonb not null,
 sources jsonb not null,
 nda_text text check(nda_text is null or length(trim(nda_text)) between 1 and 12000),
 fee_text text check(fee_text is null or length(trim(fee_text)) between 1 and 12000),
 fee_bps integer check(fee_bps between 1 and 10000),
 fee_actions text[] not null,
 edited_by uuid not null references auth.users(id),
 edited_at timestamptz not null default now(),
 check((fee_text is null)=(fee_bps is null)),
 check((fee_text is null and cardinality(fee_actions)=0) or (fee_text is not null and 'bod'=any(fee_actions)))
);

create table bito_portal_private.object_terms_config_reviews(
 id uuid primary key default gen_random_uuid(),
 publication_id uuid not null references bito_portal_private.publications(id),
 config_revision integer not null,
 snapshot jsonb not null,
 reviewer text not null check(length(trim(reviewer)) between 1 and 200),
 reference text not null check(length(trim(reference)) between 1 and 500),
 recorded_by uuid not null references auth.users(id),
 recorded_at timestamptz not null default now(),
 unique(publication_id,config_revision)
);

create table bito_portal_private.object_terms_config_pins(
 publication_id uuid not null,revision integer not null,
 review_id uuid not null references bito_portal_private.object_terms_config_reviews(id),
 primary key(publication_id,revision),
 foreign key(publication_id,revision) references bito_portal_private.terms_release_pins(publication_id,revision)
);

create table bito_portal_private.object_fee_metadata(
 terms_id uuid primary key references bito_portal_private.terms_versions(id),
 basis_points integer not null check(basis_points between 1 and 10000)
);

alter table bito_portal_private.publication_drafts enable row level security;
revoke all on bito_portal_private.publication_drafts from public,anon,authenticated,service_role;
alter table bito_portal_private.publication_events enable row level security;
revoke all on bito_portal_private.publication_events from public,anon,authenticated,service_role;
alter table bito_portal_private.prepared_media enable row level security;
revoke all on bito_portal_private.prepared_media from public,anon,authenticated,service_role;
alter table bito_portal_private.media_drafts enable row level security;
revoke all on bito_portal_private.media_drafts from public,anon,authenticated,service_role;
alter table bito_portal_private.media_releases enable row level security;
revoke all on bito_portal_private.media_releases from public,anon,authenticated,service_role;
alter table bito_portal_private.released_brochures enable row level security;
revoke all on bito_portal_private.released_brochures from public,anon,authenticated,service_role;
alter table bito_portal_private.brochure_jobs enable row level security;
revoke all on bito_portal_private.brochure_jobs from public,anon,authenticated,service_role;
alter table bito_portal_private.prepared_media_source_bindings enable row level security;
revoke all on bito_portal_private.prepared_media_source_bindings from public,anon,authenticated,service_role;
alter table bito_portal_private.object_terms_configs enable row level security;
revoke all on bito_portal_private.object_terms_configs from public,anon,authenticated,service_role;
alter table bito_portal_private.object_terms_config_reviews enable row level security;
revoke all on bito_portal_private.object_terms_config_reviews from public,anon,authenticated,service_role;
alter table bito_portal_private.object_terms_config_pins enable row level security;
revoke all on bito_portal_private.object_terms_config_pins from public,anon,authenticated,service_role;
alter table bito_portal_private.object_fee_metadata enable row level security;
revoke all on bito_portal_private.object_fee_metadata from public,anon,authenticated,service_role;
