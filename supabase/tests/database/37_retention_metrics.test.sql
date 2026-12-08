-- 継続率の計測：登録週ごとの継続・開いた日と学習した日・施策の記録と前後・運営だけが使える
begin;
select plan(28);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000071', 'g1@example.test'), ('00000000-0000-0000-0000-000000000072', 'g2@example.test'),
  ('00000000-0000-0000-0000-000000000073', 'g3@example.test'), ('00000000-0000-0000-0000-000000000074', 'g4@example.test'),
  ('00000000-0000-0000-0000-000000000075', 'g5@example.test'), ('00000000-0000-0000-0000-000000000076', 'g6@example.test'),
  ('00000000-0000-0000-0000-000000000078', 'g8@example.test'), ('00000000-0000-0000-0000-000000000079', 'g9@example.test');
insert into public.users (id, role, display_name, grade) values
  ('00000000-0000-0000-0000-000000000071', 'student', 'g1', 8), ('00000000-0000-0000-0000-000000000072', 'student', 'g2', 8),
  ('00000000-0000-0000-0000-000000000073', 'student', 'g3', 8), ('00000000-0000-0000-0000-000000000074', 'student', 'g4', 8),
  ('00000000-0000-0000-0000-000000000075', 'student', 'g5', 8), ('00000000-0000-0000-0000-000000000076', 'student', 'g6', 8),
  ('00000000-0000-0000-0000-000000000078', 'club_admin', '［管理者名］', null),
  ('00000000-0000-0000-0000-000000000079', 'operator', '［運営］', null);
insert into public.clubs (id, name) values
  ('11111111-1111-1111-1111-111111111171', '［クラブ名］G'),
  ('11111111-1111-1111-1111-111111111172', '［クラブ名］H');

-- 登録週 c：今週の月曜から9週前（1・2・4・8週目がすべて終わっている）
create temp table d as select date_trunc('week', private.jst_today()::timestamp)::date - 63 as c,
  date_trunc('week', private.jst_today()::timestamp)::date as w0;

-- g1〜g3 は c の週に承認済み、g5 は c の週に登録して退会、g4 は承認待ち（数えない）、g6 は今週の登録
insert into public.club_members (club_id, user_id, member_role, status, created_at)
select '11111111-1111-1111-1111-111111111171', u.id, 'student', s.status, (s.joined::timestamp + interval '12 hours') at time zone 'Asia/Tokyo'
from (values
  ('00000000-0000-0000-0000-000000000071'::uuid, 'approved', (select c from d)),
  ('00000000-0000-0000-0000-000000000072'::uuid, 'approved', (select c from d)),
  ('00000000-0000-0000-0000-000000000073'::uuid, 'approved', (select c from d)),
  ('00000000-0000-0000-0000-000000000074'::uuid, 'pending', (select c from d)),
  ('00000000-0000-0000-0000-000000000075'::uuid, 'left', (select c from d)),
  ('00000000-0000-0000-0000-000000000076'::uuid, 'approved', (select w0 from d))
) as s(id, status, joined)
join public.users u on u.id = s.id;
insert into public.club_members (club_id, user_id, member_role, status) values
  ('11111111-1111-1111-1111-111111111171', '00000000-0000-0000-0000-000000000078', 'club_admin', 'approved');

-- 学習した日：g1 は1・2・4・8週目、g2 は1週目だけ、g5 は2週目だけ、g4（承認待ち）は1週目
insert into public.daily_activity (club_id, student_id, activity_date, completed_count)
select '11111111-1111-1111-1111-111111111171', s.id, (select c from d) + s.off, 1
from (values
  ('00000000-0000-0000-0000-000000000071'::uuid, 1), ('00000000-0000-0000-0000-000000000071'::uuid, 8),
  ('00000000-0000-0000-0000-000000000071'::uuid, 22), ('00000000-0000-0000-0000-000000000071'::uuid, 50),
  ('00000000-0000-0000-0000-000000000072'::uuid, 3), ('00000000-0000-0000-0000-000000000075'::uuid, 10),
  ('00000000-0000-0000-0000-000000000074'::uuid, 2)
) as s(id, off);

-- 開いた日：g1 は c+1 の 10:00 に開いて 10:05 に教科タグ、g2 は c+2 に開いただけ
insert into public.app_opens (club_id, student_id, opened_on, first_opened_at) values
  ('11111111-1111-1111-1111-111111111171', '00000000-0000-0000-0000-000000000071', (select c from d) + 1, (((select c from d) + 1)::timestamp + interval '10 hours') at time zone 'Asia/Tokyo'),
  ('11111111-1111-1111-1111-111111111171', '00000000-0000-0000-0000-000000000072', (select c from d) + 2, (((select c from d) + 2)::timestamp + interval '10 hours') at time zone 'Asia/Tokyo');
insert into public.study_records (club_id, student_id, kind, subject, started_at, ended_at, record_date) values
  ('11111111-1111-1111-1111-111111111171', '00000000-0000-0000-0000-000000000071', 'tag', '数学',
   (((select c from d) + 1)::timestamp + interval '10 hours 5 minutes') at time zone 'Asia/Tokyo',
   (((select c from d) + 1)::timestamp + interval '10 hours 5 minutes') at time zone 'Asia/Tokyo', (select c from d) + 1);

-- ===== 生徒・クラブ管理者は使えない =====
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000071"}', true); end $$;
select throws_ok($$select * from public.retention_cohorts()$$, 'P0001', 'forbidden', '生徒は継続を読めない');
select throws_ok($$select * from public.weekly_open_metrics()$$, 'P0001', 'forbidden', '生徒は起動の数字を読めない');
select throws_ok($$select public.add_metric_intervention(null, current_date, null, 'x')$$, 'P0001', 'forbidden', '生徒は施策を記録できない');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000078"}', true); end $$;
select throws_ok($$select * from public.retention_cohorts('11111111-1111-1111-1111-111111111171')$$, 'P0001', 'forbidden', 'クラブ管理者も継続を読めない');
select throws_ok($$select * from public.intervention_effects('11111111-1111-1111-1111-111111111171')$$, 'P0001', 'forbidden', 'クラブ管理者は施策の前後を読めない');
select throws_ok($$insert into public.metric_interventions (club_id, started_on, title) values ('11111111-1111-1111-1111-111111111171', current_date, 'x')$$,
  '42501', null, '施策の表には直接書けない');

-- ===== 運営 =====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000079"}', true); end $$;
create temp table rc as select * from public.retention_cohorts('11111111-1111-1111-1111-111111111171');
create temp table om as select * from public.weekly_open_metrics('11111111-1111-1111-1111-111111111171', 10);
reset role;

select is((select students from rc where cohort_week = (select c from d)), 4, '登録週の生徒は承認済みと退会（承認待ちは数えない）');
select is((select week1 from rc where cohort_week = (select c from d)), 2, '1週目に学習した生徒');
select is((select week2 from rc where cohort_week = (select c from d)), 2, '2週目に学習した生徒（退会した生徒も数える）');
select is((select week4 from rc where cohort_week = (select c from d)), 1, '4週目に学習した生徒');
select is((select week8 from rc where cohort_week = (select c from d)), 1, '8週目に学習した生徒');
select is((select students from rc where cohort_week = (select w0 from d)), 1, '今週の登録週');
select ok((select week1 is null from rc where cohort_week = (select w0 from d)), 'まだ終わっていない週は null');
select is((select count(*)::integer from rc), 2, '生徒のいない登録週は出さない');

select is((select open_days from om where week_start = (select c from d)), 2, '開いた日（人×日）');
select is((select study_days from om where week_start = (select c from d)), 1, '開いて学習した日');
select is((select open_only_days from om where week_start = (select c from d)), 1, '開いただけの日（学習には数えない）');
select is((select median_minutes_to_record from om where week_start = (select c from d)), 5.0, '起動から最初の記録までの分（中央値）');
select is((select count(*)::integer from om), 10, '週は空でも行を出す');

-- 施策の記録
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000079"}', true); end $$;
select is(public.add_metric_intervention(null, private.jst_today(), 1::smallint, '公式LINE で声かけ'), 2, 'クラブを選ばなければ全クラブに記録する');
select throws_ok($$select public.add_metric_intervention(null, current_date, 9::smallint, 'x')$$, 'P0001', 'invalid_hypothesis', '仮説は1〜5');
select throws_ok($$select public.add_metric_intervention(null, current_date, null, '  ')$$, 'P0001', 'invalid_title', '名前は必須');
reset role;
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000079"}', true); end $$;
select is(public.add_metric_intervention(array['11111111-1111-1111-1111-111111111171']::uuid[],
  date_trunc('week', private.jst_today()::timestamp)::date - 49, 3::smallint, '今日の1問'), 1, 'クラブを選んで記録する');
create temp table ie as select * from public.intervention_effects('11111111-1111-1111-1111-111111111171');
reset role;

select is((select count(*)::integer from ie), 2, 'クラブの施策を新しい順に返す');
-- 前14日（1・2週目）：g1 2日・g2 1日・g5 1日 ÷ 4人 ÷ 2週 = 0.5
select is((select before_days_per_week from ie where title = '今日の1問'), 0.5, '施策の前の、1人あたりの週の学習日数');
-- 後14日（3・4週目）：g1 1日 ÷ 4人 ÷ 2週 = 0.125
select is((select after_days_per_week from ie where title = '今日の1問'), 0.1, '施策の後の、1人あたりの週の学習日数');
select ok((select after_days_per_week is null from ie where title = '公式LINE で声かけ'), '入れてから7日たっていない施策は、後を出さない');

-- 生徒は表を読めない（RLS）
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000078"}', true); end $$;
select is((select count(*)::integer from public.metric_interventions), 0, 'クラブ管理者には施策の表が見えない');
reset role;

select * from finish();
rollback;
