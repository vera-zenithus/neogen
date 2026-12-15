# Production DO Key Migration Plan

## 배경

| 항목 | 이전 (KV 기반) | 현재 (DO 기반) |
|------|--------------|--------------|
| DO 키 | `${uid}:${today}` (일별 새 인스턴스) | `uid` (영구 인스턴스) |
| 구독 상태 저장 | Cloudflare KV | Durable Object storage |
| 카운터 초기화 | 새 DO 인스턴스 생성 | 자정 UTC alarm → `count` 삭제 |
| 이벤트 순서 보장 | 없음 | `lastStateVersion` (Firebase updated_at 기반) |

## 운영 배포 시 영향

### 1. 일별 카운트 초기화 (경미)

기존 `uid:YYYY-MM-DD` 인스턴스의 오늘 카운트는 새 `uid` 인스턴스에서 읽히지 않는다.
**결과**: 배포 당일 모든 사용자 카운트 0 초기화 → 사용자 입장에서 추가 quota (단기 혜택).
**심각도**: 낮음.

### 2. 기존 Pro 구독 상태 미이전 (중요)

기존 KV의 Pro 상태는 새 DO 인스턴스에서 읽히지 않는다.
**결과**: 배포 직후 모든 Pro 사용자가 `do_miss` → Free 사용자로 인식됨.
**지속 시간**: 재동기화 완료 전까지.

## 운영 배포 절차 (권장)

### 단계 1 — 준비 (배포 전)

Firestore에서 활성 Pro 사용자 수 파악:
```
users WHERE plan == 'pro' AND plan_expires_at > now
```

### 단계 2 — Worker 배포

```bash
cd ~/neogenworld/api
npx wrangler deploy --env production
```

### 단계 3 — Pro 사용자 즉시 재동기화 (배포 직후)

Vercel Admin API 또는 별도 스크립트로 모든 활성 Pro 사용자에 대해 `syncKvEntitlement` 호출:

```javascript
// 활성 Pro 사용자 순회 — syncKvEntitlement가 Firebase stateVersion 포함 DO 업데이트
const snap = await db.collection('users')
  .where('plan', '==', 'pro')
  .where('plan_expires_at', '>', admin.firestore.Timestamp.now())
  .get()

for (const doc of snap.docs) {
  await syncKvEntitlement(doc.id)
  // Firebase updated_at → stateVersion → DO lastStateVersion 갱신
}
```

### 단계 4 — 검증

- 샘플 Pro 사용자 Worker chat → `X-Entitlement-Source: do` 확인
- `do_miss` 비율 모니터링

## 사전 조건 (베라 별도 승인 필요)

- `WORKER_INTERNAL_URL` = `https://neogen-api.zenithuslabs.workers.dev` (Vercel production 등록)
- `INTERNAL_SECRET` = 운영 전용 비밀 (Staging과 다른 값, Vercel + Worker production 동시 등록)
- 운영 Worker `INTERNAL_SECRET` secret: `npx wrangler secret put INTERNAL_SECRET --env production`

## 현재 상태

- Staging DO 기반 구독 완전 전환: 45/45 E2E PASS (commit 3f259f1)
- Staging P0-1/P0-2/P0-3 수정 완료 (commit b869262)
- Production 배포: 베라 승인 후 별도 진행
