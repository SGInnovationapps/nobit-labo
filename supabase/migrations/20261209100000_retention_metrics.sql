-- 継続率の計測（仕様書 v1.9 11章の開発順「A. 計測」）
--
-- 継続率が上がらない原因の仮説（開くきっかけが外から来ない・記録しても誰も見ていない・今日やることが決まっていない
-- ・報酬がアプリの中で閉じている・開くまでの手数が多い）を、施策を入れる前後で確かめるための数字を出す。
--
-- 1. metric_interventions：施策を入れた日の記録（運営だけが書き、読む）
-- 2. retention_cohorts()：登録週ごとの継続（1・2・4・8週目に1日以上学習した生徒の数）
-- 3. weekly_open_metrics()：週ごとの「開いた日」「開いて学習した日」「開いただけの日」と、起動から最初の記録までの時間
-- 4. intervention_effects()：施策の前後14日の、生徒1人あたりの週の学習日数
--
-- 学習記録（daily_activity）とアプリ起動記録（app_opens）は分けたまま読む。開いただけの日は学習に数えない。
-- どれも運営だけが使う。クラブ管理者と生徒は読めない（クラブ管理者に見せる範囲は保護者同意のとおり変えない）。
-- 生徒の数は、クラブに生徒として登録したことのある人（承認済みと退会。承認待ち・却下は数えない）。
-- 退会した生徒も「続かなかった生徒」として分母に残す。週は月曜〜日曜（JST）。

------------------------------------------------------------------------------
-- 1. 施策を入れた日の記録
------------------------------------------------------------------------------

create table public.metric_interventions (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete restrict,
  started_on date not null,
  hypothesis smallint check (hypothesis is null or hypothesis between 1 and 5),
  title text not null check (char_length(btrim(title)) between 1 and 40),
  note text check (note is null or char_length(btrim(note)) between 1 and 200),
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table public.metric_interventions is
  '継続率の施策を入れた日の記録（例：講師の課題を毎日出す、Web Push を始めた）。運営だけが書き、読む。前後の比較に使う。';
comment on column public.metric_interventions.hypothesis is
  '確かめる仮説（仕様書 v1.9 11章）。1 開くきっかけ／2 誰も見ていない／3 やることが決まっていない／4 報酬が閉じている／5 開くまでの手数。null はその他';
create index metric_interventions_club_idx on public.metric_interventions (club_id, started_on desc);

alter table public.metric_interventions enable row level security;
create policy metric_interventions_select on public.metric_interventions for select to authenticated
  using ((select private.is_operator()));
revoke all on public.metric_interventions from anon, authenticated;
grant select on public.metric_interventions to authenticated;

-- 施策を記録する。p_club_ids が null なら全クラブに1行ずつ入れる。入れた行数を返す
create function public.add_metric_intervention(
  p_club_ids uuid[],
  p_started_on date,
  p_hypothesis smallint,
  p_title text,
  p_note text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_count integer;
begin
  if not private.is_operator() then
    raise exception 'forbidden';
  end if;
  if p_started_on is null then
    raise exception 'invalid_date';
  end if;
  if p_started_on > private.jst_today() + 60 or p_started_on < private.jst_today() - 365 then
    raise exception 'out_of_range';
  end if;
  if char_length(v_title) not between 1 and 40 then
    raise exception 'invalid_title';
  end if;
  if v_note is not null and char_length(v_note) > 200 then
    raise exception 'invalid_note';
  end if;
  if p_hypothesis is not null and p_hypothesis not between 1 and 5 then
    raise exception 'invalid_hypothesis';
  end if;

  insert into public.metric_interventions (club_id, started_on, hypothesis, title, note, created_by)
  select c.id, p_started_on, p_hypothesis, v_title, v_note, (select auth.uid())
  from public.clubs c
  where p_club_ids is null or c.id = any (p_club_ids);
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'no_club';
  end if;
  return v_count;
end;
$$;

create function public.remove_metric_intervention(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_operator() then
    raise exception 'forbidden';
  end if;
  delete from public.metric_interventions where id = p_id;
end;
$$;

------------------------------------------------------------------------------
-- 計測の対象になる生徒（クラブに生徒として登録した日と、その週の月曜）
------------------------------------------------------------------------------

create function private.metric_students(p_club_id uuid)
returns table (club_id uuid, student_id uuid, joined_on date, cohort_week date)
language sql
stable
security definer
set search_path = ''
as $$
  select cm.club_id, cm.user_id, private.jst_date(cm.created_at),
    date_trunc('week', private.jst_date(cm.created_at)::timestamp)::date
  from public.club_members cm
  join public.users u on u.id = cm.user_id and u.role = 'student'
  where cm.member_role = 'student'
    and cm.status in ('approved', 'left')
    and (p_club_id is null or cm.club_id = p_club_id)
$$;
revoke all on function private.metric_students(uuid) from public, anon, authenticated;

------------------------------------------------------------------------------
-- 2. 登録週ごとの継続
------------------------------------------------------------------------------

-- 「登録した週から数えて N 週目に1日以上学習した生徒の数」を、登録週ごとに返す。
-- N 週目がまだ終わっていない登録週は、その列を null にする（途中の週で割合を出さない）。
-- p_club_id が null なら全クラブをまとめる。
create function private.retention_cohorts(p_club_id uuid default null, p_weeks integer default 12)
returns table (
  cohort_week date,
  students integer,
  week1 integer,
  week2 integer,
  week4 integer,
  week8 integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_this_week date := date_trunc('week', private.jst_today()::timestamp)::date;
begin
  return query
  with s as (
    select * from private.metric_students(p_club_id) ms
    where ms.cohort_week >= v_this_week - 7 * (greatest(least(coalesce(p_weeks, 12), 52), 1) - 1)
  ), learned as (
    -- 生徒ごとに、学習した週（登録週から数えて何週目か。1 始まり）
    select distinct s.student_id, s.cohort_week,
      ((a.activity_date - s.cohort_week) / 7 + 1) as nth
    from s
    join public.daily_activity a
      on a.student_id = s.student_id and a.club_id = s.club_id and a.activity_date >= s.cohort_week
  )
  select s.cohort_week,
    count(distinct s.student_id)::integer,
    case when s.cohort_week + 7 * 1 <= v_this_week then count(distinct l.student_id) filter (where l.nth = 1)::integer end,
    case when s.cohort_week + 7 * 2 <= v_this_week then count(distinct l.student_id) filter (where l.nth = 2)::integer end,
    case when s.cohort_week + 7 * 4 <= v_this_week then count(distinct l.student_id) filter (where l.nth = 4)::integer end,
    case when s.cohort_week + 7 * 8 <= v_this_week then count(distinct l.student_id) filter (where l.nth = 8)::integer end
  from s
  left join learned l on l.student_id = s.student_id and l.cohort_week = s.cohort_week
  group by s.cohort_week
  order by s.cohort_week desc;
end;
$$;

-- 運営だけが画面から呼ぶ入口（SQL Editor からは private.retention_cohorts を直接呼べる）
create function public.retention_cohorts(p_club_id uuid default null, p_weeks integer default 12)
returns table (
  cohort_week date,
  students integer,
  week1 integer,
  week2 integer,
  week4 integer,
  week8 integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_operator() then
    raise exception 'forbidden';
  end if;
  return query select * from private.retention_cohorts(p_club_id, p_weeks);
end;
$$;

------------------------------------------------------------------------------
-- 3. 開いた日と学習した日（仮説5：開くまでの手数）
------------------------------------------------------------------------------

-- 週ごとに、生徒が開いた日の数（人×日）、そのうち学習した日、開いただけの日、
-- 起動からその日の最初の記録（タスク完了・教科タグ・タイマーの終了）までの分数の中央値を返す。
-- 今週は途中までの数字。
create function private.weekly_open_metrics(p_club_id uuid default null, p_weeks integer default 8)
returns table (
  week_start date,
  students_opened integer,
  open_days integer,
  study_days integer,
  open_only_days integer,
  median_minutes_to_record numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_this_week date := date_trunc('week', private.jst_today()::timestamp)::date;
  v_from date := v_this_week - 7 * (greatest(least(coalesce(p_weeks, 8), 26), 1) - 1);
begin
  return query
  with s as (
    select distinct ms.club_id, ms.student_id from private.metric_students(p_club_id) ms
  ), o as (
    select ao.club_id, ao.student_id, ao.opened_on, ao.first_opened_at
    from public.app_opens ao
    join s on s.student_id = ao.student_id and s.club_id = ao.club_id
    where ao.opened_on >= v_from
  ), firsts as (
    select o.student_id, o.opened_on, o.first_opened_at,
      exists (
        select 1 from public.daily_activity a
        where a.student_id = o.student_id and a.club_id = o.club_id and a.activity_date = o.opened_on
      ) as studied,
      least(
        (select min(ut.completed_at) from public.user_tasks ut
          where ut.student_id = o.student_id and ut.club_id = o.club_id and ut.completed_at is not null
            and private.jst_date(ut.completed_at) = o.opened_on),
        (select min(sr.ended_at) from public.study_records sr
          where sr.student_id = o.student_id and sr.club_id = o.club_id and sr.record_date = o.opened_on)
      ) as first_record_at
    from o
  )
  select w.week_start,
    count(distinct f.student_id)::integer,
    count(f.opened_on)::integer,
    count(f.opened_on) filter (where f.studied)::integer,
    count(f.opened_on) filter (where not f.studied)::integer,
    round((percentile_cont(0.5) within group (
      order by extract(epoch from (f.first_record_at - f.first_opened_at)) / 60
    ) filter (where f.first_record_at >= f.first_opened_at))::numeric, 1)
  from generate_series(0, (v_this_week - v_from) / 7) as n
  cross join lateral (select v_from + 7 * n as week_start) w
  left join firsts f on f.opened_on between w.week_start and w.week_start + 6
  group by w.week_start
  order by w.week_start desc;
end;
$$;

-- 運営だけが画面から呼ぶ入口（SQL Editor からは private.weekly_open_metrics を直接呼べる）
create function public.weekly_open_metrics(p_club_id uuid default null, p_weeks integer default 8)
returns table (
  week_start date,
  students_opened integer,
  open_days integer,
  study_days integer,
  open_only_days integer,
  median_minutes_to_record numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_operator() then
    raise exception 'forbidden';
  end if;
  return query select * from private.weekly_open_metrics(p_club_id, p_weeks);
end;
$$;

------------------------------------------------------------------------------
-- 4. 施策の前後
------------------------------------------------------------------------------

-- 施策ごとに、入れた日の前14日と、入れた日から14日（今日まで）の、
-- 生徒1人あたりの週の学習日数を返す。生徒は、その期間の初めにはクラブにいた生徒（登録日が期間の初日以前）。
-- 入れた日から7日たっていない施策は、after を null にする（数日だけで比べない）。
create function private.intervention_effects(p_club_id uuid default null)
returns table (
  id uuid,
  club_id uuid,
  started_on date,
  hypothesis smallint,
  title text,
  note text,
  before_students integer,
  before_days_per_week numeric,
  after_students integer,
  after_days_per_week numeric,
  after_days integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.jst_today();
begin
  return query
  with i as (
    select mi.*, least(v_today - mi.started_on, 14) as span
    from public.metric_interventions mi
    where p_club_id is null or mi.club_id = p_club_id
  )
  select i.id, i.club_id, i.started_on, i.hypothesis, i.title, i.note,
    bs.n,
    case when bs.n > 0 then round(bs.days::numeric / bs.n / 2, 1) end,
    case when i.span >= 7 then af.n end,
    case when i.span >= 7 and af.n > 0 then round(af.days::numeric / af.n / (i.span / 7.0), 1) end,
    greatest(i.span, 0)::integer
  from i
  cross join lateral (
    select count(*)::integer as n,
      coalesce(sum((select count(*) from public.daily_activity a
        where a.student_id = m.student_id and a.club_id = m.club_id
          and a.activity_date between i.started_on - 14 and i.started_on - 1)), 0) as days
    from private.metric_students(i.club_id) m
    where m.joined_on <= i.started_on - 14
  ) bs
  cross join lateral (
    select count(*)::integer as n,
      coalesce(sum((select count(*) from public.daily_activity a
        where a.student_id = m.student_id and a.club_id = m.club_id
          and a.activity_date between i.started_on and i.started_on + i.span - 1)), 0) as days
    from private.metric_students(i.club_id) m
    where m.joined_on <= i.started_on
  ) af
  order by i.started_on desc, i.created_at desc;
end;
$$;

-- 運営だけが画面から呼ぶ入口（SQL Editor からは private.intervention_effects を直接呼べる）
create function public.intervention_effects(p_club_id uuid default null)
returns table (
  id uuid,
  club_id uuid,
  started_on date,
  hypothesis smallint,
  title text,
  note text,
  before_students integer,
  before_days_per_week numeric,
  after_students integer,
  after_days_per_week numeric,
  after_days integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_operator() then
    raise exception 'forbidden';
  end if;
  return query select * from private.intervention_effects(p_club_id);
end;
$$;

revoke all on function private.retention_cohorts(uuid, integer) from public, anon, authenticated;
revoke all on function private.weekly_open_metrics(uuid, integer) from public, anon, authenticated;
revoke all on function private.intervention_effects(uuid) from public, anon, authenticated;
revoke all on function public.add_metric_intervention(uuid[], date, smallint, text, text) from public, anon, authenticated;
revoke all on function public.remove_metric_intervention(uuid) from public, anon, authenticated;
revoke all on function public.retention_cohorts(uuid, integer) from public, anon, authenticated;
revoke all on function public.weekly_open_metrics(uuid, integer) from public, anon, authenticated;
revoke all on function public.intervention_effects(uuid) from public, anon, authenticated;
grant execute on function public.add_metric_intervention(uuid[], date, smallint, text, text) to authenticated;
grant execute on function public.remove_metric_intervention(uuid) to authenticated;
grant execute on function public.retention_cohorts(uuid, integer) to authenticated;
grant execute on function public.weekly_open_metrics(uuid, integer) to authenticated;
grant execute on function public.intervention_effects(uuid) to authenticated;

-- daily_activity を生徒・日付で引く索引は unique (student_id, activity_date) がある。
-- user_tasks の完了時刻を生徒ごとに引く索引を足す（起動から最初の記録までの時間）
create index if not exists user_tasks_student_completed_idx on public.user_tasks (student_id, completed_at) where completed_at is not null;
