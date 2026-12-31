-- 仕様書 v2.0 12-4：今週の課題を全部終えた週も、ごほうびのガチャ1回（週の目標と合わせて1週1回）
begin;
select plan(26);

-- e1 講師、e3・e4・e5 生徒（中2）、e6 生徒（中1）
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'e1@example.test'), ('00000000-0000-0000-0000-0000000000e3', 'e3@example.test'),
  ('00000000-0000-0000-0000-0000000000e4', 'e4@example.test'), ('00000000-0000-0000-0000-0000000000e5', 'e5@example.test'),
  ('00000000-0000-0000-0000-0000000000e6', 'e6@example.test');
insert into public.users (id, role, display_name, grade) values
  ('00000000-0000-0000-0000-0000000000e1', 'club_admin', '［講師名］', null),
  ('00000000-0000-0000-0000-0000000000e3', 'student', '生徒A', 8),
  ('00000000-0000-0000-0000-0000000000e4', 'student', '生徒B', 8),
  ('00000000-0000-0000-0000-0000000000e5', 'student', '生徒C', 8),
  ('00000000-0000-0000-0000-0000000000e6', 'student', '生徒D', 7);
insert into public.clubs (id, name, org_type) values ('11111111-1111-1111-1111-1111111111e1', '［教室名］', 'classroom');
insert into public.club_members (club_id, user_id, member_role, status) values
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e1', 'teacher', 'approved'),
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e3', 'student', 'approved'),
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e4', 'student', 'approved'),
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e5', 'student', 'approved'),
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e6', 'student', 'approved');

select is(has_function_privilege('authenticated', 'private.week_assignments(uuid,uuid,date,date)', 'execute'), false,
  '今週の課題を数える関数は、画面から呼べない');

-- 過去の決まった週で確かめる（2026-11-02 月 〜 11-08 日、判定は 11-04 水）
-- 数えるもの：a1（期限 11-04）、a2（期限 11-08）
-- 数えないもの：b 中1だけ、c 毎日、d 期限が来週、e 届くのが 11-05、f 終えた課題、g 生徒Bだけ、h くり返し配信のひな形
insert into public.tasks (id, club_id, kind, title, subject, starts_on, due_on, recurrence, target_grades, created_by_role, archived_at, repeat_weekdays, repeat_due_days) values
  ('22222222-2222-2222-2222-2222222222a1', '11111111-1111-1111-1111-1111111111e1', 'assigned', '漢字ドリル p.12', '国語', '2026-11-02', '2026-11-04', 'none', null, 'teacher', null, null, null),
  ('22222222-2222-2222-2222-2222222222a2', '11111111-1111-1111-1111-1111111111e1', 'assigned', '計算ドリル', '数学', '2026-11-03', '2026-11-08', 'none', null, 'teacher', null, null, null),
  ('22222222-2222-2222-2222-2222222222b1', '11111111-1111-1111-1111-1111111111e1', 'assigned', '中1の課題', '英語', '2026-11-02', '2026-11-06', 'none', array[7]::smallint[], 'teacher', null, null, null),
  ('22222222-2222-2222-2222-2222222222c1', '11111111-1111-1111-1111-1111111111e1', 'assigned', '毎日の音読', '国語', '2026-11-02', '2026-11-08', 'daily', null, 'teacher', null, null, null),
  ('22222222-2222-2222-2222-2222222222d1', '11111111-1111-1111-1111-1111111111e1', 'assigned', '来週の課題', '理科', '2026-11-03', '2026-11-10', 'none', null, 'teacher', null, null, null),
  ('22222222-2222-2222-2222-2222222222e1', '11111111-1111-1111-1111-1111111111e1', 'assigned', 'まだ届かない', '社会', '2026-11-05', '2026-11-07', 'none', null, 'teacher', null, null, null),
  ('22222222-2222-2222-2222-2222222222f1', '11111111-1111-1111-1111-1111111111e1', 'assigned', '終えた課題', '社会', '2026-11-02', '2026-11-06', 'none', null, 'teacher', now(), null, null),
  ('22222222-2222-2222-2222-2222222222f2', '11111111-1111-1111-1111-1111111111e1', 'assigned', '生徒Bだけ', '理科', '2026-11-02', '2026-11-06', 'none', null, 'teacher', null, null, null),
  ('22222222-2222-2222-2222-2222222222f3', '11111111-1111-1111-1111-1111111111e1', 'assigned', 'ひな形', '数学', '2026-11-02', '2026-11-30', 'none', null, 'teacher', null, array[3]::smallint[], 6::smallint);
insert into public.task_recipients (task_id, student_id, club_id) values
  ('22222222-2222-2222-2222-2222222222f2', '00000000-0000-0000-0000-0000000000e4', '11111111-1111-1111-1111-1111111111e1');

select is((select row(total, done)::text from private.week_assignments('00000000-0000-0000-0000-0000000000e3', '11111111-1111-1111-1111-1111111111e1', '2026-11-02', '2026-11-04')),
  '(2,0)', '今週の課題は、期限が今週の一度きりの課題で、届いていて自分が相手のものだけ（2件）');
select is((select total from private.week_assignments('00000000-0000-0000-0000-0000000000e4', '11111111-1111-1111-1111-1111111111e1', '2026-11-02', '2026-11-04')),
  3, '相手を選んだ課題は、選ばれた生徒だけに数える');
select is((select total from private.week_assignments('00000000-0000-0000-0000-0000000000e6', '11111111-1111-1111-1111-1111111111e1', '2026-11-02', '2026-11-04')),
  3, '学年を選んだ課題は、その学年の生徒だけに数える');
select is((select total from private.week_assignments('00000000-0000-0000-0000-0000000000e3', '11111111-1111-1111-1111-1111111111e1', '2026-11-02', '2026-11-05')),
  3, '配信日が来た課題は、その日から数に入る');

------------------------------------------------------------------------------
-- 生徒A：1件目だけでは、まだ。2件目で今週の課題を達成し、ごほうびが出る
------------------------------------------------------------------------------
insert into public.user_tasks (task_id, student_id, club_id, is_free, task_date, completed_at) values
  ('22222222-2222-2222-2222-2222222222a1', '00000000-0000-0000-0000-0000000000e3', '11111111-1111-1111-1111-1111111111e1', false, '2026-11-03', '2026-11-03 18:00+09'),
  ('22222222-2222-2222-2222-2222222222a2', '00000000-0000-0000-0000-0000000000e3', '11111111-1111-1111-1111-1111111111e1', false, '2026-11-03', null);
select is(private.evaluate_week('00000000-0000-0000-0000-0000000000e3', '11111111-1111-1111-1111-1111111111e1', '2026-11-04'),
  '{}'::jsonb, '1件残っていれば、まだ達成しない');
select is((select row(total, done)::text from private.week_assignments('00000000-0000-0000-0000-0000000000e3', '11111111-1111-1111-1111-1111111111e1', '2026-11-02', '2026-11-04')),
  '(2,1)', '終えた数は、完了した記録で数える');

update public.user_tasks set completed_at = '2026-11-04 18:00+09'
 where task_id = '22222222-2222-2222-2222-2222222222a2' and student_id = '00000000-0000-0000-0000-0000000000e3';
select is(private.evaluate_week('00000000-0000-0000-0000-0000000000e3', '11111111-1111-1111-1111-1111111111e1', '2026-11-04'),
  '{"assignments": {"total": 2, "reward": true}}'::jsonb, '2件とも終えて、今週の課題を達成。ごほうびが出る');
select isnt((select assignments_done_at from public.weekly_progress
              where student_id = '00000000-0000-0000-0000-0000000000e3' and week_start = '2026-11-02'), null,
  '達成した時刻が残る');
select is(private.evaluate_week('00000000-0000-0000-0000-0000000000e3', '11111111-1111-1111-1111-1111111111e1', '2026-11-05'),
  '{}'::jsonb, 'あとから課題が届いても、達成は取り消さず、二度は出さない');

-- そのあと週の目標も達成：ごほうびは増えない
update public.weekly_progress set target_days = 3
 where student_id = '00000000-0000-0000-0000-0000000000e3' and week_start = '2026-11-02';
insert into public.daily_activity (club_id, student_id, activity_date, completed_count) values
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e3', '2026-11-03', 1),
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e3', '2026-11-04', 1),
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e3', '2026-11-05', 1);
select is(private.evaluate_week('00000000-0000-0000-0000-0000000000e3', '11111111-1111-1111-1111-1111111111e1', '2026-11-05'),
  '{"goal": {"target_days": 3, "days": 3, "reward": false}}'::jsonb, '週の目標も達成。ごほうびはもう出ているので reward: false');

-- ごほうびのガチャは1回だけ
select is((private.draw_gacha_reward_at('00000000-0000-0000-0000-0000000000e3', '2026-11-05 19:00+09', 0.1, 0.0) ->> 'reward_week'),
  '2026-11-02', 'ごほうびのガチャを引ける');
select throws_ok($$select private.draw_gacha_reward_at('00000000-0000-0000-0000-0000000000e3', '2026-11-05 20:00+09', 0.1, 0.0)$$,
  'P0001', 'no_weekly_reward', '週の目標と今週の課題の両方を達成しても、ごほうびは1週1回');

------------------------------------------------------------------------------
-- 生徒B：週の目標を先に達成 → あとから今週の課題を終えても、ごほうびは増えない
------------------------------------------------------------------------------
update public.users set weekly_target_days = 3 where id = '00000000-0000-0000-0000-0000000000e4';
insert into public.daily_activity (club_id, student_id, activity_date, completed_count) values
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e4', '2026-11-02', 1),
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e4', '2026-11-03', 1),
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e4', '2026-11-04', 1);
select is(private.evaluate_week('00000000-0000-0000-0000-0000000000e4', '11111111-1111-1111-1111-1111111111e1', '2026-11-04'),
  '{"goal": {"target_days": 3, "days": 3}}'::jsonb, '週の目標が先：いつもどおりごほうびが出る');
insert into public.user_tasks (task_id, student_id, club_id, is_free, task_date, completed_at) values
  ('22222222-2222-2222-2222-2222222222a1', '00000000-0000-0000-0000-0000000000e4', '11111111-1111-1111-1111-1111111111e1', false, '2026-11-04', '2026-11-04 18:00+09'),
  ('22222222-2222-2222-2222-2222222222a2', '00000000-0000-0000-0000-0000000000e4', '11111111-1111-1111-1111-1111111111e1', false, '2026-11-04', '2026-11-04 18:10+09'),
  ('22222222-2222-2222-2222-2222222222f2', '00000000-0000-0000-0000-0000000000e4', '11111111-1111-1111-1111-1111111111e1', false, '2026-11-04', '2026-11-04 18:20+09');
select is(private.evaluate_week('00000000-0000-0000-0000-0000000000e4', '11111111-1111-1111-1111-1111111111e1', '2026-11-04'),
  '{"assignments": {"total": 3, "reward": false}}'::jsonb, 'あとから今週の課題を達成：ごほうびはもう出ているので reward: false');
select lives_ok($$select private.draw_gacha_reward_at('00000000-0000-0000-0000-0000000000e4', '2026-11-04 19:00+09', 0.1, 0.0)$$,
  '1回は引ける');
select throws_ok($$select private.draw_gacha_reward_at('00000000-0000-0000-0000-0000000000e4', '2026-11-04 19:10+09', 0.1, 0.0)$$,
  'P0001', 'no_weekly_reward', '2回目はない');

------------------------------------------------------------------------------
-- 生徒C：課題が0件の週は、今週の課題の達成にしない
------------------------------------------------------------------------------
select is(private.evaluate_week('00000000-0000-0000-0000-0000000000e5', '11111111-1111-1111-1111-1111111111e1', '2026-10-28'),
  '{}'::jsonb, '今週の課題がない週は、達成にしない');
select is((select assignments_done_at from public.weekly_progress
            where student_id = '00000000-0000-0000-0000-0000000000e5' and week_start = '2026-10-26'), null,
  '達成の時刻も入らない');

------------------------------------------------------------------------------
-- my_week：今週の課題の数と、ごほうび（今週）
------------------------------------------------------------------------------
insert into public.tasks (id, club_id, kind, title, subject, starts_on, due_on, recurrence, created_by_role) values
  ('22222222-2222-2222-2222-2222222222a9', '11111111-1111-1111-1111-1111111111e1', 'assigned', '今週の課題', '数学',
   private.jst_today(), private.week_start(private.jst_today()) + 6, 'none', 'teacher');
insert into public.user_tasks (task_id, student_id, club_id, is_free, task_date, completed_at) values
  ('22222222-2222-2222-2222-2222222222a9', '00000000-0000-0000-0000-0000000000e5', '11111111-1111-1111-1111-1111111111e1', false, private.jst_today(), null);

set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e5"}', true); end $$;
select is(public.my_week() -> 'assignments', '{"total": 1, "done": 0, "achieved": false}'::jsonb,
  '今週の課題：1件、まだ0件');
select is((public.my_week() ->> 'reward_available')::boolean, false, 'まだごほうびはない');
reset role;

update public.user_tasks set completed_at = now()
 where task_id = '22222222-2222-2222-2222-2222222222a9' and student_id = '00000000-0000-0000-0000-0000000000e5';
select is(private.evaluate_week('00000000-0000-0000-0000-0000000000e5', '11111111-1111-1111-1111-1111111111e1', private.jst_today()) -> 'assignments',
  '{"total": 1, "reward": true}'::jsonb, '今週の課題を終えて達成');

set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e5"}', true); end $$;
select is(public.my_week() -> 'assignments', '{"total": 1, "done": 1, "achieved": true}'::jsonb,
  '今週の課題：1件、終えた');
select is((public.my_week() ->> 'reward_available')::boolean, true, 'ごほうびのガチャが残っている');
select is((public.my_week() ->> 'goal_achieved')::boolean, false, '週の目標はまだ（別々に見られる）');
select lives_ok($$select public.draw_gacha_reward()$$, '今週の課題のごほうびで、ガチャを引ける');
reset role;

select * from finish();
rollback;
