begin;
create table if not exists public.world_events(
 owner uuid references public.profiles on delete cascade,
 day date not null, kind text not null, delta integer not null,
 primary key(owner,kind,day)
);
create table if not exists public.world_goals(
 id uuid primary key default gen_random_uuid(), owner uuid not null references public.profiles on delete cascade,
 kind text not null, title text not null, starts date not null, due date not null, image text,
 ticks date[] not null default '{}'
);
create index if not exists world_private on public.world_goals(owner,starts);
alter table public.world_events enable row level security;
alter table public.world_goals enable row level security;
revoke all on public.world_events,public.world_goals from public,anon,authenticated;

create or replace function public.world_action(operation text,payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid();
 peer uuid:=coalesce((payload->>'peer')::uuid,me);
 utc_day date:=(now() at time zone 'UTC')::date;
 today date;
 target uuid:=(payload->>'id')::uuid;
 item text:=payload->>'kind';
 label text:=btrim(payload->>'title');
 pic text:=payload->>'image';
 deadline date:=(payload->>'due')::date;
 result jsonb;
 balance integer;
 prize integer:=0;
 cost integer:=0;
 weekend integer;
 prev date;
begin
 if me is null or not exists(select from public.profiles where id=me) then raise exception 'Complete your profile first.'; end if;
 select (now() at time zone coalesce((select timezone from public.habit_preferences where owner=me),'UTC'))::date into today;
 if operation='world' then
  if peer<>me and not public.is_chat_friend(peer) then raise exception 'Only friends can visit.'; end if;
  with days as (
   select distinct earned_on as d from public.xp_transactions where owner=peer and award='habit'
  ), series as (
   select d,d-(row_number() over(order by d))::int as run from days
  ), runs as (select count(*) as len from series group by run)
  select jsonb_build_object('name',p.display_name,'id',p.id,'days',(select count(*) from days),
   'best',coalesce((select max(len) from runs),0),
   'checks',(select count(*) from public.xp_transactions where owner=peer and award='habit'),
   'xp',(select coalesce(sum(points),0) from public.xp_transactions where owner=peer),
   'meals',(select count(*) from public.world_events where owner=peer and kind='food'),
   'crown',exists(select from public.world_events where owner=peer and kind='crown'),
   'scarf',exists(select from public.world_events where owner=peer and kind='scarf'))
  into result from public.profiles p where p.id=peer;
  return result;
 elsif operation='bonds' then
  with pals as (
   select id,display_name from public.profiles where public.is_chat_friend(id)
  ), mine as (
   select distinct earned_on d from public.xp_transactions where owner=me and award='habit' and earned_on<=today
  ), shared as (
   select distinct x.owner,d from mine join public.xp_transactions x on x.earned_on=d and x.award='habit' join pals p on p.id=x.owner
  ), numbered as (
   select owner,d,d-(row_number() over(partition by owner order by d))::int as run from shared
  ), streaks as (
   select owner,max(d) as last_day,count(*) as len from numbered group by owner,run
  )
  select jsonb_build_object('today',today,'done',exists(select from mine where d=today),
   'friends',coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,
   'best',coalesce(s.best,0),'days',coalesce(s.active,0),'done',coalesce(s.latest=today,false))
    order by s.active desc nulls last,p.display_name),'[]')) into result
  from pals p left join lateral (select max(len) best,max(len) filter(where last_day>=today-1) active,max(last_day) latest
   from streaks where owner=p.id) s on true;
  return result;
 elsif operation='memories' then
  prev:=date_trunc('month',coalesce(deadline,today)::timestamp)::date;
  select jsonb_build_object('month',prev,'today',today,
   'days',count(distinct i.day) filter(where i.amount>=h.target),
   'checks',count(*) filter(where i.amount>=h.target),
   'photos',coalesce(jsonb_agg(jsonb_build_object('habitId',h.id,'name',h.name,'day',i.day)
    order by i.day desc,h.name) filter(where i.proof is not null),'[]'))
   into result from public.habit_checkins i join public.habits h on h.id=i.habit
   join public.habit_categories c on c.id=h.category where c.owner=me and i.day>=prev and i.day<prev+interval '1 month';
  return result;
 elsif operation in ('goals','add','tick','remove') then
  if operation='add' then
   if item is null or item not in ('challenge','exam','letter','fitness','vision') or coalesce(length(label),0) not between 1 and 2000
    or (item<>'letter' and length(label)>120) then raise exception 'Enter a valid goal.'; end if;
   if item='challenge' then
    if coalesce((payload->>'length')::int,0) not in (30,60,90) then raise exception 'Choose a duration.'; end if;
    deadline:=today+(payload->>'length')::int-1;
   elsif item in ('exam','letter') then
    if deadline is null or deadline<=today then raise exception 'Pick a future date.'; end if;
   else deadline:=today;
   end if;
   if pic is not null and (item<>'vision' or length(pic)>600000 or pic !~ '^data:image/webp;base64,[A-Za-z0-9+/=]+$') then raise exception 'Choose a smaller WebP image.'; end if;
   insert into public.world_goals(owner,kind,title,starts,due,image) values(me,item,label,today,deadline,pic);
  elsif operation='tick' then
   update public.world_goals set ticks=array_append(ticks,today) where owner=me and id=target and kind='challenge'
    and today between starts and due and not today=any(ticks);
  elsif operation='remove' then
   delete from public.world_goals where owner=me and id=target;
  end if;
  select jsonb_build_object('today',today,'items',coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,
   'title',case when kind='letter' and due>today then null else title end,'starts',starts,'due',due,
   'image',image,'ticks',ticks) order by starts desc,due),'[]')) into result from public.world_goals where owner=me;
  return result;
 elsif operation in ('wallet','play') then
  perform pg_advisory_xact_lock(hashtextextended(me::text,16));
  select (select count(*)*5 from public.studio_visits where owner=me)
   +(select coalesce(sum(points),0)/10 from public.xp_transactions where owner=me)
   +(select coalesce(sum(delta),0) from public.world_events where owner=me) into balance;
  select count(distinct earned_on) into weekend from public.xp_transactions
   where owner=me and award='habit' and earned_on between date_trunc('week',utc_day::timestamp)::date+5 and utc_day;
  if operation='play' then
   case item
    when 'box' then prize:=2+floor(random()*7)::int;
    when 'spin' then cost:=5;prize:=(array[1,3,5,8,2,10])[1+floor(random()*6)::int];
    when 'food' then cost:=2;
    when 'crown' then cost:=15;
    when 'scarf' then cost:=8;
    when 'mission' then
     if weekend<2 then raise exception 'Complete both weekend days first.'; end if;
     prize:=15;
    else raise exception 'Unavailable item.';
   end case;
   if balance<cost then raise exception 'Earn more coins first.'; end if;
   if item in ('crown','scarf') and exists(select from public.world_events where owner=me and kind=item)
    then raise exception 'Already owned.'; end if;
   insert into public.world_events values(me,utc_day,item,prize-cost) on conflict do nothing;
   if not found then raise exception 'Already used today.'; end if;
   balance:=balance+prize-cost;
  end if;
  return jsonb_build_object('coins',greatest(0,balance),'prize',prize,'weekend',weekend,
   'used',coalesce((select jsonb_agg(kind) from public.world_events where owner=me and day=utc_day),'[]'));
 end if;
 raise exception 'Invalid operation.';
end $$;
revoke all on function public.world_action(text,jsonb) from public,anon;
grant execute on function public.world_action(text,jsonb) to authenticated;
commit;
