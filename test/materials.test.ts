// 実行：node --experimental-strip-types --test test/materials.test.ts
// 仕様書 v2.0 12-2：PDF 教材の配信（棚の入力・課題に添える・進捗表の「開いた」・ビューアー）
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assignmentParams, cellView, emptyAssignment, materialCount, openedLabel, parseBoard } from '../src/admin/assignmentModel.ts'
import type { Assignment, BoardCell, BoardStudent } from '../src/admin/assignmentModel.ts'
import {
  emptyMaterialDraft, fileError, MATERIAL_MAX_BYTES, materialErrorMessage, materialOptions, parseMaterials, sizeLabel, titleFromFileName, validateMaterial,
} from '../src/admin/materialModel.ts'
import type { Material } from '../src/admin/materialModel.ts'
import { hasTaskDetail } from '../src/home/homeModel.ts'
import type { HomeTask } from '../src/home/homeModel.ts'
import { clampPage, pageAt, pageLabel, renderScale, viewerErrorMessage, zoomIn, zoomOut } from '../src/home/materialViewModel.ts'

const today = '2026-12-22'
const pdf = (size: number, name = '一次関数のまとめ.pdf', type = 'application/pdf') => ({ name, type, size })

test('ファイル：PDF だけ・10MB まで', () => {
  assert.equal(fileError(null), 'PDF ファイルを選んでください')
  assert.equal(fileError(pdf(1024)), null)
  assert.equal(fileError(pdf(1024, 'scan.pdf', '')), null, '種類がわからなくても、拡張子が .pdf なら受け付ける')
  assert.equal(fileError(pdf(1024, 'page.png', 'image/png')), 'PDF ファイルだけ登録できます')
  assert.equal(fileError(pdf(0)), 'ファイルが空です')
  assert.equal(fileError(pdf(MATERIAL_MAX_BYTES)), null)
  assert.equal(fileError(pdf(MATERIAL_MAX_BYTES + 1)), '10MB までです（このファイルは 10.0 MB）')
})

test('名前の初期値と大きさの表示', () => {
  assert.equal(titleFromFileName('2学期_期末_数学.PDF'), '2学期 期末 数学')
  assert.equal([...titleFromFileName('あ'.repeat(80) + '.pdf')].length, 60)
  assert.equal(sizeLabel(204800), '200 KB')
  assert.equal(sizeLabel(300), '1 KB')
  assert.equal(sizeLabel(1572864), '1.5 MB')
  assert.equal(sizeLabel(null), '—')
})

test('登録の確かめ：ファイル・名前・著作権の確認', () => {
  const d = emptyMaterialDraft()
  assert.equal(d.allowDownload, false, 'ダウンロード・印刷の初期値は不可')
  assert.deepEqual(Object.keys(validateMaterial(d, null)).sort(), ['file', 'rights', 'title'])
  assert.deepEqual(validateMaterial({ ...d, title: '一次関数', rightsConfirmed: true }, pdf(1024)), {})
  assert.equal(validateMaterial({ ...d, title: 'あ'.repeat(61), rightsConfirmed: true }, pdf(1024)).title, '名前は60字までです')
})

test('棚の行を読む・課題のフォームの選択肢（教室の教材が先、運営の教材はあと）', () => {
  const list = parseMaterials([
    { id: 'c', club_id: null, title: 'ラボプリ 第3回', subject: '数学', storage_path: 'common/c.pdf', file_size: 1024, allow_download: true, created_at: '2026-12-22T00:00:00Z' },
    { id: 'm', club_id: 'k', title: '一次関数のまとめ', subject: null, storage_path: 'k/m.pdf', file_size: null, allow_download: false, created_at: '2026-12-21T00:00:00Z' },
  ])
  assert.equal(list[0].clubId, null)
  assert.equal(list[1].fileSize, null)
  assert.deepEqual(materialOptions(list as Material[]), [
    { id: 'm', label: '一次関数のまとめ' },
    { id: 'c', label: 'ラボプリ 第3回（運営の教材）' },
  ])
  assert.deepEqual(parseMaterials(null), [])
})

test('失敗の文', () => {
  assert.equal(materialErrorMessage({ message: 'rights_not_confirmed' }), '著作権の確認にチェックを入れてください。')
  assert.equal(materialErrorMessage(new Error('The object exceeded the maximum allowed size')), '10MB までです。')
  assert.equal(materialErrorMessage({ message: 'mime type image/png is not supported' }), 'PDF ファイルだけ登録できます。')
  assert.equal(materialErrorMessage(new Error('fetch failed')), '保存できませんでした。通信を確認して、もう一度お試しください。')
})

test('課題に添える：教材を選んだときだけ p_material_id を送る', () => {
  const d = { ...emptyAssignment(today), title: 'まとめを読む' }
  assert.equal('p_material_id' in assignmentParams('k', d, today), false)
  assert.equal(assignmentParams('k', { ...d, materialId: 'm' }, today).p_material_id, 'm')
})

const a = (o: Partial<Assignment>): Assignment => ({
  id: 'a1', title: 'まとめを読む', subject: '数学', note: null, taskType: 'report', recurrence: 'none', startsOn: today,
  dueOn: '2026-12-24', estimatedMinutes: null, targetGrades: null, recipientIds: [], createdByRole: 'teacher', createdByName: '［講師名］', archivedAt: null,
  quizCount: null, quizCategory: null, quizAuto: false, quizCategories: null, quizOrder: null, quizPassRate: null, materialId: 'm', materialTitle: '一次関数のまとめ', repeatWeekdays: null, repeatDueDays: null, repeatParentId: null, ...o,
})
const s1: BoardStudent = { id: 's1', name: '生徒A', grade: 8 }
const s2: BoardStudent = { id: 's2', name: '生徒B', grade: 8 }
const s3: BoardStudent = { id: 's3', name: '生徒C', grade: 9 }
const cell = (o: Partial<BoardCell>): BoardCell => ({
  taskId: 'a1', studentId: 's1', userTaskId: 'u1', taskDate: today, completedAt: null, seenAt: null, quizCorrect: null, quizTotal: null,
  materialOpenedAt: null, materialLastPage: null, ...o,
})

test('進捗表：未完了のマスに「開いた p.3」、列に「開いた・うち完了」', () => {
  const cells = [
    cell({ materialOpenedAt: '2026-12-22T10:00:00Z', materialLastPage: 3 }),
    cell({ studentId: 's2', userTaskId: 'u2', materialOpenedAt: '2026-12-22T10:00:00Z', completedAt: '2026-12-22T11:00:00Z' }),
    cell({ studentId: 's3', userTaskId: 'u3' }),
  ]
  assert.deepEqual(cellView(a({}), s1, cells, today), { kind: 'todo', opened: { lastPage: 3 } })
  assert.deepEqual(cellView(a({ dueOn: '2026-12-21' }), s1, cells, today), { kind: 'overdue', opened: { lastPage: 3 } })
  assert.deepEqual(cellView(a({}), s3, cells, today), { kind: 'todo', opened: null })
  assert.deepEqual(cellView(a({ materialId: null }), s1, cells, today), { kind: 'todo', opened: null }, '教材のない課題には出さない')
  assert.equal(openedLabel({ lastPage: 3 }), '開いた p.3')
  assert.equal(openedLabel({ lastPage: null }), '開いた')
  assert.deepEqual(materialCount(a({}), [s1, s2, s3], cells), { opened: 2, done: 1 })
  assert.deepEqual(materialCount(a({ targetGrades: [9] }), [s1, s2, s3], cells), { opened: 0, done: 0 }, '出していない生徒は数えない')
  assert.equal(materialCount(a({ materialId: null }), [s1, s2, s3], cells), null)
})

test('進捗表を読む：教材の列とマス', () => {
  const b = parseBoard({
    today,
    tasks: [{ id: 'a1', title: 'x', subject: '数学', task_type: 'report', material_id: 'm', material_title: '一次関数のまとめ' }],
    students: [],
    cells: [{ task_id: 'a1', student_id: 's1', user_task_id: 'u1', material_opened_at: '2026-12-22T10:00:00Z', material_last_page: 4 }],
  })
  assert.equal(b.tasks[0].materialTitle, '一次関数のまとめ')
  assert.equal(b.cells[0].materialLastPage, 4)
  const old = parseBoard({ today, tasks: [{ id: 'a1' }], students: [], cells: [{ task_id: 'a1' }] })
  assert.equal(old.tasks[0].materialId, null, '教材の段階の前の DB でも読める')
  assert.equal(old.cells[0].materialOpenedAt, null)
})

test('ホーム：教材を添えた課題は詳細を開ける', () => {
  const t: HomeTask = { id: 'u1', title: 'x', subject: '数学', estimatedMinutes: null, isFree: false, completedAt: null }
  assert.equal(hasTaskDetail(t), false)
  assert.equal(hasTaskDetail({ ...t, material: { title: 'まとめ', allowDownload: false, opened: false } }), true)
})

test('ビューアー：拡大・ページ・画素の倍率', () => {
  assert.equal(zoomIn(1), 1.5)
  assert.equal(zoomIn(2), 2)
  assert.equal(zoomOut(1.5), 1)
  assert.equal(zoomOut(1), 1)
  assert.equal(clampPage(null, 8), 1)
  assert.equal(clampPage(12, 8), 8, '前回のページがなくなっていたら最後のページ')
  assert.equal(clampPage(3, 8), 3)
  assert.equal(pageAt([0, 500, 1000], 250), 1)
  assert.equal(pageAt([0, 500, 1000], 700), 2)
  assert.equal(pageAt([0, 500, 1000], 5000), 3)
  assert.equal(pageLabel(3, 8), '3 / 8')
  assert.equal(pageLabel(1, null), '')
  assert.equal(renderScale(366, 518, 3), 2, '端末の倍率は2まで')
  assert.equal(renderScale(366, 518, 1), 1)
  const big = renderScale(1800, 2546, 2)
  assert.ok(big < 2 && big >= 1, '大きく拡大したときは画素数を抑える')
  assert.equal(viewerErrorMessage({ message: 'material_not_found' }), 'この教材はもう開けません。先生に伝えてください。')
  assert.equal(viewerErrorMessage(new Error('x')), '教材を開けませんでした。通信を確認して、もう一度お試しください。')
})
