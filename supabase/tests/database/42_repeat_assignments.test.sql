-- 仕様書 v2.0 12-3：予約配信とくり返し配信
begin;
select plan(33);

-- d1 講師（教室P）、d3・d4 生徒（教室P）、d7 講師（教室Q）
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'd1@example.test'), ('00000000-0000-0000-0000-0000000000d3', 'd3@example.test'),
  ('00000000-0000-0000-0000-0000000000d4', 'd4@example.test'), ('00000000-0000-0000-0000-0000000000d7', 'd7@example.test');
insert into public.users (id, role, display_name, grade) values
  ('00000000-0000-0000-0000-0000000000d1', 'club_admin', '［講師名］', null),
  ('00000000-0000-0000-0000-0000000000d3', 'student', '生徒A', 8),
  ('00000000-0000-0000-0000-0000000000d4', 'student', '生徒B', 8),
  ('00000000-0000-0000-0000-0000000000d7', 'club_admin', '［講師名］Q', null);
insert into public.clubs (id, name, org_type) values
  ('11111111-1111-1111-1111-1111111111d1', '［教室名］P', 'classroom'),
  ('11111111-1111-1111-1111-1111111111d7', '［教室名］Q', 'classroom');
insert into public.club_members (club_id, user_id, member_role, status) values
  ('11111111-1111-1111-1111-1111111111d1', '00000000-0000-0000-0000-0000000000d1', 'teacher', 'approved'),
  ('11111111-1111-1111-1111-1111111111d1', '00000000-0000-0000-0000-0000000000d3', 'student', 'approved'),
  ('11111111-1111-1111-1111-1111111111d1', '00000000-0000-0000-0000-0000000000d4', 'student', 'approved'),
  ('11111111-1111-1111-1111-1111111111d7', '00000000-0000-0000-0000-0000000000d7', 'teacher', 'approved');

create temp table ids (k text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create temp table k (k text primary key, v text) on commit drop;
grant all on k to authenticated;
-- 今日の曜日（ISO）と、それ以外の曜日
insert into k values ('dow', extract(isodow from private.jst_today())::text),
                     ('other', (extract(isodow from private.jst_today())::int % 7 + 1)::text);

select is(has_function_privilege('authenticated', 'private.run_repeat_assignments(date,uuid)', 'execute'), false,
  'その日の分を作る本体は、画面から呼べない');

-- ===== 入力の確かめ =====
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1"}', true); end $$;
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111d1', 'x', '数学', p_starts_on => private.jst_today() - 1, p_due_on => private.jst_today())$$,
  '22023', 'invalid_starts_on', '配信日は今日より前にできない');
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111d1', 'x', '数学', p_recurrence => 'daily', p_repeat_weekdays => array[1]::smallint[], p_repeat_due_days => 6::smallint)$$,
  '22023', 'invalid_repeat', '毎日のくり返しと、くり返し配信は一緒にできない');
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111d1', 'x', '数学', p_repeat_weekdays => array[1]::smallint[], p_repeat_due_days => 14::smallint)$$,
  '22023', 'invalid_repeat', '期限は出した日から13日後まで');
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111d1', 'x', '数学', p_repeat_weekdays => array[8]::smallint[], p_repeat_due_days => 6::smallint)$$,
  '22023', 'invalid_repeat', '曜日は1〜7');
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111d1', 'x', '数学', p_repeat_weekdays => array[1]::smallint[])$$,
  '22023', 'invalid_repeat', 'くり返し配信には期限の日数がいる');
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111d1', 'x', '数学', p_starts_on => private.jst_today() + 3, p_repeat_weekdays => array[1]::smallint[], p_repeat_due_days => 6::smallint, p_repeat_until => private.jst_today() + 1)$$,
  '22023', 'invalid_repeat', '終える日は始める日より前にできない');
select throws_ok($$select public.create_assignment('11111111-1111-1111-1111-1111111111d1', 'x', '数学', p_due_on => private.jst_today(), p_repeat_due_days => 6::smallint)$$,
  '22023', 'invalid_repeat', '曜日のないくり返しの値は受け付けない');

-- ===== くり返し配信：今日が出す曜日なら、今日の分をすぐ作る =====
insert into ids values ('tpl', public.create_assignment('11111111-1111-1111-1111-1111111111d1', '週の計算ドリル', '数学',
  p_student_ids => array['00000000-0000-0000-0000-0000000000d3']::uuid[],
  p_repeat_weekdays => array[(select v::smallint from k where k = 'dow'), (select v::smallint from k where k = 'dow')], p_repeat_due_days => 6::smallint));
select is((select array_to_string(repeat_weekdays, ',') || ':' || repeat_due_days || ':' || coalesce(due_on::text, '-') from public.tasks where id = (select id from ids where k = 'tpl')),
  (select v from k where k = 'dow') || ':6:-', 'ひな形に曜日と期限の日数（終える日なし）');
insert into ids values ('w1', (select id from public.tasks where repeat_parent_id = (select id from ids where k = 'tpl')));
select is((select title from public.tasks where id = (select id from ids where k = 'w1')),
  '週の計算ドリル ' || to_char(private.jst_today(), 'FMMM/FMDD'), '今日の分は、題名に出した日を付ける');
select is((select due_on - starts_on from public.tasks where id = (select id from ids where k = 'w1')), 6, '期限は出した日から6日後');
select is((select count(*)::int from public.task_recipients where task_id = (select id from ids where k = 'w1')), 1, '出す相手（生徒を選んだ）を写す');

-- 一覧：ひな形と、ひな形から作った課題
select is((select c -> 'repeat_weekdays' from jsonb_array_elements(public.assignment_board('11111111-1111-1111-1111-1111111111d1') -> 'tasks') c where c ->> 'id' = (select id::text from ids where k = 'tpl')),
  to_jsonb(array[(select v::int from k where k = 'dow')]), '一覧にひな形の曜日');
select is((select c ->> 'repeat_parent_id' from jsonb_array_elements(public.assignment_board('11111111-1111-1111-1111-1111111111d1') -> 'tasks') c where c ->> 'id' = (select id::text from ids where k = 'w1')),
  (select id::text from ids where k = 'tpl'), '一覧に、どのひな形から作ったか');

-- 予約：配信日が先の課題
insert into ids values ('later', public.create_assignment('11111111-1111-1111-1111-1111111111d1', '期末の範囲表', '国語',
  p_starts_on => private.jst_today() + 2, p_due_on => private.jst_today() + 5));
-- 先に始めるくり返し配信（毎日の曜日すべて）
insert into ids values ('tpl_future', public.create_assignment('11111111-1111-1111-1111-1111111111d1', '毎日の音読', '国語',
  p_starts_on => private.jst_today() + 1, p_repeat_weekdays => array[1, 2, 3, 4, 5, 6, 7]::smallint[], p_repeat_due_days => 0::smallint,
  p_repeat_until => private.jst_today() + 3));
select is((select count(*)::int from public.tasks where repeat_parent_id = (select id from ids where k = 'tpl_future')), 0, '始める日より前は作らない');

-- ===== 生徒：ひな形と予約は届かず、今日の分だけ届く =====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d3"}', true); end $$;
select public.sync_today_tasks();
select is((select string_agg(t.title, ',' order by t.title) from public.user_tasks ut join public.tasks t on t.id = ut.task_id where ut.student_id = auth.uid()),
  '週の計算ドリル ' || to_char(private.jst_today(), 'FMMM/FMDD'), '生徒には今日の分だけ（ひな形・予約は届かない）');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d4"}', true); end $$;
select public.sync_today_tasks();
select is((select count(*)::int from public.user_tasks where student_id = auth.uid()), 0, '選ばれていない生徒には届かない');

-- ===== 日が進んだとき（定期処理） =====
reset role;
select is(private.run_repeat_assignments(private.jst_today()), 0, '同じ日に2回動いても、2つ目は作らない');
select is(private.run_repeat_assignments(private.jst_today() + 7), 1, '翌週の同じ曜日に、次の分を作る（先に始めるほうは終える日を過ぎている）');
select is((select count(*)::int from public.tasks where repeat_parent_id = (select id from ids where k = 'tpl')), 2, 'ひな形から2週分');
select is(private.run_repeat_assignments(private.jst_today() + 1), 1, '先に始めるくり返しは、始める日から作る');
select is((select starts_on - private.jst_today() from public.tasks where repeat_parent_id = (select id from ids where k = 'tpl_future')), 1, '始める日の分');
select is(private.run_repeat_assignments(private.jst_today() + 4), 0, '終える日を過ぎたら作らない（毎週の曜日でもない日）');
select is(private.run_repeat_assignments(private.jst_today() + 1, '11111111-1111-1111-1111-1111111111d7'), 0, '組織を指定したら、その組織の分だけ');

-- 予約した課題は配信日に届く
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d4"}', true); end $$;
reset role;
update public.tasks set starts_on = private.jst_today() where id = (select id from ids where k = 'later');
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d4"}', true); end $$;
select public.sync_today_tasks();
select is((select count(*)::int from public.user_tasks ut where ut.task_id = (select id from ids where k = 'later')), 1, '配信日になった予約の課題は届く');

-- ===== 終える・権限 =====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d7"}', true); end $$;
select throws_ok($$select public.sync_repeat_assignments('11111111-1111-1111-1111-1111111111d1')$$, '42501', 'forbidden', '別の教室の分は作れない');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1"}', true); end $$;
select is(public.sync_repeat_assignments('11111111-1111-1111-1111-1111111111d1'), 0, '講師が開いたときも、今日の分は1つだけ');
select lives_ok(format($$select public.end_assignment(%L)$$, (select id from ids where k = 'tpl')), 'ひな形を終える');
reset role;
select is(private.run_repeat_assignments(private.jst_today() + 14), 0, '終えたひな形からは作らない');
select is((select count(*)::int from public.tasks where repeat_parent_id = (select id from ids where k = 'tpl') and archived_at is null), 2,
  'ひな形を終えても、出した課題は残る');

-- ===== 問題を選んだクイズのくり返し：問題を写す =====
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1"}', true); end $$;
insert into k values ('q1', public.save_club_question('11111111-1111-1111-1111-1111111111d1', null, '英語', 'Unit 1', 'apple の意味は？', 'りんご', array['みかん', 'ぶどう', 'もも']));
insert into ids values ('tpl_quiz', public.create_assignment('11111111-1111-1111-1111-1111111111d1', '単語チェック', '英語',
  p_task_type => 'quiz', p_question_ids => array[(select v from k where k = 'q1')],
  p_repeat_weekdays => array[(select v::smallint from k where k = 'other')], p_repeat_due_days => 2::smallint));
select is((select count(*)::int from public.tasks where repeat_parent_id = (select id from ids where k = 'tpl_quiz')), 0, '今日が出す曜日でなければ、今日は作らない');
reset role;
select private.run_repeat_assignments(private.jst_today() + 1);
select is((select count(*)::int from public.task_questions q join public.tasks t on t.id = q.task_id where t.repeat_parent_id = (select id from ids where k = 'tpl_quiz')), 1,
  '問題を選んだクイズは、問題を写す');
select is((select task_type || ':' || recurrence from public.tasks where repeat_parent_id = (select id from ids where k = 'tpl_quiz')), 'quiz:none',
  '作った課題は、くり返さない1回の課題');

select * from finish();
rollback;
