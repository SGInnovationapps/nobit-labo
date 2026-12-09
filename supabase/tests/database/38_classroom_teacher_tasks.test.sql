-- 仕様書 v1.9 11章 B：学習教室と講師の課題（講師の役割・課題を出す・完了・見たよ・進捗・1日30コイン・RLS・同意 v4）
begin;
select plan(51);

-- e1 講師（教室E）、e2 管理者（教室E）、e3〜e5 生徒（教室E、中1・中1・中2）、e6 生徒（クラブF）、
-- e7 講師（教室G）、e8 運営、e9 管理者（クラブF）、ea 生徒（教室G）
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'e1@example.test'), ('00000000-0000-0000-0000-0000000000e2', 'e2@example.test'),
  ('00000000-0000-0000-0000-0000000000e3', 'e3@example.test'), ('00000000-0000-0000-0000-0000000000e4', 'e4@example.test'),
  ('00000000-0000-0000-0000-0000000000e5', 'e5@example.test'), ('00000000-0000-0000-0000-0000000000e6', 'e6@example.test'),
  ('00000000-0000-0000-0000-0000000000e7', 'e7@example.test'), ('00000000-0000-0000-0000-0000000000e8', 'e8@example.test'),
  ('00000000-0000-0000-0000-0000000000e9', 'e9@example.test'), ('00000000-0000-0000-0000-0000000000ea', 'ea@example.test');
insert into public.users (id, role, display_name, grade) values
  ('00000000-0000-0000-0000-0000000000e1', 'club_admin', '［講師名］', null),
  ('00000000-0000-0000-0000-0000000000e2', 'club_admin', '［管理者名］', null),
  ('00000000-0000-0000-0000-0000000000e3', 'student', '生徒A', 7),
  ('00000000-0000-0000-0000-0000000000e4', 'student', '生徒B', 7),
  ('00000000-0000-0000-0000-0000000000e5', 'student', '生徒C', 8),
  ('00000000-0000-0000-0000-0000000000e6', 'student', '生徒D', 8),
  ('00000000-0000-0000-0000-0000000000e7', 'club_admin', '［講師名］G', null),
  ('00000000-0000-0000-0000-0000000000e8', 'operator', '［運営］', null),
  ('00000000-0000-0000-0000-0000000000e9', 'club_admin', '［管理者名］F', null),
  ('00000000-0000-0000-0000-0000000000ea', 'student', '生徒E', 7);
insert into public.clubs (id, name, org_type) values
  ('11111111-1111-1111-1111-1111111111e1', '［教室名］E', 'classroom'),
  ('11111111-1111-1111-1111-1111111111f1', '［クラブ名］F', 'club'),
  ('11111111-1111-1111-1111-1111111111e7', '［教室名］G', 'classroom');

-- ===== 講師の役割 =====
select is((select org_type from public.clubs where id = '11111111-1111-1111-1111-1111111111f1'), 'club', '体操クラブの種類は club');
select throws_ok($$insert into public.club_members (club_id, user_id, member_role, status) values ('11111111-1111-1111-1111-1111111111f1', '00000000-0000-0000-0000-0000000000e9', 'teacher', 'approved')$$,
  '23514', 'teacher_needs_classroom', '講師は体操クラブには置けない');
select throws_ok($$insert into public.club_members (club_id, user_id, member_role, status) values ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e3', 'teacher', 'approved')$$,
  '23514', 'teacher_needs_staff_role', '生徒を講師にはできない');

insert into public.club_members (club_id, user_id, member_role, status) values
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e1', 'teacher', 'approved'),
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e2', 'club_admin', 'approved'),
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e3', 'student', 'approved'),
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e4', 'student', 'approved'),
  ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e5', 'student', 'approved'),
  ('11111111-1111-1111-1111-1111111111f1', '00000000-0000-0000-0000-0000000000e6', 'student', 'approved'),
  ('11111111-1111-1111-1111-1111111111f1', '00000000-0000-0000-0000-0000000000e9', 'club_admin', 'approved'),
  ('11111111-1111-1111-1111-1111111111e7', '00000000-0000-0000-0000-0000000000e7', 'teacher', 'approved'),
  ('11111111-1111-1111-1111-1111111111e7', '00000000-0000-0000-0000-0000000000ea', 'student', 'approved');

select lives_ok($$insert into public.club_members (club_id, user_id, member_role, status) values ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e2', 'teacher', 'approved')$$,
  '同じ教室で管理者と講師を兼ねられる');
select throws_ok($$insert into public.club_members (club_id, user_id, member_role, status) values ('11111111-1111-1111-1111-1111111111e7', '00000000-0000-0000-0000-0000000000e1', 'club_admin', 'approved')$$,
  '23505', 'other_club', '別の組織とは兼ねられない');
select throws_ok($$insert into public.club_members (club_id, user_id, member_role, status) values ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e1', 'teacher', 'approved')$$,
  '23505', null, '同じ役割の所属は1つ');
-- 兼務はここまでの確認だけ。以降は e2 を管理者だけに戻す
update public.club_members set status = 'left' where user_id = '00000000-0000-0000-0000-0000000000e2' and member_role = 'teacher';

-- 運営が出したくり返しの配信（教室E、全員）
insert into public.tasks (id, club_id, title, subject, recurrence, created_by, created_by_role) values
  ('22222222-2222-2222-2222-2222222222e0', '11111111-1111-1111-1111-1111111111e1', '運営の配信', '英語', 'daily', '00000000-0000-0000-0000-0000000000e8', 'operator');

-- ===== 課題を出す =====
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1"}', true); end $$;

create temp table ids (k text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
insert into ids values
  ('all', public.create_assignment('11111111-1111-1111-1111-1111111111e1', '連立方程式 p.12', '数学', E'大問2まで。\n途中式も書く', null, private.jst_today() + 2)),
  ('pick', public.create_assignment('11111111-1111-1111-1111-1111111111e1', 'Unit 5 単語', '英語', null, null, null, 'none', 20, null, array['00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000e5']::uuid[])),
  ('g8', public.create_assignment('11111111-1111-1111-1111-1111111111e1', '植物のつくり', '理科', null, null, null, 'none', null, array[8]::smallint[], null)),
  ('more', public.create_assignment('11111111-1111-1111-1111-1111111111e1', '計算ドリル', '数学', '  ', null, null));

select is((select reward_coins from public.tasks where id = (select id from ids where k = 'all')), 10, '講師の課題は10コイン');
select is((select created_by_role from public.tasks where id = (select id from ids where k = 'all')), 'teacher', '出した立場は teacher');
select is((select note from public.tasks where id = (select id from ids where k = 'more')), null, '空白だけのメモは入れない');
select is((select count(*)::int from public.task_recipients), 2, '選んだ生徒は2人');
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111e7', 'x', '数学')$$, '42501', 'forbidden', '別の教室には出せない');
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111e1', 'x', '数学', null, null, null, 'none', null, null, array['00000000-0000-0000-0000-0000000000e6']::uuid[])$$,
  '22023', 'invalid_recipient', 'ほかの組織の生徒は選べない');
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111e1', 'x', '数学', null, null, null, 'none', null, array[7]::smallint[], array['00000000-0000-0000-0000-0000000000e3']::uuid[])$$,
  '22023', 'invalid_recipient', '学年と生徒は同時に指定できない');
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111e1', 'x', '数学', repeat('あ', 1001))$$, '23514', null, 'メモは1,000字まで');
select throws_ok($$insert into public.tasks (club_id, title, subject) values ('11111111-1111-1111-1111-1111111111e1', 'x', '数学')$$, '42501', null, '講師は tasks に直接書けない');

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e2"}', true); end $$;
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111e1', 'x', '数学')$$, '42501', 'forbidden', '教室の管理者は課題を出さない');
select throws_ok($$select public.assignment_board('11111111-1111-1111-1111-1111111111e1')$$, '42501', 'forbidden', '教室の管理者は課題の進捗の表を使わない');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e3"}', true); end $$;
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111e1', 'x', '数学')$$, '42501', 'forbidden', '生徒は課題を出せない');

-- ===== 生徒への展開 =====
select is((public.sync_today_tasks() ->> 'created')::int, 4, '生徒A（中1・選ばれた）：運営の配信・全員・選ばれた課題・全員の2件目');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e4"}', true); end $$;
select is((public.sync_today_tasks() ->> 'created')::int, 3, '生徒B（中1・選ばれていない）は選んだ課題を受け取らない');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e5"}', true); end $$;
select is((public.sync_today_tasks() ->> 'created')::int, 5, '生徒C（中2・選ばれた）は中2の課題も受け取る');

-- ===== 完了と1日30コイン =====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e5"}', true); end $$;
create temp table done (n int, task_coins int) on commit drop;
grant all on done to authenticated;
insert into done
select row_number() over (order by t.created_at)::int,
       (public.complete_task(ut.id) ->> 'task_coins')::int
  from public.user_tasks ut join public.tasks t on t.id = ut.task_id
 order by t.created_at;
select is((select sum(task_coins)::int from done), 30, '5件完了しても、配信タスクのコインは1日30まで');
select is((select array_agg(task_coins order by n) from done), array[10, 10, 10, 0, 0], '4件目からはタスクのコインが付かない');
select is((select sum(amount)::int from public.coin_transactions where reason = 'task_complete'), 30, '台帳のタスクのコインも30');
select is((select count(*)::int from public.coin_transactions where reason = 'study_day'), 1, '学習した日の1コインは別に付く');

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e3"}', true); end $$;
select is((select count(*)::int from public.my_assignment_info() where assigned_by = '［講師名］'), 3, '生徒のホームに、出した講師の名前が出る');
select is((select i.assigned_by from public.my_assignment_info() i join public.user_tasks ut on ut.id = i.user_task_id join public.tasks t on t.id = ut.task_id where t.title = '運営の配信'), null, '運営の配信には講師の名前を出さない');
select is((select i.note from public.my_assignment_info() i join public.user_tasks ut on ut.id = i.user_task_id join public.tasks t on t.id = ut.task_id where t.title = '連立方程式 p.12'), E'大問2まで。\n途中式も書く', '課題のメモを読める');
select ok((public.complete_task((select ut.id from public.user_tasks ut join public.tasks t on t.id = ut.task_id where t.title = '連立方程式 p.12')) ->> 'task_coins')::int = 10, '生徒Aが課題を完了する');
select public.register_free_task('自分の課題', '国語');
select public.sync_today_tasks();
select public.complete_task((select ut.id from public.user_tasks ut where ut.is_free));
select public.record_study_tag('社会');

-- ===== 講師が読めるもの・読めないもの =====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1"}', true); end $$;
select is((select count(*)::int from public.user_tasks where completed_at is not null), 6, '講師は自教室の課題の完了を読める（生徒C 5件＋生徒A 1件）');
select is((select count(*)::int from public.user_tasks where is_free), 0, '講師は自由登録の行を読めない');
select is((select count(*)::int from public.tasks where kind = 'free'), 0, '講師は自由登録のタスクを読めない');
select is((select count(*)::int from public.coin_transactions), 0, '講師はコインを読めない');
select is((select count(*)::int from public.study_records), 0, '講師は教科の記録（内訳・内容）を読めない');
select is((select count(*)::int from public.daily_activity), 2, '講師は自教室の記録の帯を読める');
select is((select count(*)::int from public.users where role = 'student'), 3, '講師が読める生徒は自教室の3人');
select is((select count(*)::int from public.user_tasks where club_id <> '11111111-1111-1111-1111-1111111111e1'), 0, 'ほかの組織の行は読めない');

-- ===== 進捗の表と「見たよ」 =====
select is(jsonb_array_length(public.assignment_board('11111111-1111-1111-1111-1111111111e1') -> 'students'), 3, '進捗の表の生徒は3人');
select is((select count(*)::int from jsonb_array_elements(public.assignment_board('11111111-1111-1111-1111-1111111111e1') -> 'cells') c where c ->> 'completed_at' is not null), 6, '完了のマスは6つ');
select is(public.mark_assignments_seen(array(select id from public.user_tasks)), 6, '完了した6件に「見たよ」が付く（未完了には付かない）');
select is(public.mark_assignments_seen(array(select id from public.user_tasks)), 0, '2度目は付かない');
select throws_ok($$select public.assignment_board('11111111-1111-1111-1111-1111111111e7')$$, '42501', 'forbidden', '別の教室の進捗は見られない');

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e7"}', true); end $$;
select is(public.mark_assignments_seen(array['00000000-0000-0000-0000-000000000000']::uuid[] || (select array_agg(i.user_task_id) from public.my_assignment_info() i)), 0, '別の教室の講師は「見たよ」を付けられない');

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e3"}', true); end $$;
select is((select i.seen_by from public.my_assignment_info() i join public.user_tasks ut on ut.id = i.user_task_id join public.tasks t on t.id = ut.task_id where t.title = '連立方程式 p.12'), '［講師名］', '生徒のホームに「［講師名］が見た」が出る');

-- ===== 課題を終える =====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1"}', true); end $$;
select throws_ok($$select public.end_assignment('22222222-2222-2222-2222-2222222222e0')$$, '42501', 'forbidden', '講師は運営の配信を終えられない');
select lives_ok($$select public.end_assignment((select id from ids where k = 'more'))$$, '講師は自分の課題を終えられる');
reset role;
select is((select count(*)::int from public.user_tasks where task_id = (select id from ids where k = 'more') and completed_at is null), 0, '終えた課題の未完了の行は消える');
select is((select count(*)::int from public.user_tasks where task_id = (select id from ids where k = 'more') and completed_at is not null), 1, '終えた課題の完了は残る');

-- ===== 保護者同意 v4（学習教室） =====
select is((select max(version) from public.consent_scope_versions where org_type = 'classroom'), 4, '学習教室の同意の版は4');
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e4"}', true); end $$;
select lives_ok($$insert into public.parental_consents (club_id, student_id, scope_version) values ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e4', 4)$$, '教室の生徒は v4 に同意できる');
select throws_ok($$insert into public.parental_consents (club_id, student_id, scope_version) values ('11111111-1111-1111-1111-1111111111e1', '00000000-0000-0000-0000-0000000000e4', 3)$$, '42501', null, '教室の生徒は体操クラブの版には同意しない');

select * from finish();
rollback;
