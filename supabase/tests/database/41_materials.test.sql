-- 仕様書 v2.0 12-2：PDF 教材の配信（棚への登録・Storage の権限・課題に添える・生徒が開く・進捗表の「開いた」）
begin;
select plan(39);

-- c1 講師（教室M）、c2 管理者（教室M）、c3・c4 生徒（教室M）、c7 講師（教室N）、c8 生徒（教室N）、c9 運営
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'c1@example.test'), ('00000000-0000-0000-0000-0000000000c2', 'c2@example.test'),
  ('00000000-0000-0000-0000-0000000000c3', 'c3@example.test'), ('00000000-0000-0000-0000-0000000000c4', 'c4@example.test'),
  ('00000000-0000-0000-0000-0000000000c7', 'c7@example.test'), ('00000000-0000-0000-0000-0000000000c8', 'c8@example.test'),
  ('00000000-0000-0000-0000-0000000000c9', 'c9@example.test');
insert into public.users (id, role, display_name, grade) values
  ('00000000-0000-0000-0000-0000000000c1', 'club_admin', '［講師名］', null),
  ('00000000-0000-0000-0000-0000000000c2', 'club_admin', '［管理者名］', null),
  ('00000000-0000-0000-0000-0000000000c3', 'student', '生徒A', 8),
  ('00000000-0000-0000-0000-0000000000c4', 'student', '生徒B', 8),
  ('00000000-0000-0000-0000-0000000000c7', 'club_admin', '［講師名］N', null),
  ('00000000-0000-0000-0000-0000000000c8', 'student', '生徒C', 8),
  ('00000000-0000-0000-0000-0000000000c9', 'operator', '運営', null);
insert into public.clubs (id, name, org_type) values
  ('11111111-1111-1111-1111-1111111111c1', '［教室名］M', 'classroom'),
  ('11111111-1111-1111-1111-1111111111c7', '［教室名］N', 'classroom');
insert into public.club_members (club_id, user_id, member_role, status) values
  ('11111111-1111-1111-1111-1111111111c1', '00000000-0000-0000-0000-0000000000c1', 'teacher', 'approved'),
  ('11111111-1111-1111-1111-1111111111c1', '00000000-0000-0000-0000-0000000000c2', 'club_admin', 'approved'),
  ('11111111-1111-1111-1111-1111111111c1', '00000000-0000-0000-0000-0000000000c3', 'student', 'approved'),
  ('11111111-1111-1111-1111-1111111111c1', '00000000-0000-0000-0000-0000000000c4', 'student', 'approved'),
  ('11111111-1111-1111-1111-1111111111c7', '00000000-0000-0000-0000-0000000000c7', 'teacher', 'approved'),
  ('11111111-1111-1111-1111-1111111111c7', '00000000-0000-0000-0000-0000000000c8', 'student', 'approved');

create temp table m (k text primary key, j jsonb) on commit drop;
grant all on m to authenticated;
create temp table ids (k text primary key, id uuid) on commit drop;
grant all on ids to authenticated;

select is((select public::text || ':' || file_size_limit || ':' || array_to_string(allowed_mime_types, ',') from storage.buckets where id = 'materials'),
  'false:10485760:application/pdf', '教材のバケットは非公開・10MB・PDF だけ');

-- ===== 講師が登録する =====
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1"}', true); end $$;
select throws_ok($$select public.create_material('11111111-1111-1111-1111-1111111111c1', '一次関数のまとめ', '数学', false, false)$$,
  '22023', 'rights_not_confirmed', '著作権の確認がないと登録できない');
select throws_ok($$select public.create_material('11111111-1111-1111-1111-1111111111c7', '一次関数のまとめ', '数学', false, true)$$,
  '42501', 'forbidden', '別の教室には登録できない');
select throws_ok($$select public.create_material(null, '全体の教材', '数学', false, true)$$,
  '42501', 'forbidden', '講師は全組織の教材を登録できない');
select throws_ok($$select public.create_material('11111111-1111-1111-1111-1111111111c1', '  ', '数学', false, true)$$,
  '22023', 'invalid_material', '名前のない教材は登録できない');
insert into m values ('a', public.create_material('11111111-1111-1111-1111-1111111111c1', ' 一次関数のまとめ ', '数学', null, true));
select is((m.j ->> 'path'), '11111111-1111-1111-1111-1111111111c1/' || (m.j ->> 'id') || '.pdf', '置き場所は「教室/教材.pdf」') from m where k = 'a';
select is((select title || ':' || allow_download::text from public.materials where id = (select (j ->> 'id')::uuid from m where k = 'a')),
  '一次関数のまとめ:false', 'ダウンロード・印刷の許可は初期値で不可');

select throws_ok(format($$select public.finish_material(%L)$$, (select j ->> 'id' from m where k = 'a')),
  '22023', 'file_missing', 'ファイルを上げる前は棚に出せない');

-- Storage：自分が作った、まだ上げていない置き場所にだけ上げられる
select lives_ok(format($$insert into storage.objects (bucket_id, name, owner, metadata) values ('materials', %L, auth.uid(), '{"size": 204800}')$$,
  (select j ->> 'path' from m where k = 'a')), '講師は登録した置き場所に上げられる');
select throws_ok($$insert into storage.objects (bucket_id, name, owner) values ('materials', '11111111-1111-1111-1111-1111111111c1/other.pdf', auth.uid())$$,
  '42501', null, '登録していない置き場所には上げられない');
select lives_ok(format($$select public.finish_material(%L)$$, (select j ->> 'id' from m where k = 'a')), '上げ終えたら棚に出す');
select is((select file_size from public.materials where id = (select (j ->> 'id')::uuid from m where k = 'a')), 204800, '大きさは Storage から写す');
select throws_ok(format($$insert into storage.objects (bucket_id, name, owner) values ('materials', %L || 'x', auth.uid())$$,
  (select j ->> 'path' from m where k = 'a')), '42501', null, '上げ終えた教材の置き場所の近くにも上げられない');
select is((select count(*)::int from storage.objects where bucket_id = 'materials'), 1, '講師は自教室の教材のファイルを読める');

-- 上げていない教材（棚に出ていない）
insert into m values ('draft', public.create_material('11111111-1111-1111-1111-1111111111c1', '下書き', null, false, true));

-- ===== 運営の教材（全組織で使える）=====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c9"}', true); end $$;
insert into m values ('common', public.create_material(null, 'ラボプリ 中2 数学 第3回', '数学', true, true));
select is((select j ->> 'path' from m where k = 'common'), 'common/' || (select j ->> 'id' from m where k = 'common') || '.pdf', '運営の教材は common に置く');
insert into storage.objects (bucket_id, name, owner, metadata) values ('materials', (select j ->> 'path' from m where k = 'common'), auth.uid(), '{"size": 1024}');
select public.finish_material((select (j ->> 'id')::uuid from m where k = 'common'));

-- ===== 読める人 =====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c7"}', true); end $$;
select is((select string_agg(title, ',' order by title) from public.materials), 'ラボプリ 中2 数学 第3回', '別の教室の講師は運営の教材だけ読める');
select is((select count(*)::int from storage.objects where bucket_id = 'materials' and name like '11111111-1111-1111-1111-1111111111c1/%'), 0,
  '別の教室の講師は教室Mのファイルを読めない');
select throws_ok(format($$select public.archive_material(%L)$$, (select j ->> 'id' from m where k = 'a')), '42501', 'forbidden', '別の教室の教材はしまえない');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c2"}', true); end $$;
select is((select count(*)::int from public.materials), 0, '教室の管理者は教材を読まない');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c3"}', true); end $$;
select is((select count(*)::int from public.materials), 0, '生徒は棚を読めない');
select is((select count(*)::int from storage.objects where bucket_id = 'materials'), 0, '課題が届く前は、生徒はファイルを読めない');

-- ===== 課題に添える =====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1"}', true); end $$;
select throws_ok(format($$select public.create_assignment('11111111-1111-1111-1111-1111111111c1', 'x', '数学', p_material_id => %L)$$,
  (select j ->> 'id' from m where k = 'draft')), '22023', 'invalid_material', '棚に出ていない教材は添えられない');
select lives_ok(format($$select public.update_material(%L, '一次関数のまとめ', '数学', true)$$, (select j ->> 'id' from m where k = 'a')),
  '講師はダウンロード・印刷を許可できる');
insert into ids values ('report', public.create_assignment('11111111-1111-1111-1111-1111111111c1', 'まとめを読む', '数学',
  p_student_ids => array['00000000-0000-0000-0000-0000000000c3']::uuid[], p_material_id => (select (j ->> 'id')::uuid from m where k = 'a')));
insert into ids values ('common_task', public.create_assignment('11111111-1111-1111-1111-1111111111c1', 'ラボプリ第3回', '数学',
  p_material_id => (select (j ->> 'id')::uuid from m where k = 'common')));
select is((select material_id from public.tasks where id = (select id from ids where k = 'report')), (select (j ->> 'id')::uuid from m where k = 'a'),
  '課題に教材を添えた');

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c7"}', true); end $$;
select throws_ok(format($$select public.create_assignment('11111111-1111-1111-1111-1111111111c7', 'x', '数学', p_material_id => %L)$$,
  (select j ->> 'id' from m where k = 'a')), '22023', 'invalid_material', '別の教室の教材は添えられない');

-- ===== 生徒が開く =====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c3"}', true); end $$;
select public.sync_today_tasks();
insert into ids values ('ut', (select ut.id from public.user_tasks ut where ut.task_id = (select id from ids where k = 'report')));
select is((select material_title || ':' || material_allow_download::text || ':' || coalesce(material_opened_at::text, '-') from public.my_assignment_info() where user_task_id = (select id from ids where k = 'ut')),
  '一次関数のまとめ:true:-', 'ホームで、課題に添えた教材がわかる');
select is((select count(*)::int from storage.objects where bucket_id = 'materials'), 2, '課題が届いた生徒は、その教材（2つ）のファイルを読める');
insert into m values ('open', public.open_material((select id from ids where k = 'ut')));
select is((select (j ->> 'title') || ':' || (j ->> 'allow_download') || ':' || coalesce(j ->> 'last_page', '-') from m where k = 'open'),
  '一次関数のまとめ:true:-', '開くと名前・許可・前回のページが返る');
select lives_ok(format($$select public.note_material_page(%L, 3, 8)$$, (select id from ids where k = 'ut')), '見たページを残す');
select is((select public.open_material((select id from ids where k = 'ut')) ->> 'last_page'), '3', '次に開くと前回のページから');
select is((select count(*)::int from public.daily_activity where completed_count > 0), 0, '開いただけでは学習の記録にならない');
select is((select completed_at from public.user_tasks where id = (select id from ids where k = 'ut')), null, '開いただけでは課題は完了しない');

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c4"}', true); end $$;
select public.sync_today_tasks();
select throws_ok(format($$select public.open_material(%L)$$, (select id from ids where k = 'ut')), '22023', 'task_not_found', 'ほかの生徒の課題からは開けない');
select is((select count(*)::int from storage.objects where bucket_id = 'materials' and name like '11111111-1111-1111-1111-1111111111c1/%'), 0,
  '自分に届いていない課題の教材は読めない');

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c8"}', true); end $$;
select is((select count(*)::int from storage.objects where bucket_id = 'materials'), 0, '別の教室の生徒は、運営の教材でも届いていなければ読めない');

-- ===== 進捗の表 =====
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1"}', true); end $$;
select is((select c ->> 'material_title' from jsonb_array_elements(public.assignment_board('11111111-1111-1111-1111-1111111111c1') -> 'tasks') c where c ->> 'id' = (select id::text from ids where k = 'report')),
  '一次関数のまとめ', '進捗の表に添えた教材');
select is((select (c ->> 'material_last_page') || ':' || (c ->> 'material_opened_at' is not null)::text
             from jsonb_array_elements(public.assignment_board('11111111-1111-1111-1111-1111111111c1') -> 'cells') c
            where c ->> 'user_task_id' = (select id::text from ids where k = 'ut')),
  '3:true', '進捗の表に「開いた」と最後のページ');

-- しまっても、添えた課題からは開ける
select lives_ok(format($$select public.archive_material(%L)$$, (select j ->> 'id' from m where k = 'a')), '講師は教材をしまえる');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c3"}', true); end $$;
select is((select public.open_material((select id from ids where k = 'ut')) ->> 'title'), '一次関数のまとめ', 'しまった教材も、添えた課題からは開ける');

select * from finish();
rollback;
