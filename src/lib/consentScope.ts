// 保護者同意の版は、組織の種類ごとに持つ（仕様書 v1.9 11-1：体操クラブは v3、学習教室は v4）。
// org_type の列がまだない DB（v1.9 のマイグレーションの前）では、すべて体操クラブの版として扱う。

export type ScopeRow = { version: number; summary?: string; org_type?: string | null }

export function latestScopeFor<T extends ScopeRow>(rows: ReadonlyArray<T>, orgType: string | null | undefined): T | null {
  const want = orgType === 'classroom' ? 'classroom' : 'club'
  let best: T | null = null
  for (const r of rows) {
    if ((r.org_type ?? 'club') !== want) continue
    if (!best || r.version > best.version) best = r
  }
  return best
}
