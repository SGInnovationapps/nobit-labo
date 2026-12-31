-- コレクションの充実：景品に「ノビットのすがた」（pose）を足し、称号・背景・装飾を増やす（15 個 → 69 個）
--
--   確率（ノーマル70%・レア25%・スーパーレア5%）、1日の回数、重複のコイン交換は変えない
--   すがたは、マイカード（04 コレクションの先頭）に立つノビット。正面は全員がはじめから使えるので、景品にしない
--   「しょんぼり」は景品に入れない（できなかった日を責めない）
--   絵は画面側（src/home/cardArt.tsx、public/nobit/card/）が code から引く。ここで増やすときは、画面側にも足す
--   ［仮］名前とレアリティの割り当て

alter table public.items drop constraint items_category_check;
alter table public.items add constraint items_category_check
  check (category in ('title', 'background', 'decoration', 'badge', 'pose'));
comment on table public.items is 'ガチャの景品の定義（称号・背景・装飾・ガチャ限定バッジ・ノビットのすがた）。全クラブ共通。運営だけが変えられる。';

-- もとからある景品は名前とレアリティを変えず、並びだけを直す（レアリティの低い順。ノビットの相棒は称号の最後）
update public.items i set sort_order = v.sort_order
  from (values
    ('title_morning_pen', 130), ('title_idea', 140), ('title_partner', 240),
    ('bg_sunset_note', 60), ('bg_violet_dawn', 100),
    ('deco_double_frame', 60)
  ) as v (code, sort_order)
 where i.code = v.code;

insert into public.items (code, name, category, rarity, sort_order) values
  -- ノビットのすがた（18）
  ('pose_wave',      '手をふる',         'pose', 'normal',     10),
  ('pose_smile',     'にっこり',         'pose', 'normal',     20),
  ('pose_surprised', 'びっくり',         'pose', 'normal',     30),
  ('pose_side',      'よこむき',         'pose', 'normal',     40),
  ('pose_back',      'うしろ姿',         'pose', 'normal',     50),
  ('pose_sleepy',    'うとうと',         'pose', 'normal',     60),
  ('pose_commute',   'いってきます',     'pose', 'normal',     70),
  ('pose_break',     'ひとやすみ',       'pose', 'normal',     80),
  ('pose_laptop',    'しらべもの',       'pose', 'normal',     90),
  ('pose_wink',      'ウインク',         'pose', 'rare',      100),
  ('pose_motivated', 'やる気まんまん',   'pose', 'rare',      110),
  ('pose_jump',      'ジャンプ',         'pose', 'rare',      120),
  ('pose_study',     '勉強中',           'pose', 'rare',      130),
  ('pose_cheer',     '応援の旗',         'pose', 'rare',      140),
  ('pose_coin',      'コインをゲット',   'pose', 'rare',      150),
  ('pose_star',      '星をかかえて',     'pose', 'super_rare', 160),
  ('pose_celebrate', 'おめでとう',       'pose', 'super_rare', 170),
  ('pose_gift',      'とびだすプレゼント', 'pose', 'super_rare', 180),

  -- 称号（6 → 24）
  ('title_morning_step', '朝の一歩',         'title', 'normal',     40),
  ('title_five_minutes', '5分の名人',        'title', 'normal',     50),
  ('title_desk_friend',  '机とともだち',     'title', 'normal',     60),
  ('title_pencil',       'えんぴつの相棒',   'title', 'normal',     70),
  ('title_page_turner',  'ページをめくる人', 'title', 'normal',     80),
  ('title_reading_voice', '音読の声',        'title', 'normal',     90),
  ('title_memo',         '寄り道メモ',       'title', 'normal',    100),
  ('title_after_practice', '練習後の一問',   'title', 'normal',    110),
  ('title_focusing',     'ただいま集中',     'title', 'normal',    120),
  ('title_quiet_focus',  'しずかな集中',     'title', 'rare',      150),
  ('title_note_master',  'ノートの達人',     'title', 'rare',      160),
  ('title_landing',      '着地ぴたり',       'title', 'rare',      170),
  ('title_balance',      '文武のバランス',   'title', 'rare',      180),
  ('title_retry',        '解き直しの匠',     'title', 'rare',      190),
  ('title_evening',      '夕方の集中力',     'title', 'rare',      200),
  ('title_stargazer',    '夜空の観測者',     'title', 'super_rare', 210),
  ('title_clear_sky',    '一点のくもりなし', 'title', 'super_rare', 220),
  ('title_medal',        '金メダル級の努力', 'title', 'super_rare', 230),

  -- 背景（4 → 12）
  ('bg_grid_note',   '方眼ノート',     'background', 'normal',     30),
  ('bg_blackboard',  '放課後の黒板',   'background', 'normal',     40),
  ('bg_rain_window', '雨の日の窓',     'background', 'normal',     50),
  ('bg_library',     '図書室の午後',   'background', 'rare',       70),
  ('bg_spring_road', '春の通学路',     'background', 'rare',       80),
  ('bg_gym',         '練習の体育館',   'background', 'rare',       90),
  ('bg_starry',      '満天の星',       'background', 'super_rare', 110),
  ('bg_podium',      '表彰台の光',     'background', 'super_rare', 120),

  -- 装飾（2 → 12）
  ('deco_dotted',    '点線のふち',     'decoration', 'normal',     20),
  ('deco_corner',    '角のかざり',     'decoration', 'normal',     30),
  ('deco_tape',      'マスキングテープ', 'decoration', 'normal',   40),
  ('deco_ring',      'リングノート',   'decoration', 'normal',     50),
  ('deco_sprout',    '四すみの若葉',   'decoration', 'rare',       70),
  ('deco_wave',      '波のふち',       'decoration', 'rare',       80),
  ('deco_stamp',     '切手のふち',     'decoration', 'rare',       90),
  ('deco_star',      '星のふち',       'decoration', 'super_rare', 100),
  ('deco_wreath',    '双葉のリース',   'decoration', 'super_rare', 110),
  ('deco_laurel',    '月桂樹',         'decoration', 'super_rare', 120);
