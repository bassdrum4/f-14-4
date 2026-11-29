alter table public.f14_community_missions drop constraint f14_community_missions_author_check;
alter table public.f14_community_missions add constraint f14_community_missions_author_check check(char_length(author) between 1 and 64);
alter table public.f14_community_missions add column author_user uuid references public.profiles(id) on delete set null;
create table public.f14_bored_settings (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 gamestate jsonb not null check(jsonb_typeof(gamestate)='object' and octet_length(gamestate::text)<=8000),
 updated_at timestamptz not null default now()
);
alter table public.f14_bored_settings enable row level security;
revoke all on public.f14_bored_settings from public,anon,authenticated;
grant select,insert,update,delete on public.f14_bored_settings to service_role;
create function public.f14_account_settings(p_user uuid,p_state jsonb default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if p_state is not null then
 insert into public.f14_bored_settings(user_id,gamestate) values(p_user,p_state) on conflict(user_id) do update set gamestate=excluded.gamestate,updated_at=now();
 return p_state;
 end if;
 select gamestate into result from public.f14_bored_settings where user_id=p_user;
 return result;
end $$;
create function public.f14_account_publish(p_user uuid,p_title text,p_description text,p_publisher text,p_network text,p_hash text,p_payload bytea) returns uuid language plpgsql security invoker set search_path='' as $$
declare result uuid; name text;
begin
 select handle into name from public.profiles where id=p_user;
 if name is null then raise exception 'Set your Bored display name first' using errcode='P0001'; end if;
 result:=public.f14_community_publish(p_title,p_description,name,p_publisher,p_network,p_hash,p_payload);
 update public.f14_community_missions set author_user=p_user where id=result and publisher_hash=p_publisher;
 return result;
end $$;
create function public.f14_account_mission_list(p_sort text,p_page integer)
returns table(id uuid,title text,description text,author text,verified boolean,created_at timestamptz,rating_count integer,rating_sum integer)
language sql stable security invoker set search_path='' as $$
 select m.id,m.title,m.description,coalesce(p.handle,m.author),p.id is not null,m.created_at,m.rating_count,m.rating_sum from public.f14_community_missions m left join public.profiles p on p.id=m.author_user
 order by case when p_sort='top' then case when m.rating_count=0 then 0::numeric else m.rating_sum::numeric/m.rating_count end else null end desc,
 case when p_sort='top' then m.rating_count else null end desc,m.created_at desc,m.id
 limit 21 offset greatest(0,least(p_page,99))*20
$$;
revoke all on function public.f14_account_settings(uuid,jsonb),public.f14_account_publish(uuid,text,text,text,text,text,bytea),public.f14_account_mission_list(text,integer) from public,anon,authenticated;
grant execute on function public.f14_account_settings(uuid,jsonb),public.f14_account_publish(uuid,text,text,text,text,text,bytea),public.f14_account_mission_list(text,integer) to service_role;