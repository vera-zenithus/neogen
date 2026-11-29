# NeoGen App Review Reply (Guideline 5.1.1(v) - Account Deletion)

Submission ID: 099fda0a-1cc6-4f97-bee5-f997578e3e42

## 할 일
1. 실기기(iPhone/iPad)에서 화면 녹화:
   - 계정 생성 또는 로그인
   - 헤더 우측 `계정삭제` 버튼 보여주기
   - 버튼 탭 → 경고 팝업 확인 → "계정이 삭제되었습니다" 알림까지
2. App Store Connect -> 앱 -> App Review Information -> Notes에 영상 첨부
3. 아래 답변 텍스트를 Reply로 제출

## App Store Connect 답변 (영문)

Thank you for your review. We have addressed the account deletion requirement as follows:

**What was added:**
- An **"Delete Account"** button is now displayed in the header bar next to the Sign Out button, visible when logged in.
- Tapping it shows a confirmation dialog explaining that all data will be permanently deleted.
- Upon confirmation, all user data (journal entries, chart of accounts, financial reports) is deleted from Firestore, followed by permanent deletion of the Firebase Auth account.
- If re-authentication is required (for security), the user is prompted to sign out and sign in again before proceeding.

A screen recording demonstrating the full account deletion flow (account creation → navigation to Delete Account → confirmation → deletion complete) is attached in the Notes field.
