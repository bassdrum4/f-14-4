-- F-14 community missions: service-only tables, gzip bytea, lightweight metadata.
create table public.f14_community_missions (
 id uuid primary key default gen_random_uuid(),
 title text not null check (char_length(title) between 1 and 60),
 description text not null check (char_length(description)<=240),
 author text not null check (char_length(author) between 2 and 12),
 publisher_hash text not null,
 network_day_hash text not null,
 content_hash text not null,
 payload bytea not null check (octet_length(payload) between 20 and 3072),
 created_at timestamptz not null default now(),
 rating_count integer not null default 0 check (rating_count>=0),
 rating_sum integer not null default 0 check (rating_sum>=0),
 unique(publisher_hash, content_hash)
);
create index f14_community_recent on public.f14_community_missions(created_at desc,id);
create index f14_community_top on public.f14_community_missions((case when rating_count=0 then 0::numeric else rating_sum::numeric/rating_count end) desc,rating_count desc,created_at desc);
create index f14_community_publish_quota on public.f14_community_missions(publisher_hash,created_at);
create index f14_community_network_quota on public.f14_community_missions(network_day_hash,created_at);
create table public.f14_community_ratings (
 mission_id uuid not null references public.f14_community_missions(id) on delete cascade,
 voter_hash text not null,
 stars smallint not null check (stars between 1 and 5),
 network_day_hash text not null,
 updated_at timestamptz not null default now(),
 primary key(mission_id,voter_hash)
);
create index f14_community_voter_quota on public.f14_community_ratings(voter_hash,updated_at);
create index f14_community_rating_network_quota on public.f14_community_ratings(network_day_hash,updated_at);
alter table public.f14_community_missions enable row level security;
alter table public.f14_community_ratings enable row level security;
revoke all on public.f14_community_missions, public.f14_community_ratings from public, anon, authenticated;
grant select,insert,update,delete on public.f14_community_missions,public.f14_community_ratings to service_role;

create function public.f14_community_publish(p_title text,p_description text,p_author text,p_publisher text,p_network text,p_hash text,p_payload bytea)
returns uuid language plpgsql security invoker set search_path='' as $$
declare result uuid;
begin
 perform pg_advisory_xact_lock(14001401);
 select id into result from public.f14_community_missions where publisher_hash=p_publisher and content_hash=p_hash;
 if result is not null then return result; end if;
 if (select count(*) from public.f14_community_missions where publisher_hash=p_publisher and created_at>now()-interval '24 hours')>=5
 or (select count(*) from public.f14_community_missions where network_day_hash=p_network and created_at>now()-interval '24 hours')>=40
 or (select count(*) from public.f14_community_missions where created_at>now()-interval '24 hours')>=150 then
  raise exception 'Daily publishing limit reached' using errcode='P0001';
 end if;
 insert into public.f14_community_missions(title,description,author,publisher_hash,network_day_hash,content_hash,payload)
 values(p_title,p_description,p_author,p_publisher,p_network,p_hash,p_payload) returning id into result;
 return result;
end $$;

create function public.f14_community_rate(p_id uuid,p_voter text,p_network text,p_stars smallint)
returns table(rating_count integer,rating_sum integer) language plpgsql security invoker set search_path='' as $$
declare previous smallint; c integer; s integer;
begin
 perform pg_advisory_xact_lock(14001402);
 select m.rating_count,m.rating_sum into c,s from public.f14_community_missions m where id=p_id for update;
 if not found then raise exception 'Mission not found' using errcode='P0002'; end if;
 select stars into previous from public.f14_community_ratings where mission_id=p_id and voter_hash=p_voter;
 if previous=p_stars then return query select c,s; return; end if;
 if (select count(*) from public.f14_community_ratings where voter_hash=p_voter and updated_at>now()-interval '24 hours')>=30
 or (select count(*) from public.f14_community_ratings where network_day_hash=p_network and updated_at>now()-interval '24 hours')>=300 then
  raise exception 'Daily rating limit reached' using errcode='P0001';
 end if;
 insert into public.f14_community_ratings(mission_id,voter_hash,network_day_hash,stars)
 values(p_id,p_voter,p_network,p_stars)
 on conflict(mission_id,voter_hash) do update set stars=excluded.stars,network_day_hash=excluded.network_day_hash,updated_at=now();
 update public.f14_community_missions m set rating_count=c+(case when previous is null then 1 else 0 end),rating_sum=s-coalesce(previous,0)+p_stars where id=p_id returning m.rating_count,m.rating_sum into c,s;
 return query select c,s;
end $$;

create function public.f14_community_list(p_sort text,p_page integer)
returns table(id uuid,title text,description text,author text,created_at timestamptz,rating_count integer,rating_sum integer)
language sql stable security invoker set search_path='' as $$
 select m.id,m.title,m.description,m.author,m.created_at,m.rating_count,m.rating_sum from public.f14_community_missions m
 order by case when p_sort='top' then case when m.rating_count=0 then 0::numeric else m.rating_sum::numeric/m.rating_count end else null end desc,
 case when p_sort='top' then m.rating_count else null end desc,m.created_at desc,m.id
 limit 21 offset greatest(0,least(p_page,99))*20
$$;
revoke all on function public.f14_community_publish(text,text,text,text,text,text,bytea), public.f14_community_rate(uuid,text,text,smallint),public.f14_community_list(text,integer) from public,anon,authenticated;
grant execute on function public.f14_community_publish(text,text,text,text,text,text,bytea),public.f14_community_rate(uuid,text,text,smallint),public.f14_community_list(text,integer) to service_role;