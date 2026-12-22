-- 仕様書 v2.0 12-4：ホームと週の目標
-- 今週の課題（期限が今週の、一度きりの課題）を、届いた分すべて終えた週は、
-- 週の目標の達成と同じく、ごほうびのガチャを1回引ける。両方達成しても1週1回

-- ===== 週の行に「今週の課題を全部終えた」時刻 =====
alter table public.weekly_progress add column assignments_done_at timestamptz;
comment on column public.weekly_progress.assignments_done_at is
  '今週の課題（期限が今週の、一度きりの課題）を、届いた分すべて終えた時刻。週の目標と同じく、ごほうびのガチャ1回（両方でも1週1回）';

alter table public.weekly_progress drop constraint weekly_progress_reward_after_goal;
alter table public.weekly_progress add constraint weekly_progress_reward_after_goal
  check (reward_used_at is null or goal_achieved_at is not null or assignments_done_at is not null);

-- ===== 今週の課題の数と、終えた数 =====
-- 数えるのは、講師・運営が出した一度きりの課題（毎日・平日・毎週の出し直しと、くり返し配信のひな形は除く）で、
-- 期限（なければ配信日）がその週に入り、p_date までに届いていて、この生徒が相手のもの。終えたかは user_tasks の完了で見る
create function private.week_assignments(p_student_id uuid, p_club_id uuid, p_week_start date, p_date date)
returns table (total integer, done integer)
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer,
         count(*) filter (where exists (
           select 1 from public.user_tasks u
            where u.task_id = t.id and u.student_id = p_student_id and u.completed_at is not null
         ))::integer
    from public.tasks t
   where t.club_id = p_club_id
     and t.kind = 'assigned'
     and t.archived_at is null
     and t.recurrence = 'none'
     and t.repeat_weekdays is null
     and t.starts_on <= p_date
     and coalesce(t.due_on, t.starts_on) between p_week_start and p_week_start + 6
     and (t.target_grades is null
          or (select u.grade from public.users u where u.id = p_student_id) = any (t.target_grades))
     and (not exists (select 1 from public.task_recipients r where r.task_id = t.id)
          or exists (select 1 from public.task_recipients r where r.task_id = t.id and r.student_id = p_student_id))
$$;
revoke all on function private.week_assignments(uuid, uuid, date, date) from public, anon, authenticated;

-- ===== 判定：週の目標・今週の課題・同じ教科を週3日 =====
-- 返す形：
--   goal        … 週の目標を達成した（今週の課題でごほうびがもう出ていれば reward: false）
--   assignments … 今週の課題を全部終えた（total 件。ごほうびが新しく出たら reward: true）
--   subject_quest … 同じ教科を週3日
create or replace function private.evaluate_week(p_student_id uuid, p_club_id uuid, p_date date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_week date := private.week_start(p_date);
  v_row public.weekly_progress;
  v_days integer;
  v_best record;
  v_coins integer;
  v_asg record;
  v_rewarded boolean;
  v_out jsonb := '{}'::jsonb;
begin
  if p_club_id is null then
    return v_out;
  end if;
  v_row := private.ensure_week(p_student_id, p_club_id, v_week);
  -- ごほうびのガチャが、この週にもう出ているか
  v_rewarded := v_row.goal_achieved_at is not null or v_row.assignments_done_at is not null;

  -- 週の学習目標
  if v_row.goal_achieved_at is null then
    v_days := private.week_study_days(p_student_id, v_week);
    if v_days >= v_row.target_days then
      update public.weekly_progress set goal_achieved_at = now()
       where student_id = p_student_id and week_start = v_week and goal_achieved_at is null;
      v_out := v_out || jsonb_build_object('goal',
        jsonb_build_object('target_days', v_row.target_days, 'days', v_days)
        || case when v_rewarded then '{"reward": false}'::jsonb else '{}'::jsonb end);
      v_rewarded := true;
    end if;
  end if;

  -- 今週の課題を、届いた分すべて終えた
  if v_row.assignments_done_at is null then
    select a.total, a.done into v_asg from private.week_assignments(p_student_id, p_club_id, v_week, p_date) a;
    if v_asg.total > 0 and v_asg.done >= v_asg.total then
      update public.weekly_progress set assignments_done_at = now()
       where student_id = p_student_id and week_start = v_week and assignments_done_at is null;
      v_out := v_out || jsonb_build_object('assignments', jsonb_build_object('total', v_asg.total, 'reward', not v_rewarded));
      v_rewarded := true;
    end if;
  end if;

  -- 同じ教科を週3日
  if v_row.subject_quest_at is null then
    select s.subject, s.days into v_best from private.week_subject_days(p_student_id, v_week) s limit 1;
    if v_best.subject is not null and v_best.days >= 3 then
      v_coins := private.grant_coins(
        p_student_id, p_club_id, 10, 'weekly_quest', 'weekly_quest',
        md5(p_student_id::text || ':' || v_week::text || ':subject3')::uuid, p_date
      );
      update public.weekly_progress
         set subject_quest_subject = v_best.subject, subject_quest_coins = v_coins, subject_quest_at = now()
       where student_id = p_student_id and week_start = v_week and subject_quest_at is null;
      v_out := v_out || jsonb_build_object('subject_quest', jsonb_build_object('subject', v_best.subject, 'coins', v_coins));
    end if;
  end if;

  return v_out;
end;
$$;

-- ===== ごほうびのガチャ：週の目標か今週の課題のどちらかで1回 =====
create or replace function private.draw_gacha_reward_at(p_student_id uuid, p_at timestamptz, p_roll double precision, p_pick double precision)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_this date := private.week_start(private.jst_date(p_at));
  v_week date;
  v_result jsonb;
begin
  -- 同時に2回押されても1回にする
  perform pg_advisory_xact_lock(hashtext('weekly_reward:' || p_student_id::text));

  select w.week_start into v_week
    from public.weekly_progress w
   where w.student_id = p_student_id
     and w.week_start in (v_this, v_this - 7)
     and (w.goal_achieved_at is not null or w.assignments_done_at is not null)
     and w.reward_used_at is null
   order by w.week_start
   limit 1;
  if v_week is null then
    raise exception 'no_weekly_reward';
  end if;

  v_result := private.draw_gacha_core(p_student_id, p_at, p_roll, p_pick, false, v_week);
  update public.weekly_progress
     set reward_used_at = p_at, reward_draw_id = (v_result ->> 'draw_id')::uuid
   where student_id = p_student_id and week_start = v_week;
  return v_result || jsonb_build_object('reward_week', v_week);
end;
$$;

-- ===== 今週の様子：今週の課題の数と、ごほうびの出どころを足す =====
create or replace function public.my_week()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_today date := private.jst_today();
  v_week date := private.week_start(private.jst_today());
  v_row public.weekly_progress;
  v_pref smallint;
  v_target smallint;
  v_best record;
  v_reward_week date;
  v_club uuid;
  v_asg_total integer := 0;
  v_asg_done integer := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select u.weekly_target_days into v_pref from public.users u where u.id = v_uid;
  select * into v_row from public.weekly_progress w where w.student_id = v_uid and w.week_start = v_week;
  v_target := coalesce(v_row.target_days, v_pref, 5);
  select s.subject, s.days into v_best from private.week_subject_days(v_uid, v_week) s limit 1;

  select w.week_start into v_reward_week
    from public.weekly_progress w
   where w.student_id = v_uid and w.week_start in (v_week, v_week - 7)
     and (w.goal_achieved_at is not null or w.assignments_done_at is not null)
     and w.reward_used_at is null
   order by w.week_start limit 1;

  v_club := coalesce(v_row.club_id, private.my_usable_club_id());
  if v_club is not null then
    select a.total, a.done into v_asg_total, v_asg_done from private.week_assignments(v_uid, v_club, v_week, v_today) a;
  end if;

  return jsonb_build_object(
    'week_start', v_week,
    'today', v_today,
    'target_days', v_target,
    'next_target_days', coalesce(v_pref, 5),
    'study_dates', (
      select coalesce(jsonb_agg(da.activity_date order by da.activity_date), '[]'::jsonb)
        from public.daily_activity da
       where da.student_id = v_uid and da.activity_date between v_week and v_week + 6 and da.completed_count > 0
    ),
    'goal_achieved', v_row.goal_achieved_at is not null,
    'reward_available', v_reward_week is not null,
    'reward_week', v_reward_week,
    'reward_used', v_row.reward_used_at is not null,
    'assignments', jsonb_build_object(
      'total', v_asg_total,
      'done', v_asg_done,
      'achieved', v_row.assignments_done_at is not null
    ),
    'subject_quest', jsonb_build_object(
      'best_subject', v_best.subject,
      'best_days', coalesce(v_best.days, 0),
      'achieved', v_row.subject_quest_at is not null,
      'achieved_subject', v_row.subject_quest_subject,
      'coins', coalesce(v_row.subject_quest_coins, 0)
    )
  );
end;
$$;
