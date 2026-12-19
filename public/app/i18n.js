/**
 * 🌍 네오젠 국제화 (i18n) 시스템
 * 다국어 지원을 위한 번역 및 현지화 모듈
 */

class NeoGenI18n {
    constructor() {
        this.currentLanguage = this.getDefaultLanguage();
        this.translations = {};
        this.loadTranslations();
        this.initLanguageSelector();
    }

    /**
     * 기본 언어 감지
     */
    getDefaultLanguage() {
        // URL 파라미터 확인
        const urlParams = new URLSearchParams(window.location.search);
        const urlLang = urlParams.get('lang');
        if (urlLang && ['ko', 'en'].includes(urlLang)) {
            return urlLang;
        }

        // localStorage 확인
        const savedLang = localStorage.getItem('neogen_language');
        if (savedLang && ['ko', 'en'].includes(savedLang)) {
            return savedLang;
        }

        // 브라우저 언어 감지
        const browserLang = navigator.language || navigator.userLanguage;
        if (browserLang.startsWith('ko')) {
            return 'ko';
        }

        // 기본값: 영어 (글로벌 시장 우선)
        return 'en';
    }

    /**
     * 번역 데이터 로드
     */
    loadTranslations() {
        this.translations = {
            ko: {
                'export.journal_id': '분개번호',
                'si.distinct_columns': "날짜, 적요, 출금, 입금은 서로 다른 열로 지정해 주세요.",
                'si.import_skipped': "이번 미리보기에서 이미 저장된 행 {n}개를 건너뛰었습니다.",
                'si.failed_rows': "확인이 필요한 데이터 행(헤더 포함 기준): {rows}",
                'journal.invalid_lines': "유효한 계정과 양수 금액을 사용하고 차변·대변 합계를 일치시켜 주세요. 기존 거래는 변경되지 않았습니다.",
                'si.import_review': "{n}개 행을 저장하지 못했습니다. 원본 파일과 계정과목을 확인해 주세요. 성공한 행은 저장되었습니다. 전체 파일을 다시 가져오면 중복될 수 있습니다.",
                'neo.guide.0': "💡 팁: 거래 내용을 자세히 적을수록 AI 분류가 정확해져요!",
                'neo.guide.1': "🎯 알고 계셨나요? 네오는 사용할수록 더 똑똑해진답니다!",
                'neo.guide.2': "📊 재무제표도 확인해보세요! 자동으로 생성되어 있어요!",
                'neo.guide.3': "🔍 궁금한 회계 용어가 있으면 검색해보세요!",
                'neo.guide.4': "👋 네오젠에 오신 걸 환영해요!<br>🚀 <strong>AI 스마트 입력</strong>부터 시작해보세요!",
                'neo.guide.5': "💡 여기가 핵심이에요!<br>거래 내용만 입력하면 <strong>AI가 자동으로 분개를 만들어드려요!</strong>",
                'neo.guide.6': "📝 분개장이에요!<br>모든 거래 내역을 여기서 확인할 수 있어요!",
                'neo.guide.7': "📊 계정 관리 페이지예요!<br>새로운 계정을 추가하거나 기존 계정을 수정할 수 있어요!",
                'neo.guide.8': "📈 총계정원장이에요!<br>특정 계정의 모든 거래를 한눈에 볼 수 있어요!",
                'neo.guide.9': "📋 재무제표 생성 페이지예요!<br>PDF나 Excel로 내보낼 수 있어요!",
                'neo.guide.10': "🌟 연말 공시 페이지예요!<br>투명한 조직 운영을 위한 특별 기능이에요!",
                'neo.guide.11': "💡 <strong>팁:</strong> \"사무용품 구입 5만원\" 이렇게 구체적으로 써보세요!",
                'neo.guide.12': "🎯 <strong>비밀:</strong> 금액과 내용을 정확히 쓸수록 AI가 더 똑똑해져요!",
                'neo.guide.13': "✨ <strong>노하우:</strong> 거래 상대방도 함께 쓰면 더 정확해요!",
                'neo.guide.14': "🚀 <strong>꿀팁:</strong> 비슷한 거래를 반복하면 AI가 학습해서 더 빨라져요!",
                'neo.guide.15': "📝 <strong>잠깐!</strong> 분개 내역을 더블클릭하면 수정할 수 있어요!",
                'neo.guide.16': "🔍 <strong>알고 계셨나요?</strong> 날짜순으로 정렬되어 관리가 쉬워요!",
                'neo.guide.17': "💼 <strong>프로 팁:</strong> 정기적으로 확인하면 실수를 줄일 수 있어요!",
                'neo.guide.18': "📊 <strong>계정 관리 팁:</strong> 자주 쓰는 계정을 먼저 추가해보세요!",
                'neo.guide.19': "🎯 <strong>추천:</strong> 학회라면 \"회비수입\", \"행사비\" 계정이 유용해요!",
                'neo.guide.20': "✨ <strong>꿀팁:</strong> 계정명을 명확하게 하면 나중에 찾기 쉬워요!",
                'neo.guide.21': "📈 <strong>총계정원장 활용법:</strong> 현금 계정을 자주 확인해보세요!",
                'neo.guide.22': "💰 <strong>체크 포인트:</strong> 잔액이 음수면 뭔가 이상할 수 있어요!",
                'neo.guide.23': "🔍 <strong>분석 팁:</strong> 월별로 패턴을 보면 예산 계획에 도움돼요!",
                'neo.guide.24': "📋 <strong>아직 데이터가 없어요!</strong><br>먼저 AI 스마트 입력에서 거래를 입력해보세요!",
                'neo.guide.25': "📊 <strong>재무제표 완성!</strong> PDF로 저장해서 회의에서 발표해보세요!",
                'neo.guide.26': "💼 <strong>프로 팁:</strong> 정기적으로 재무제표를 만들면 조직 상황을 파악하기 쉬워요!",
                'neo.guide.27': "🌟 <strong>연말 공시!</strong> 투명한 조직의 상징이에요!",
                'neo.guide.28': "🏆 <strong>네오젠 기능:</strong> 조직의 공시 페이지를 생성할 수 있어요!",
                'neo.guide.29': "💡 <strong>활용법:</strong> 홈페이지에 올리면 조직 신뢰도가 UP!",
                'neo.guide.30': "😊 안녕하세요! 회계 업무 어떠세요?<br>궁금한 게 있으면 언제든 말씀해주세요!",
                'neo.guide.31': "🚀 AI 스마트 입력을 써보셨나요?<br>정말 편리해요!",
                'neo.guide.32': "💙 네오젠과 함께 하는 회계, 어떠세요?<br>더 나은 기능이 필요하면 피드백 주세요!",
                'neo.guide.33': "⭐ 오늘도 투명한 회계 관리 화이팅이에요!",
                'neo.guide.34': "회계 튜토리얼",
                'neo.suggest.0': "복식부기란?",
                'neo.suggest.1': "분개 작성법",
                'neo.suggest.2': "대차대조표",
                'neo.suggest.3': "손익계산서",
                'neo.suggest.4': "자산 계정",
                'neo.suggest.5': "부채 계정",
                'neo.suggest.6': "수익 계정",
                'neo.suggest.7': "비용 계정",
                'neo.suggest.8': "회계 원리",
                'neo.suggest.9': "재무제표 읽는 법",
                'neo.suggest.10': "학회 회계",
                'neo.suggest.11': "단체 회계",
                'neo.report_count': "🎉 <strong>현재 {n}개 거래 기록!</strong> 투명한 회계 관리를 하고 계시네요!",
                'journal.select_account': "계정 선택",
                'journal.batch_progress': "전체 시스템 적용 중...",
                'journal.batch_sync': "🔄 대시보드, 계정관리, 총계정원장,<br>📊 재무제표, 연말공시 모든 영역을<br>✨ 완전히 동기화하고 있습니다...",
                'journal.batch_result': "🎉 전체 시스템 일괄적용 완료!\n\n📊 처리 결과:\n• ✅ 성공: {ok}개 분개 적용\n• ❌ 실패: {errors}개 분개\n• 💼 처리된 계정: {accounts}개\n\n🔄 대시보드, 계정관리, 총계정원장, 재무제표 및 연말공시 업데이트 완료.",
                'si.success_0': "분석 완료! 🎉 추천 분개를 확인해보세요!",
                'si.success_1': "완벽해요! AI가 똑똑하게 분류했어요! ✨",
                'si.success_2': "잘하고 있어요! 회계 실력이 늘고 있어요! 💪",
                'si.success_3': "훌륭해요! 이제 저장하고 다음 거래를 입력해보세요! 🚀",
                'si.reason_0': "수입 관련 키워드 감지",
                'si.reason_1': "학회 수입 키워드 감지",
                'si.reason_2': "사무용품 키워드 감지",
                'si.reason_3': "장소/임차료 키워드 감지",
                'si.reason_4': "통신비 키워드 감지",
                'si.reason_5': "식사/간식 키워드 감지",
                'si.reason_6': "교통비 키워드 감지",
                'si.reason_7': "현금 거래 키워드 감지",
                'si.reason_8': "수입 거래로 선택됨",
                'si.reason_9': "이체/자산 이동으로 선택됨",
                'si.reason_10': "기본 지출 분류 (수동 확인 권장)",
                'si.learned_reason': "학습된 패턴 ({n}회 사용)",
                'si.map_dateCol': "날짜",
                'si.map_descCol': "내용",
                'si.map_withdrawalCol': "지급",
                'si.map_depositCol': "입금",
                'si.import_done': "파일 분석 완료!",
                'si.rows': "총 행수",
                'si.columns': "총 컬럼수",
                'si.data_rows': "데이터 행",
                'si.detected_columns': "발견된 컬럼 정보 ({n}개)",
                'si.column_issue': "컬럼 인식 문제 발생",
                'si.column_count': "파일에서 {n}개 컬럼만 발견되었습니다.",
                'si.csv_delimiter': "CSV 파일의 구분자가 쉼표(,)가 아닐 수 있습니다.",
                'si.csv_save': "Excel로 파일을 열어서 \"다른 이름으로 저장\" → \"CSV UTF-8\" 형식으로 저장 후 다시 시도해보세요.",
                'si.preview_rows': "데이터 미리보기",
                'si.more_rows': "... 외 {n}개 행",
                'si.success_count': "성공",
                'si.error_count': "오류",
                'si.processed_count': "총 처리",
                'si.classified': "AI가 거래 내용을 분석하여 자동으로 계정을 분류했습니다!",
                'si.reason_label': "분류 근거",
                'si.sample_type': "유형",
                'si.sample_sheet': "회계데이터",
                'si.saved_all': "분개가 성공적으로 저장되었습니다!\n네오가 이 패턴을 학습했어요! 🧠\n\n모든 페이지가 자동으로 업데이트되었습니다! ✨",
                'export.title': "네오젠 재무보고서",
                'export.date': "생성일",
                'export.overview': "주요 재무 현황",
                'export.recent': "최근 거래 내역",
                'export.debit': "차변",
                'export.credit': "대변",
                'export.item': "항목",
                'export.accounts_sheet': "계정과목",
                'export.journal_sheet': "분개장",
                'export.summary_sheet': "재무요약",
                // 헤더 및 네비게이션
                'header.title': '🤖 네오젠 (NeoGen)',
                'header.subtitle': 'AI 기반 스마트 회계 관리 시스템',
                'nav.dashboard': '📊 대시보드',
                'nav.accounts': '📋 계정관리',
                'nav.journal': '📝 분개장',
                'nav.ledger': '📚 총계정원장',
                'nav.reports': '📊 재무제표',
                'nav.smart_input': '🤖 스마트입력',
                'nav.annual_report': '🌐 연말공시',
                'nav.feedback': '💬 피드백',

                // 대시보드
                'dashboard.financial_status': '📊 재무현황',
                'dashboard.total_assets': '총 자산',
                'dashboard.total_liabilities': '총 부채',
                'dashboard.net_assets': '자본',
                'dashboard.net_income': '당기순이익',
                'dashboard.recent_transactions': '최근 거래',
                'dashboard.quick_actions': '빠른 작업',
                'dashboard.no_transactions': '아직 거래가 없습니다.',

                // 계정 관리
                'accounts.title': '계정과목 관리',
                'accounts.add_account': '계정 추가',
                'accounts.account_code': '계정코드',
                'accounts.account_name': '계정명',
                'accounts.account_type': '계정유형',
                'accounts.balance': '잔액',
                'accounts.actions': '작업',
                'accounts.select_type': '선택하세요',
                'accounts.placeholder_code': '예: 101',
                'accounts.placeholder_name': '예: 현금',

                // 분개장
                'journal.title': '분개 작성',
                'journal.add_entry': '분개 추가',
                'journal.date': '날짜',
                'journal.description': '적요',
                'journal.debit_account': '차변 계정',
                'journal.credit_account': '대변 계정',
                'journal.amount': '금액',

                // 재무제표
                'reports.title': '재무제표 및 리포트',
                'reports.balance_sheet': '대차대조표',
                'reports.income_statement': '손익계산서',
                'reports.export_pdf': 'PDF 다운로드',
                'reports.export_excel': '엑셀 다운로드',
                'reports.print': '인쇄',
                'reports.test_data': '테스트 데이터',

                // 공통 메시지
                'common.no_data': '데이터가 없습니다.',
                'common.loading': '로딩 중...',
                'common.save': '저장',
                'common.cancel': '취소',
                'common.edit': '수정',
                'common.delete': '삭제',

                // 피드백 & 문의
                'feedback.title': '💬 피드백 & 문의',
                'feedback.name': '이름',
                'feedback.email': '이메일',
                'feedback.type': '문의 유형',
                'feedback.message': '메시지',
                'feedback.type_bug': '버그 신고',
                'feedback.type_feature': '기능 제안',
                'feedback.type_question': '사용 문의',
                'feedback.type_business': '비즈니스 문의',
                'feedback.type_other': '기타',
                'feedback.select_type': '선택해주세요',
                'feedback.submit': '전송',
                'feedback.placeholder_name': '성함을 입력해주세요',
                'feedback.placeholder_email': '이메일 주소를 입력해주세요',
                'feedback.placeholder_message': '문의사항이나 의견을 자세히 적어주세요',

                // 네오젠 소개
                'intro.tagline': 'AI 기반 스마트 회계 관리 시스템',
                'intro.description': '학회, 단체, 개인을 위한 무료 복식부기 회계 솔루션',
                'intro.features': '🤖 AI 자동분류 | 📊 재무제표 생성 | 🌐 연말공시 | 💰 무료 사용',

                // 버튼
                'button.login': '로그인',
                'button.add': '추가',
                'button.edit': '수정',
                'button.delete': '삭제',
                'button.save': '저장',
                'button.cancel': '취소',
                'button.export_pdf': 'PDF 내보내기',
                'button.export_excel': 'Excel 내보내기',
                'button.print': '인쇄',
                'button.generate': '생성',
                'button.download': '다운로드',
                'button.analyze': 'AI 분석',
                'button.apply': '적용',

                // 메시지
                'message.welcome': '네오젠에 오신 것을 환영합니다!',
                'message.data_saved': '데이터가 저장되었습니다.',
                'message.error_occurred': '오류가 발생했습니다.',
                'message.no_data': '데이터가 없습니다.',
                'message.beta_service': '⚠️ 베타 서비스',

                // 폼 라벨
                'form.account_code': '계정코드',
                'form.account_name': '계정명',
                'form.account_type': '계정유형',
                'form.date': '날짜',
                'form.description': '적요',
                'form.amount': '금액',
                'form.debit': '차변',
                'form.credit': '대변',

                // 계정 유형
                'account_type.asset': '자산',
                'account_type.liability': '부채',
                'account_type.equity': '자본',
                'account_type.revenue': '수익',
                'account_type.expense': '비용',

                // 리포트
                'report.balance_sheet': '대차대조표',
                'report.income_statement': '손익계산서',
                'report.trial_balance': '시산표',
                'report.cash_flow': '현금흐름표',

                // 푸터
                'footer.copyright': '© 2025 Zenithus Labs. All rights reserved.',
                'footer.domains': 'zenithus.co.kr | zenithuslabs.com',
                'footer.privacy_policy': '개인정보처리방침',
                'footer.terms_of_service': '이용약관',
                'footer.beta': '⚠️ 베타',

                // v2 사이드바 내비게이션
                'v2.nav.dashboard': '대시보드',
                'v2.nav.smart-input': '스마트입력',
                'v2.nav.file-import': '파일가져오기',
                'v2.nav.accounts': '계정과목',
                'v2.nav.journal': '분개장',
                'v2.nav.ledger': '원장',
                'v2.nav.reports': '재무제표',
                'v2.nav.annual-report': '연말공시',
                'v2.nav.tutorial': '회계배우기',
                'v2.nav.faq': 'FAQ',
                'v2.nav.settings': '설정',

                // v2 탑바 페이지 타이틀
                'v2.title.dashboard': '대시보드',
                'v2.title.smart-input': '스마트입력',
                'v2.title.file-import': '파일가져오기',
                'v2.title.accounts': '계정과목',
                'v2.title.journal': '분개장',
                'v2.title.ledger': '원장',
                'v2.title.reports': '재무제표',
                'v2.title.annual-report': '연말공시',
                'v2.title.tutorial': '회계배우기',
                'v2.title.faq': 'FAQ',
                'v2.title.settings': '설정',

                // v2 대시보드
                'v2.dash.net_assets': '순자산',
                'v2.dash.total_assets': '총자산',
                'v2.dash.total_liabilities': '총부채',
                'v2.dash.net_income': '당기순이익',
                'v2.dash.btn_input': '거래 입력',
                'v2.dash.btn_journal': '분개 조회',
                'v2.dash.btn_reports': '재무제표',
                'v2.dash.btn_import': '파일가져오기',
                'v2.dash.chart_title': '월별 수지 현황',
                'v2.dash.income': '수입',
                'v2.dash.expense': '지출',
                'v2.dash.chart_empty': '거래를 입력하면 차트가 표시됩니다',
                'v2.dash.recent': '최근 거래',
                'v2.dash.view_all': '전체보기',
                'v2.dash.no_txn': '아직 거래가 없습니다.',

                // v2 스마트입력
                'v2.si.title': '거래 입력',
                'v2.si.step1': '1 — 기본 정보',
                'v2.si.step2': '2 — 거래 내용',
                'v2.si.step3': '3 — 금액',
                'v2.si.date': '날짜',
                'v2.si.type': '거래 유형',
                'v2.si.type_auto': '자동 감지',
                'v2.si.type_income': '수입 (돈이 들어옴)',
                'v2.si.type_expense': '지출 (돈이 나감)',
                'v2.si.type_transfer': '이체/자산 이동',
                'v2.si.desc': '거래 내용 설명',
                'v2.si.amount': '금액',
                'v2.si.analyze_btn': 'AI 분개 추천 받기',
                'v2.si.patterns': '학습된 패턴',
                'v2.si.no_patterns': '아직 학습된 패턴이 없습니다.',
                'v2.si.ai_panel': 'Neo AI 추천 분개',
                'v2.si.ai_note': 'AI 추천을 검토 후 적용하세요.',
                'v2.si.apply': '적용',
                'v2.si.edit': '수정',
                'v2.si.reset': '다시 입력',
                'v2.si.analyzing': '분석 중...',
                'v2.si.placeholder_desc': '예: 사무용품 구입, 연회비 수입, 학술대회 개최비 등',
                'v2.si.desc_hint': '구체적으로 작성할수록 더 정확한 분개를 추천받을 수 있어요.',
                'v2.si.placeholder_amount': '숫자만 입력 (예: 100000)',
                'v2.si.neo_search': 'NEO AI 계정·회계 검색',
                'v2.si.placeholder_neo_search': '계정과목 검색, 회계 질문...',
                'v2.si.ai_placeholder': '거래 내용을 입력하고 AI 분개 추천을 받아보세요.',
                'v2.si.confidence': '신뢰도',

                // 업그레이드 모달
                'upgrade.title': 'Pro로 업그레이드',
                'upgrade.subtitle': 'AI 채팅, 재무제표, Excel 내보내기 — 모두 사용하세요',
                'upgrade.monthly': '월간',
                'upgrade.monthly_desc': '매월 갱신',
                'upgrade.per_month': '/월',
                'upgrade.yearly': '연간',
                'upgrade.yearly_desc': '$99/년 · 연간 $69 절약',
                'upgrade.per_month_billed': '/월 환산',
                'upgrade.save_badge': '41% 절약',
                'upgrade.feat1': 'Neo AI 채팅 50회/일',
                'upgrade.feat2': '거래 입력 무제한',
                'upgrade.feat3': 'Excel · CSV 가져오기/내보내기',
                'upgrade.feat4': 'PDF 재무제표 리포트',
                'upgrade.feat5': '클라우드 저장 · 기기 간 동기화',
                'upgrade.cta': 'Pro 시작하기',
                'upgrade.note': '언제든지 취소 가능 · 구독 취소 후 기간 만료까지 이용',

                // 인증 모달 — 정적 텍스트 (data-i18n)
                'auth.google': 'Google로 시작하기',
                'auth.or': '또는',
                'auth.email_ph': '이메일',
                'auth.password_ph': '비밀번호',
                'auth.sign_in': '로그인',
                'auth.no_account': '계정이 없으신가요?',
                'auth.sign_up_link': '회원가입',
                'auth.sign_up': '회원가입',
                'auth.have_account': '이미 계정이 있으신가요?',
                'auth.sign_in_link': '로그인',
                'auth.forgot': '비밀번호를 잊으셨나요?',
                'auth.terms_prefix': '로그인 시 ',
                'auth.terms_link': '이용약관',
                'auth.terms_mid': '과 ',
                'auth.privacy_link': '개인정보처리방침',
                'auth.terms_suffix': '에 동의하는 것으로 간주합니다.',
                // 인증 동적 메시지 (JS에서 i18n.t() 사용)
                'auth.err.empty': '이메일과 비밀번호를 입력해주세요.',
                'auth.err.short_pw': '비밀번호는 6자 이상이어야 합니다.',
                'auth.err.no_email': '이메일을 입력 후 클릭해주세요.',
                'auth.reset_sent': '✅ 재설정 이메일을 보냈어요! 메일함을 확인해주세요.',
                'auth.signout_confirm': '로그아웃 하시겠습니까?',
                'auth.verify.title': '📧 이메일 인증이 필요해요',
                'auth.verify.done': '인증 완료',
                'auth.verify.resend': '메일 다시 보내기',
                'auth.verify.other': '다른 계정으로 로그인',
                'auth.verify.not_yet': '아직 인증이 확인되지 않았어요. 메일의 링크를 먼저 눌러 주세요.',
                'auth.verify.resent': '인증 메일을 다시 보냈어요.',
                'auth.verify.retry': '잠시 후 다시 시도해 주세요.',
                'auth.firebase.user-not-found': '등록되지 않은 이메일이에요.',
                'auth.firebase.wrong-password': '비밀번호가 틀렸어요.',
                'auth.firebase.email-in-use': '이미 사용 중인 이메일이에요.',
                'auth.firebase.invalid-email': '올바른 이메일 형식이 아니에요.',
                'auth.firebase.weak-password': '비밀번호가 너무 약해요. (6자 이상)',
                'auth.firebase.popup-closed': '로그인 창이 닫혔어요. 다시 시도해주세요.',
                'auth.firebase.network': '네트워크 오류예요. 인터넷 연결을 확인해주세요.',
                'auth.firebase.default': '오류가 발생했어요. 다시 시도해주세요.',

                // 법적 문서 링크 (언어별 href)
                'footer.terms_href': 'terms-of-service.html',
                'footer.privacy_href': 'privacy-policy.html',
                'footer.refund_href': 'refund-policy.html',
                'footer.terms_label': '이용약관',
                'footer.privacy_label': '개인정보처리방침',
                'footer.refund_label': '환불정책',

                // 저장 유도 배너
                'save.nudge_text': '지금 입력한 데이터는 이 기기에만 저장돼요.',
                'save.nudge_btn': '로그인하고 클라우드에 저장',

                // 사이드바 / 모바일 하단 바
                'bn.journal': '장부',
                'bn.reports': '보고서',
                'sidebar.sign_out': '로그아웃',
                'sidebar.delete_account': '계정삭제',
                'sidebar.loading': '로딩 중...',

                // 분개 모달
                'journal.modal_title': '분개 작성',
                'journal.edit_modal_title': '분개 수정',
                'journal.entries_label': '분개 내역',
                'journal.entries_edit_label': '분개 내역 수정',
                'journal.debit_select': '차변 계정 선택',
                'journal.credit_select': '대변 계정 선택',
                'journal.debit_placeholder': '차변 금액',
                'journal.credit_placeholder': '대변 금액',
                'journal.debit_total': '차변 합계:',
                'journal.credit_total': '대변 합계:',
                'journal.add_row': '+ 분개 추가',
                'journal.save_edit': '수정 저장',
                'journal.balanced': '✅ 균형',
                'journal.unbalanced_status': '❌ 불균형',
                'journal.no_entries': '분개 내역이 없습니다.',
                'journal.no_transactions': '아직 거래가 없습니다.',
                'journal.apply_all': '전체 일괄적용',
                'journal.debit_select_full': '차변 계정 선택 (자산, 비용)',
                'journal.credit_select_full': '대변 계정 선택 (부채, 자본, 수익)',
                'journal.edit': '수정',
                'journal.delete': '삭제',

                // Neo AI 패널
                'neo.panel_title': '네오에게 물어보세요',
                'neo.panel_subtitle': '회계 질문은 언제든지',
                'neo.panel_placeholder': '예: 복식부기란 무엇인가요?',

                // 설정 탭
                'settings.title': '설정',
                'settings.subtitle': '계정 및 앱 설정을 관리합니다.',
                'settings.account_info': '계정 정보',
                'settings.loading': '로딩 중...',
                'settings.session': '세션',
                'settings.sign_out': '로그아웃',
                'settings.sign_out_desc': '현재 기기에서 로그아웃합니다. 데이터는 유지됩니다.',
                'settings.recovery_title': '데이터 복구',
            'settings.recovery_desc': '현재 저장 영역의 로컬 사본과 미동기화 기록을 파일로 보존합니다. 자동 복원은 하지 않습니다.',
            'settings.recovery_export': '복구 파일 내려받기',
            'settings.danger_zone': '위험 구역',
                'settings.delete_account': '계정 삭제',
                'settings.delete_account_desc': '계정을 삭제하면 모든 데이터(분개장, 계정과목, 재무제표 등)가 영구적으로 삭제되며 복구할 수 없습니다.',
                'settings.no_name': '이름 없음',
                'settings.subscription': '구독',
                'settings.sub_plan_free': '무료',
                'settings.sub_plan_pro': 'Pro',
                'settings.sub_active': '이용 중',
                'settings.sub_canceled': '취소됨',
                'settings.sub_past_due': '결제 지연',
                'settings.sub_expires': '이용 만료일',
                'settings.sub_renews': '다음 결제일',
                'settings.sub_manage_btn': '구독 관리',
                'settings.sub_upgrade_btn': 'Pro로 업그레이드',
                'settings.sub_cancel_note': '구독 취소는 위 구독 관리에서 진행하세요. 계정 삭제로 구독이 자동 취소되지 않습니다.',

                // FAQ 탭
                'faq.title': 'FAQ & 지원',
                'faq.subtitle': '자주 묻는 질문과 지원 안내입니다.',
                'faq.q1': '데이터는 어디에 저장되나요?',
                'faq.a1': '로그인하지 않으면 데이터는 이 기기의 브라우저에만 저장됩니다. Google 계정으로 로그인하면 클라우드(Firebase)에 안전하게 동기화되어 여러 기기에서 사용할 수 있습니다.',
                'faq.q2': '무료로 계속 사용할 수 있나요?',
                'faq.a2': '무료 플랜에서도 복식부기와 일반 분개를 무제한 이용할 수 있습니다. AI 채팅은 Free 일 30회, Pro 일 50회이며 PDF 내보내기 등 고급 기능은 Pro에서 제공됩니다.',
                'faq.q3': '데이터를 내보낼 수 있나요?',
                'faq.a3': 'Excel(.xlsx) 및 PDF 내보내기를 지원합니다. 재무제표 탭에서 내보내기 버튼을 이용해주세요.',
                'faq.q4': '스마트 입력(AI)은 어떻게 동작하나요?',
                'faq.a4': '거래 내용을 자연어로 입력하면 AI 네오가 차변/대변 계정과목과 금액을 자동으로 추천해줍니다. 확인 후 저장하면 분개장에 기록됩니다.',
                'faq.q5': '여러 회계연도를 관리할 수 있나요?',
                'faq.a5': '네, 상단의 연도 선택기에서 회계연도를 변경할 수 있습니다. 연말공시 탭에서 연도별 재무보고서도 생성할 수 있습니다.',
                'faq.contact_title': '더 궁금한 점이 있으신가요?',
                'faq.contact_desc': '아래 이메일로 문의해주시면 빠르게 답변드리겠습니다.',

                // 파일 가져오기 탭
                'fi.title': '파일 가져오기',
                'fi.subtitle': 'Excel, CSV 파일을 업로드하면 AI가 자동으로 복식부기 형태로 변환합니다.',
                'fi.drag_drop': '파일을 드래그 앤 드롭하거나 클릭하여 선택하세요',
                'fi.supported': '지원 형식: CSV, Excel (.xlsx, .xls) | 최대 크기: 10MB',
                'fi.select_btn': '파일 선택하기',
                'fi.sample_csv': '테스트용 CSV 파일',
                'fi.sample_excel': '테스트용 Excel 생성',
                'fi.preview_title': '파일 미리보기',
                'fi.mapping_title': '컬럼 매핑 설정',
                'fi.date_col': '날짜 컬럼',
                'fi.desc_col': '내용 컬럼',
                'fi.withdrawal_col': '지급 컬럼 (지출)',
                'fi.deposit_col': '입금 컬럼 (수입)',
                'fi.help_title': '스마트 매핑 도움말',
                'fi.help_withdrawal': '출금, 지출, 차변 등 → 자동으로 지출 처리',
                'fi.help_deposit': '입금, 수입, 대변 등 → 자동으로 수입 처리',
                'fi.help_either': '둘 중 하나만 선택해도 변환 가능합니다!',
                'fi.convert_btn': '복식부기로 변환하기',
                'fi.result_title': '변환 완료',
                'fi.view_journal': '분개장에서 확인하기',
                'fi.apply_all': '전체 일괄적용',

                // 원장 탭 + JS
                'ledger.title': '총계정원장',
                'ledger.select_placeholder': '계정을 선택하세요',
                'ledger.select_prompt': '계정을 선택해주세요.',
                'ledger.no_entries': '거래 내역이 없습니다.',
                'ledger.table_date': '날짜',
                'ledger.table_desc': '적요',
                'ledger.table_debit': '차변',
                'ledger.table_credit': '대변',
                'ledger.table_balance': '잔액',
                'ledger.suffix': '원장',

                // 재무제표 탭
                'reports.backup': '백업',
                'reports.reset': '초기화',
                'reports.balance_sheet_title': '대차대조표',
                'reports.income_title': '손익계산서',
                'reports.summary_title': '재무 요약 리포트',
                'reports.key_metrics': '주요 재무 지표',
                'reports.monthly_status': '월별 수지 현황',
                'reports.budget_comparison': '예산 대비 실적 (향후 기능)',
                'reports.budget_pending': '예산 설정 기능을 준비 중입니다.',
                'reports.ads_area': '광고 영역',

                // 재무제표 JS 동적 문자열
                'stmt.balance_sheet': '대차대조표',
                'stmt.income_statement': '손익계산서',
                'stmt.assets': '자산',
                'stmt.assets_total': '자산 총계',
                'stmt.liabilities': '부채',
                'stmt.liabilities_total': '부채 총계',
                'stmt.equity': '자본',
                'stmt.equity_total': '자본 총계',
                'stmt.net_income': '당기순이익',
                'stmt.revenue': '수익',
                'stmt.revenue_total': '수익 총계',
                'stmt.expenses': '비용',
                'stmt.expenses_total': '비용 총계',
                'stmt.no_data': '아직 데이터가 없습니다.',
                'stmt.society_title': '단체 보고서',

                // 연말공시 탭
                'ar.title': '연말 공시용 보고서 생성',
                'ar.subtitle': '학회 홈페이지에 바로 올릴 수 있는 연말 재무보고서를 자동 생성해드립니다!',
                'ar.setup_title': '공시 정보 설정',
                'ar.std_label': '🌍 회계기준',
                'ar.std_kifrs': 'K-IFRS (한국채택국제회계기준)',
                'ar.std_sme': 'IFRS for SMEs (중소기업국제재무보고기준)',
                'ar.std_gaap': 'US GAAP (미국회계기준)',
                'ar.std_custom': '기타 (자체기준)',
                'ar.currency_label': '💱 보고통화',
                'ar.cur_krw': 'KRW (₩) - 한국 원화',
                'ar.cur_usd': 'USD ($) - 미국 달러',
                'ar.cur_eur': 'EUR (€) - 유로',
                'ar.cur_gbp': 'GBP (£) - 영국 파운드',
                'ar.cur_cad': 'CAD (C$) - 캐나다 달러',
                'ar.cur_aud': 'AUD (A$) - 호주 달러',
                'ar.org_name': '기관/단체/학회명',
                'ar.org_placeholder': '예: 한국○○학회, △△연구소, ××재단',
                'ar.year': '보고 연도',
                'ar.type': '공시 유형',
                'ar.type_annual': '연말 재무공시',
                'ar.type_general': '정기총회용',
                'ar.type_audit': '감사보고용',
                'ar.type_govt': '정부제출용',
                'ar.type_esg': '🌿 ESG 통합보고서',
                'ar.president': '기관장명 (선택)',
                'ar.treasurer': '담당자명 (선택)',
                'ar.generate_btn': '🚀 연말 공시 홈페이지 생성',
                'ar.preview_title': '📱 생성된 공시 페이지 미리보기',
                'ar.download_html': '📄 HTML 다운로드',
                'ar.copy_html': '📋 HTML 복사',
                'ar.open_window': '🔍 새창에서 보기',
                'ar.guide_title': '📖 사용 가이드',
                'ar.step1_title': '정보 입력',
                'ar.step1_desc': '기관명, 보고연도, 담당자 정보를 입력하세요',
                'ar.step2_title': '자동 생성',
                'ar.step2_desc': '회계 데이터를 바탕으로 공시용 웹페이지가 자동 생성됩니다',
                'ar.step3_title': '홈페이지 적용',
                'ar.step3_desc': '생성된 HTML 파일을 학회 홈페이지에 업로드하면 완료!',
                'ar.feat_title': '✨ 주요 특징',
                'ar.feat1': '📱 모바일 반응형 디자인',
                'ar.feat2': '🎨 전문적인 디자인 템플릿',
                'ar.feat3': '📊 대화형 차트 및 그래프',
                'ar.feat4': '🔍 검색엔진 최적화 (SEO)',
                'ar.feat5': '📋 접근성 표준 준수',
                'ar.feat6': '💾 오프라인에서도 작동',

                // 튜토리얼 탭
                'tut.title': '회계 튜토리얼',
                'tut.subtitle': '네오가 단계별로 쉽게 알려드려요. 이론 학습 후 바로 네오젠에서 실습해보세요.',
                'tut.basic': '기초 과정',
                'tut.advanced': '실무 과정',
                'tut.card1_title': '1. 복식부기란 무엇인가요?',
                'tut.card1_desc': '차변과 대변의 기본 개념부터 복식부기의 원리까지',
                'tut.card1_btn': '학습 시작하기',
                'tut.card2_title': '2. 계정과목 이해하기',
                'tut.card2_desc': '자산, 부채, 자본, 수익, 비용의 5가지 계정 분류',
                'tut.card2_btn': '학습하기',
                'tut.card3_title': '3. 분개 작성 실습',
                'tut.card3_desc': '실제 거래 사례로 분개 작성하는 방법 배우기',
                'tut.card3_btn': '실습하기',
                'tut.adv_title': '학회 회계 실무',
                'tut.adv_desc': '회비 관리, 행사비 처리, 후원금 회계 처리법',
                'tut.adv_btn': '전문과정',
                'tut.solo_title': '개인사업자 기초',
                'tut.solo_desc': '매출 관리, 경비 처리, 세금 계산의 기초',
                'tut.solo_btn': '사업자 과정',
                'tut.disc_title': '투명성 공시',
                'tut.disc_desc': '연말 공시 보고서 작성과 투명 경영 실무',
                'tut.disc_btn': '고급과정',
                'tut.neo_title': '네오와 함께 배우기',
                'tut.neo_desc': '단계별 맞춤 학습으로 회계 전문가가 되어보세요',
                'tut.tile1_title': '진도 관리',
                'tut.tile1_desc': '학습 진도를 체크하고 다음 단계 안내',
                'tut.tile2_title': '실시간 도움',
                'tut.tile2_desc': '막히는 부분이 있으면 즉시 설명',
                'tut.tile3_title': '맞춤 실습',
                'tut.tile3_desc': '배운 내용을 바로 네오젠에서 실습',
                'tut.ad_text': '무료 회계 교육 - 광고 수익으로 운영됩니다',

                // JS 동적 메시지
                'accounts.no_accounts': '계정이 없습니다.',
                'accounts.duplicate_code': '이미 존재하는 계정코드입니다.',
                'accounts.added_ok': '계정이 추가되었습니다.',
                'si.required_fields': '거래 내용, 금액, 날짜를 모두 입력해주세요.',
                'main.reset_confirm1': '⚠️ 입력된 거래 데이터를 초기화하시겠습니까?\n\n다음 데이터가 삭제됩니다:\n• 모든 분개 내역 (거래 기록)\n• 계정별 잔액 (0원으로 리셋)\n• 학습된 AI 패턴\n• AI 성능 데이터\n\n✅ 계정과목 구조는 그대로 유지됩니다!\n이 작업은 되돌릴 수 없습니다!',
                'main.reset_confirm2': '정말로 모든 데이터를 삭제하시겠습니까?\n마지막 확인입니다!',
                'main.reset_error': '초기화 중 오류가 발생했습니다: ',
                'main.backup_ok': '💾 엑셀 백업 파일이 다운로드되었습니다!',
                'main.backup_error': '백업 파일 생성 중 오류가 발생했습니다.',
                'main.update_error': '페이지 업데이트 중 오류가 발생했습니다: ',
                'main.test_data_confirm': '테스트 데이터를 로드하시겠습니까? 기존 데이터는 삭제됩니다.',
                'main.test_data_ok': '테스트 데이터가 로드되었습니다!',
                'main.accounts_exist': '이미 계정과목이 존재합니다.',
                'main.accounts_created': '✅ 기본 계정과목이 생성되었습니다!',
                'main.data_mismatch': '⚠️ 데이터 불일치가 감지되었어요. 확인이 필요합니다!',
                'main.data_saved': '💾 데이터가 안전하게 저장되었어요!',
                'main.go_home': '🏠 네오젠 홈으로 돌아왔어요! 환영합니다! ✨',
                'main.all_updated': '🎉 모든 데이터가 실시간으로 업데이트되었어요!<br>📊 대시보드, 📋 재무제표, 📚 총계정원장까지 모두 최신 상태입니다!',
                'ar.data_updated': '📄 연말공시도 최신 데이터로 업데이트되었어요!',
                'neo.coming_soon_msg': '🚧 <strong>{feature}</strong>가 곧 출시됩니다!<br>✨ 더 나은 기능으로 찾아뵐게요!',
                'si.streak_tip': '와! 연속으로 잘하고 계시네요! 🔥<br>이제 재무제표도 확인해보세요!',
                'si.first_entry': '첫 번째 거래 입력 완료! 🎉<br>이제 패턴을 학습해서 다음엔 더 빨라질 거예요!',
                'si.analyzing_file': '🚀 파일을 분석 중이에요!<br>잠시만 기다려주세요...',
                'si.cols_all_ok': '🎉 완벽해요!<br>{count}개 컬럼을 모두 인식했어요!',
                'si.cols_partial': '⚠️ 컬럼이 {count}개만 인식되었어요<br>CSV 형식을 확인해주세요!',
                'si.auto_mapped': '🎯 자동 매핑 완료!<br>{result}',
                'si.required_cols_tip': '⚠️ 최소 날짜와 내용은 필수예요<br>컬럼을 확인해주세요!',
                'si.convert_ok': '🎉 변환 완료!<br>{count}개의 분개가 생성되었어요!',
                'si.sample_downloaded': '📊 테스트용 Excel 파일이 다운로드되었어요!<br>이 파일로 업로드 테스트를 해보세요!',
                'ai.accuracy': '🎯 AI 정확도: {pct}%<br>계속 학습하고 있어요!',
                'pay.sales_soon': '💎 Pro 이용권 판매를 준비하고 있어요.<br>곧 오픈할게요! 그동안 무료 플랜으로 이용해 주세요.',
                'pay.module_error': '결제 모듈을 불러오지 못했어요. 페이지를 새로고침 후 다시 시도해 주세요.',
                'pay.info_error': '결제 정보를 불러오지 못했어요. 페이지를 새로고침 후 다시 시도해 주세요.',
                'pay.process_error': '결제를 처리하지 못했어요. 잠시 후 다시 시도해 주세요.',
                'pay.success': '🎉 결제가 완료됐어요! Pro 이용권이 적용되고 있어요. 잠시 후 새로고침해 주세요.',
                'pay.error_alert': '결제 오류: ',
                'pay.error_unknown': '알 수 없는 오류',
                'pay.bank_guide': '입금자명 <b>{code}</b>로 입금해 주시면 확인 후 Pro를 적용해 드릴게요!',
                'pay.cancelled': '결제를 취소했어요.',
                'pay.sub_login': '구독 관리는 로그인 후 이용하실 수 있어요.',
                'pay.sub_loading': '구독 관리 페이지를 불러오는 중이에요...',
                'pay.sub_none': '웹 구독 이력이 없어요. App Store 또는 Google Play 구독은 해당 스토어에서 관리해 주세요.',
                'pay.sub_error': '구독 관리 페이지를 열지 못했어요. 잠시 후 다시 시도해 주세요.',

                // 앱 헤더
                'app.title': '네오젠',
                'app.subtitle': '스마트 AI 부기 어시스턴트',

                // 나머지 네비게이션 버튼
                'nav.file_import': '📂 파일가져오기',
                'nav.tutorial': '📚 회계배우기',
                'nav.faq_support': '💬 FAQ & 지원',
                'nav.settings_btn': '⚙️ 설정',

                // Neo 버블 / 검색 UI
                'neo.searching': '🤖 네오가 답변을 준비 중입니다...',
                'neo.send': '전송',
                'neo.login_required': 'AI를 이용하려면 로그인해 주세요.',
                'neo.limit_error': '오늘의 AI 이용 한도에 도달했습니다.',
                'neo.request_error': 'AI 응답을 받지 못했습니다. 잠시 후 다시 시도해 주세요.',
                'neo.answer_header': '🤖 <strong>네오의 답변:</strong><br><br>',
                'neo.after_search': '도움이 되셨나요? 😊<br>더 궁금한 게 있으시면 언제든 물어보세요!',
                'neo.welcome.0': '안녕하세요! 네오입니다 ✨<br>AI 기반 스마트 회계를 도와드릴게요!',
                'neo.welcome.1': '반가워요! 저는 네오예요 🤖<br>회계가 어려우시면 언제든 물어보세요!',
                'neo.welcome.2': '네오가 도착했어요! 🚀<br>스마트한 회계 관리를 시작해볼까요?',
                'neo.idle_tip': '아직 기능을 사용해보지 않으셨네요? 😊<br>🚀 <strong>AI 스마트 입력</strong>부터 시작해보세요!',

                // 분개 alert/confirm
                'journal.unbalanced': '차변과 대변의 합계가 일치하지 않습니다.',
                'journal.no_entry_rows': '분개 내역을 입력해주세요.',
                'journal.saved_ok': '분개가 저장되었습니다.',
                'journal.delete_confirm': '이 분개를 삭제하시겠습니까?',
                'journal.edited_ok': '분개가 성공적으로 수정되었습니다! 🎉',
                'journal.no_pending': '적용할 분개 내역이 없습니다.\n먼저 파일을 가져오거나 분개를 입력해주세요.',
                'journal.batch_confirm': '🔄 전체 시스템 일괄 적용을 시작하시겠습니까?\n\n📋 처리 내용:\n• 총 {count}개의 분개 내역 적용\n• 🏦 총계정원장 업데이트\n• 📊 재무제표 자동 생성 (대차대조표, 손익계산서)\n• 📈 대시보드 실시간 반영\n• 💼 계정관리 잔액 업데이트\n• 🌐 연말공시 데이터 동기화\n\n✨ 모든 페이지가 완전히 동기화됩니다!\n이 작업은 몇 초 정도 소요됩니다.',
                'journal.batch_error': '일괄 적용 중 오류가 발생했습니다: ',
                'journal.no_patterns_msg': '아직 학습된 패턴이 없습니다. 거래를 입력하시면 패턴을 학습합니다.',

                // 재무제표 export alert

                // 프리미엄 기능명
                'feature.pdf_export': 'PDF 내보내기',
                'feature.excel_export': 'Excel 내보내기',
                'feature.annual_download': '연말공시 다운로드',

                // 재무 요약 지표 레이블
                'reports.metric_assets': '총 자산',
                'reports.metric_net_assets': '순자산 (자본)',
                'reports.metric_net_income': '당기순이익',
                'reports.metric_current_ratio': '유동비율',
                'reports.metric_profit_margin': '순이익률',
                'reports.metric_revenue': '총 수익',
                'reports.metric_expenses': '총 비용',
                'reports.metric_net_balance': '순수지',
                'reports.metric_profitability': '수익성',
                'reports.surplus': '흑자 운영',
                'reports.deficit': '적자 운영',
                'reports.last_txn_date': '최근 거래일',

                'reports.pdf_ok': 'PDF 파일이 다운로드되었습니다!',
                'reports.pdf_error': 'PDF 생성 중 오류가 발생했습니다.',
                'reports.excel_ok': '엑셀 파일이 다운로드되었습니다!',
                'reports.excel_error': '엑셀 생성 중 오류가 발생했습니다.',

                // 연말공시 alert
                'ar.required_org': '기관/단체/학회명을 입력해주세요.',
                'ar.no_page': '먼저 공시 페이지를 생성해주세요.',
                'ar.download_ok': 'HTML 파일이 다운로드되었습니다!\n\n학회 홈페이지에 업로드하시면 됩니다.',
                'ar.copy_ok': 'HTML 코드가 클립보드에 복사되었습니다!\n\n홈페이지 편집기에 붙여넣기 하시면 됩니다.',
                'ar.copy_ok_short': 'HTML 코드가 복사되었습니다!',

                // 스마트입력 / 파일가져오기 alert
                'si.no_recommendation': '추천 결과가 없습니다.',
                'si.no_file': '파일을 선택해주세요.',
                'si.file_too_large': '파일 크기가 10MB를 초과합니다. 더 작은 파일을 선택해주세요.',
                'si.invalid_format': '지원하지 않는 파일 형식입니다. CSV 또는 Excel 파일을 선택해주세요.',
                'si.read_error': '파일을 읽는 중 오류가 발생했습니다.',
                'si.csv_no_data': 'CSV 파일에서 데이터를 찾을 수 없습니다.',
                'si.csv_parse_error': 'CSV 파일을 분석하는 중 오류가 발생했습니다: ',
                'si.excel_no_data': '엑셀 파일에 데이터가 없습니다.',
                'si.excel_too_few_rows': '엑셀 파일에 충분한 데이터가 없습니다. 최소 헤더와 1개 행이 필요합니다.',
                'si.excel_parse_error': 'Excel 파일을 분석하는 중 오류가 발생했습니다: ',
                'si.no_upload': '먼저 파일을 업로드해주세요.',
                'si.required_columns': '날짜와 내용 컬럼은 필수 선택 항목입니다.',
                'si.required_amount_col': '지급 또는 입금 컬럼 중 최소 하나는 선택해야 합니다.',
                'si.excel_export_error': 'Excel 파일 생성 중 오류가 발생했습니다.',
                'si.select_col': '선택하세요',
                'si.empty_col': '(빈 컬럼)',
                'si.col_label': '{n}열',
                'pay.processing': '처리 중...',
                'pay.copy': '복사',
                'pay.copied': '복사됨'
            },

            en: {
                'export.journal_id': 'Journal ID',
                'si.distinct_columns': "Choose distinct columns for date, description, withdrawal and deposit.",
                'si.import_skipped': "Skipped {n} rows already saved from this preview.",
                'si.failed_rows': "Rows requiring review (including header): {rows}",
                'journal.invalid_lines': "Use valid accounts and positive amounts, and ensure debits equal credits. Existing transactions were not changed.",
                'si.import_review': "{n} rows were not saved. Review the source file and chart of accounts. Successful rows were saved; importing the entire file again may create duplicates.",
                'neo.guide.0': "💡 Tip: Detailed transaction descriptions can improve classification.",
                'neo.guide.1': "🎯 Neo can learn from your saved transaction patterns.",
                'neo.guide.2': "📊 Check your automatically generated financial statements.",
                'neo.guide.3': "🔍 Search for accounting terms you want to learn.",
                'neo.guide.4': "👋 Welcome to NeoGen!<br>🚀 Start with <strong>AI Smart Input</strong>.",
                'neo.guide.5': "💡 Enter transaction details to receive a <strong>suggested journal entry</strong>.",
                'neo.guide.6': "📝 This is your journal.<br>Review all your transactions here.",
                'neo.guide.7': "📊 Manage your chart of accounts.<br>Add or edit accounts here.",
                'neo.guide.8': "📈 This is your general ledger.<br>Review transactions for a selected account.",
                'neo.guide.9': "📋 Review financial statements.<br>Pro users can export PDF or Excel reports.",
                'neo.guide.10': "🌟 Prepare year-end disclosures to support organizational transparency.",
                'neo.guide.11': "💡 <strong>Tip:</strong> Describe the transaction clearly, including the amount.",
                'neo.guide.12': "🎯 <strong>Tip:</strong> Accurate amounts and descriptions help classification.",
                'neo.guide.13': "✨ <strong>Tip:</strong> Include the counterparty when relevant.",
                'neo.guide.14': "🚀 <strong>Tip:</strong> Saved patterns can speed up recurring transactions.",
                'neo.guide.15': "📝 <strong>Tip:</strong> Double-click a journal entry to edit it.",
                'neo.guide.16': "🔍 <strong>Tip:</strong> Entries are sorted by date for easy review.",
                'neo.guide.17': "💼 <strong>Tip:</strong> Review entries regularly to reduce errors.",
                'neo.guide.18': "📊 <strong>Tip:</strong> Add frequently used accounts first.",
                'neo.guide.19': "🎯 <strong>Tip:</strong> Associations may find membership income and event expense accounts useful.",
                'neo.guide.20': "✨ <strong>Tip:</strong> Use clear account names for easier searching.",
                'neo.guide.21': "📈 <strong>Tip:</strong> Review your cash account regularly.",
                'neo.guide.22': "💰 <strong>Tip:</strong> Review unexpected negative balances.",
                'neo.guide.23': "🔍 <strong>Tip:</strong> Monthly patterns can help budget planning.",
                'neo.guide.24': "📋 <strong>No data yet.</strong><br>Enter a transaction using AI Smart Input.",
                'neo.guide.25': "📊 <strong>Financial statements ready!</strong> Pro users can export a PDF for meetings.",
                'neo.guide.26': "💼 <strong>Tip:</strong> Regular financial reports help you understand your organization.",
                'neo.guide.27': "🌟 <strong>Year-end disclosures</strong> can support transparency.",
                'neo.guide.28': "🏆 <strong>NeoGen feature:</strong> Generate a disclosure page for your organization.",
                'neo.guide.29': "💡 <strong>Tip:</strong> Publish reviewed disclosures on your website.",
                'neo.guide.30': "😊 Hello! How is your bookkeeping going?<br>Ask a question anytime.",
                'neo.guide.31': "🚀 Have you tried AI Smart Input?<br>It can simplify transaction entry.",
                'neo.guide.32': "💙 How is NeoGen working for you?<br>Share feedback on features you need.",
                'neo.guide.33': "⭐ Keep up the good work on transparent bookkeeping.",
                'neo.guide.34': "Accounting tutorial",
                'neo.suggest.0': "What is double-entry bookkeeping?",
                'neo.suggest.1': "How to write a journal entry",
                'neo.suggest.2': "Balance sheet",
                'neo.suggest.3': "Income statement",
                'neo.suggest.4': "Asset accounts",
                'neo.suggest.5': "Liability accounts",
                'neo.suggest.6': "Revenue accounts",
                'neo.suggest.7': "Expense accounts",
                'neo.suggest.8': "Accounting principles",
                'neo.suggest.9': "How to read financial statements",
                'neo.suggest.10': "Association accounting",
                'neo.suggest.11': "Organization accounting",
                'neo.report_count': "🎉 <strong>{n} transactions recorded!</strong> Keep reviewing your books.",
                'journal.select_account': "Select account",
                'journal.batch_progress': "Applying entries across the system...",
                'journal.batch_sync': "🔄 Synchronizing the dashboard, accounts, ledger,<br>📊 financial statements and annual disclosure...",
                'journal.batch_result': "🎉 Batch apply complete!\n\n📊 Results:\n• ✅ Successful: {ok} journal entries\n• ❌ Failed: {errors} entries\n• 💼 Accounts processed: {accounts}\n\n🔄 Dashboard, accounts, ledger, financial statements and annual disclosure updated.",
                'si.success_0': "Analysis complete! 🎉 Review the suggested journal entry.",
                'si.success_1': "Great! AI has classified the transaction. ✨",
                'si.success_2': "Well done! Your accounting skills are growing. 💪",
                'si.success_3': "Excellent! Save and enter your next transaction. 🚀",
                'si.reason_0': "Income-related keywords detected",
                'si.reason_1': "Association income keywords detected",
                'si.reason_2': "Office supplies keywords detected",
                'si.reason_3': "Venue or rental keywords detected",
                'si.reason_4': "Telecommunications keywords detected",
                'si.reason_5': "Meal or snack keywords detected",
                'si.reason_6': "Transport keywords detected",
                'si.reason_7': "Cash transaction keywords detected",
                'si.reason_8': "Income transaction selected",
                'si.reason_9': "Transfer or asset movement selected",
                'si.reason_10': "Default expense classification (manual review recommended)",
                'si.learned_reason': "Learned pattern (used {n} times)",
                'si.map_dateCol': "Date",
                'si.map_descCol': "Description",
                'si.map_withdrawalCol': "Withdrawal",
                'si.map_depositCol': "Deposit",
                'si.import_done': "File analysis complete!",
                'si.rows': "Total rows",
                'si.columns': "Total columns",
                'si.data_rows': "Data rows",
                'si.detected_columns': "Detected columns ({n})",
                'si.column_issue': "Column detection issue",
                'si.column_count': "Only {n} column(s) were detected.",
                'si.csv_delimiter': "The CSV delimiter may not be a comma.",
                'si.csv_save': "Open the file in Excel, choose Save As → CSV UTF-8, and try again.",
                'si.preview_rows': "Data preview",
                'si.more_rows': "... {n} more rows",
                'si.success_count': "Successful",
                'si.error_count': "Errors",
                'si.processed_count': "Total processed",
                'si.classified': "AI analyzed the transactions and classified the accounts automatically!",
                'si.reason_label': "Classification rationale",
                'si.sample_type': "Type",
                'si.sample_sheet': "Accounting Data",
                'si.saved_all': "Journal entry saved! Neo learned this pattern. 🧠\n\nAll pages have been updated! ✨",
                'export.title': "NeoGen Financial Report",
                'export.date': "Generated on",
                'export.overview': "Financial Overview",
                'export.recent': "Recent Transactions",
                'export.debit': "Debit",
                'export.credit': "Credit",
                'export.item': "Item",
                'export.accounts_sheet': "Chart of Accounts",
                'export.journal_sheet': "Journal",
                'export.summary_sheet': "Financial Summary",
                // Header & Navigation
                'header.title': '🤖 NeoGen AI Accounting',
                'header.subtitle': 'Smart Accounting Management System Powered by AI',
                'nav.dashboard': '📊 Dashboard',
                'nav.accounts': '📋 Chart of Accounts',
                'nav.journal': '📝 Journal Entries',
                'nav.ledger': '📚 General Ledger',
                'nav.reports': '📊 Financial Reports',
                'nav.smart_input': '🤖 Smart Input',
                'nav.annual_report': '🌐 Annual Disclosure',
                'nav.feedback': '💬 Feedback',

                // Dashboard
                'dashboard.financial_status': '📊 Financial Overview',
                'dashboard.total_assets': 'Total Assets',
                'dashboard.total_liabilities': 'Total Liabilities',
                'dashboard.net_assets': 'Net Assets',
                'dashboard.net_income': 'Net Income',
                'dashboard.recent_transactions': 'Recent Transactions',
                'dashboard.quick_actions': 'Quick Actions',
                'dashboard.no_transactions': 'No transactions yet.',

                // Accounts Management
                'accounts.title': 'Chart of Accounts',
                'accounts.add_account': 'Add Account',
                'accounts.account_code': 'Account Code',
                'accounts.account_name': 'Account Name',
                'accounts.account_type': 'Account Type',
                'accounts.balance': 'Balance',
                'accounts.actions': 'Actions',
                'accounts.select_type': 'Please select',
                'accounts.placeholder_code': 'e.g., 101',
                'accounts.placeholder_name': 'e.g., Cash',

                // Journal Entries
                'journal.title': 'Journal Entries',
                'journal.add_entry': 'Add Entry',
                'journal.date': 'Date',
                'journal.description': 'Description',
                'journal.debit_account': 'Debit Account',
                'journal.credit_account': 'Credit Account',
                'journal.amount': 'Amount',

                // Financial Reports
                'reports.title': 'Financial Reports',
                'reports.balance_sheet': 'Balance Sheet',
                'reports.income_statement': 'Income Statement',
                'reports.export_pdf': 'Download PDF',
                'reports.export_excel': 'Download Excel',
                'reports.print': 'Print',
                'reports.test_data': 'Test Data',

                // Common Messages
                'common.no_data': 'No data available.',
                'common.loading': 'Loading...',
                'common.save': 'Save',
                'common.cancel': 'Cancel',
                'common.edit': 'Edit',
                'common.delete': 'Delete',

                // Feedback & Contact
                'feedback.title': '💬 Feedback & Contact',
                'feedback.name': 'Name',
                'feedback.email': 'Email',
                'feedback.type': 'Inquiry Type',
                'feedback.message': 'Message',
                'feedback.type_bug': 'Bug Report',
                'feedback.type_feature': 'Feature Request',
                'feedback.type_question': 'Usage Question',
                'feedback.type_business': 'Business Inquiry',
                'feedback.type_other': 'Other',
                'feedback.select_type': 'Please select',
                'feedback.submit': 'Submit',
                'feedback.placeholder_name': 'Enter your name',
                'feedback.placeholder_email': 'Enter your email address',
                'feedback.placeholder_message': 'Please describe your inquiry or feedback in detail',

                // NeoGen Introduction
                'intro.tagline': 'AI-Powered Smart Accounting Management System',
                'intro.description': 'Free double-entry bookkeeping solution for academic societies, organizations, and individuals',
                'intro.features': '🤖 AI Auto-Classification | 📊 Financial Reports | 🌐 Annual Disclosure | 💰 Free to Use',

                // Buttons
                'button.login': 'Sign In',
                'button.add': 'Add',
                'button.edit': 'Edit',
                'button.delete': 'Delete',
                'button.save': 'Save',
                'button.cancel': 'Cancel',
                'button.export_pdf': 'Export PDF',
                'button.export_excel': 'Export Excel',
                'button.print': 'Print',
                'button.generate': 'Generate',
                'button.download': 'Download',
                'button.analyze': 'AI Analysis',
                'button.apply': 'Apply',

                // Messages
                'message.welcome': 'Welcome to NeoGen AI Accounting!',
                'message.data_saved': 'Data has been saved successfully.',
                'message.error_occurred': 'An error occurred.',
                'message.no_data': 'No data available.',
                'message.beta_service': '⚠️ Beta Service',

                // Form Labels
                'form.account_code': 'Account Code',
                'form.account_name': 'Account Name',
                'form.account_type': 'Account Type',
                'form.date': 'Date',
                'form.description': 'Description',
                'form.amount': 'Amount',
                'form.debit': 'Debit',
                'form.credit': 'Credit',

                // Account Types
                'account_type.asset': 'Assets',
                'account_type.liability': 'Liabilities',
                'account_type.equity': 'Equity',
                'account_type.revenue': 'Revenue',
                'account_type.expense': 'Expenses',

                // Reports
                'report.balance_sheet': 'Balance Sheet',
                'report.income_statement': 'Income Statement',
                'report.trial_balance': 'Trial Balance',
                'report.cash_flow': 'Cash Flow Statement',

                // Footer
                'footer.copyright': '© 2025 Zenithus Labs. All rights reserved.',
                'footer.domains': 'zenithus.co.kr | zenithuslabs.com',
                'footer.privacy_policy': 'Privacy Policy',
                'footer.terms_of_service': 'Terms of Service',
                'footer.beta': '⚠️ Beta',

                // v2 Sidebar Navigation
                'v2.nav.dashboard': 'Dashboard',
                'v2.nav.smart-input': 'Smart Input',
                'v2.nav.file-import': 'Import File',
                'v2.nav.accounts': 'Chart of Accounts',
                'v2.nav.journal': 'Journal',
                'v2.nav.ledger': 'Ledger',
                'v2.nav.reports': 'Reports',
                'v2.nav.annual-report': 'Annual Report',
                'v2.nav.tutorial': 'Learn Accounting',
                'v2.nav.faq': 'FAQ',
                'v2.nav.settings': 'Settings',

                // v2 Topbar page titles
                'v2.title.dashboard': 'Dashboard',
                'v2.title.smart-input': 'Smart Input',
                'v2.title.file-import': 'Import File',
                'v2.title.accounts': 'Chart of Accounts',
                'v2.title.journal': 'Journal',
                'v2.title.ledger': 'Ledger',
                'v2.title.reports': 'Reports',
                'v2.title.annual-report': 'Annual Report',
                'v2.title.tutorial': 'Learn Accounting',
                'v2.title.faq': 'FAQ',
                'v2.title.settings': 'Settings',

                // v2 Dashboard
                'v2.dash.net_assets': 'Net Assets',
                'v2.dash.total_assets': 'Total Assets',
                'v2.dash.total_liabilities': 'Total Liabilities',
                'v2.dash.net_income': 'Net Income',
                'v2.dash.btn_input': 'New Entry',
                'v2.dash.btn_journal': 'View Journal',
                'v2.dash.btn_reports': 'Reports',
                'v2.dash.btn_import': 'Import File',
                'v2.dash.chart_title': 'Monthly Summary',
                'v2.dash.income': 'Income',
                'v2.dash.expense': 'Expense',
                'v2.dash.chart_empty': 'Enter transactions to see the chart',
                'v2.dash.recent': 'Recent Transactions',
                'v2.dash.view_all': 'View All',
                'v2.dash.no_txn': 'No transactions yet.',

                // v2 Smart Input
                'v2.si.title': 'New Entry',
                'v2.si.step1': '1 — Basic Info',
                'v2.si.step2': '2 — Description',
                'v2.si.step3': '3 — Amount',
                'v2.si.date': 'Date',
                'v2.si.type': 'Transaction Type',
                'v2.si.type_auto': 'Auto Detect',
                'v2.si.type_income': 'Income',
                'v2.si.type_expense': 'Expense',
                'v2.si.type_transfer': 'Transfer',
                'v2.si.desc': 'Description',
                'v2.si.amount': 'Amount',
                'v2.si.analyze_btn': 'Get AI Recommendation',
                'v2.si.patterns': 'Learned Patterns',
                'v2.si.no_patterns': 'No patterns learned yet.',
                'v2.si.ai_panel': 'Neo AI Recommendation',
                'v2.si.ai_note': 'Review AI suggestion before applying.',
                'v2.si.apply': 'Apply',
                'v2.si.edit': 'Edit',
                'v2.si.reset': 'Reset',
                'v2.si.analyzing': 'Analyzing...',
                'v2.si.placeholder_desc': 'e.g. Office supplies, membership income, conference costs',
                'v2.si.desc_hint': 'The more detail you provide, the more accurate the AI recommendation.',
                'v2.si.placeholder_amount': 'Numbers only (e.g. 100000)',
                'v2.si.neo_search': 'NEO AI Account & Accounting Search',
                'v2.si.placeholder_neo_search': 'Search accounts, ask accounting questions...',
                'v2.si.ai_placeholder': 'Enter a transaction to get AI recommendations.',
                'v2.si.confidence': 'Confidence',

                // Upgrade modal
                'upgrade.title': 'Upgrade to Pro',
                'upgrade.subtitle': 'AI chat, financial reports, Excel export — unlock it all',
                'upgrade.monthly': 'Monthly',
                'upgrade.monthly_desc': 'Billed monthly',
                'upgrade.per_month': '/mo',
                'upgrade.yearly': 'Yearly',
                'upgrade.yearly_desc': '$99/yr · save $69/yr',
                'upgrade.per_month_billed': '/mo equiv.',
                'upgrade.save_badge': 'Save 41%',
                'upgrade.feat1': 'Neo AI chat — 50/day',
                'upgrade.feat2': 'Unlimited journal entries',
                'upgrade.feat3': 'Excel · CSV import & export',
                'upgrade.feat4': 'PDF financial report',
                'upgrade.feat5': 'Cloud save & sync',
                'upgrade.cta': 'Start Pro',
                'upgrade.note': 'Cancel anytime · access until period end',

                // Auth modal — static text (data-i18n)
                'auth.google': 'Sign in with Google',
                'auth.or': 'or',
                'auth.email_ph': 'Email',
                'auth.password_ph': 'Password',
                'auth.sign_in': 'Sign in',
                'auth.no_account': "Don't have an account?",
                'auth.sign_up_link': 'Sign up',
                'auth.sign_up': 'Sign up',
                'auth.have_account': 'Already have an account?',
                'auth.sign_in_link': 'Sign in',
                'auth.forgot': 'Forgot password?',
                'auth.terms_prefix': 'By signing in, you agree to our ',
                'auth.terms_link': 'Terms of Service',
                'auth.terms_mid': ' and ',
                'auth.privacy_link': 'Privacy Policy',
                'auth.terms_suffix': '.',
                // Auth dynamic messages (JS i18n.t())
                'auth.err.empty': 'Please enter your email and password.',
                'auth.err.short_pw': 'Password must be at least 6 characters.',
                'auth.err.no_email': 'Enter your email first, then click this button.',
                'auth.reset_sent': '✅ Reset email sent! Check your inbox.',
                'auth.signout_confirm': 'Are you sure you want to sign out?',
                'auth.verify.title': '📧 Please verify your email',
                'auth.verify.done': 'Done',
                'auth.verify.resend': 'Resend email',
                'auth.verify.other': 'Use another account',
                'auth.verify.not_yet': 'Not verified yet. Please click the link in the email first.',
                'auth.verify.resent': 'Verification email sent again.',
                'auth.verify.retry': 'Please try again in a moment.',
                'auth.firebase.user-not-found': 'No account found with this email.',
                'auth.firebase.wrong-password': 'Incorrect password.',
                'auth.firebase.email-in-use': 'This email is already registered.',
                'auth.firebase.invalid-email': 'Please enter a valid email address.',
                'auth.firebase.weak-password': 'Password is too weak. (min. 6 characters)',
                'auth.firebase.popup-closed': 'Sign-in window was closed. Please try again.',
                'auth.firebase.network': 'Network error. Please check your connection.',
                'auth.firebase.default': 'An error occurred. Please try again.',

                // Legal document links (language-specific hrefs)
                'footer.terms_href': 'terms-of-service-en.html',
                'footer.privacy_href': 'privacy-policy-en.html',
                'footer.refund_href': 'refund-policy-en.html',
                'footer.terms_label': 'Terms of Service',
                'footer.privacy_label': 'Privacy Policy',
                'footer.refund_label': 'Refund Policy',

                // Save nudge banner
                'save.nudge_text': 'Your data is currently stored only on this device. Sign in to save to the cloud.',
                'save.nudge_btn': 'Sign in to save to the cloud',

                // Sidebar / mobile bottom nav
                'bn.journal': 'Ledger',
                'bn.reports': 'Reports',
                'sidebar.sign_out': 'Sign out',
                'sidebar.delete_account': 'Delete account',
                'sidebar.loading': 'Loading...',

                // Journal modal
                'journal.modal_title': 'New Entry',
                'journal.edit_modal_title': 'Edit Entry',
                'journal.entries_label': 'Entry Lines',
                'journal.entries_edit_label': 'Edit Entry Lines',
                'journal.debit_select': 'Select debit account',
                'journal.credit_select': 'Select credit account',
                'journal.debit_placeholder': 'Debit amount',
                'journal.credit_placeholder': 'Credit amount',
                'journal.debit_total': 'Debit total:',
                'journal.credit_total': 'Credit total:',
                'journal.add_row': '+ Add line',
                'journal.save_edit': 'Save changes',
                'journal.balanced': '✅ Balanced',
                'journal.unbalanced_status': '❌ Unbalanced',
                'journal.no_entries': 'No journal entries yet.',
                'journal.no_transactions': 'No transactions yet.',
                'journal.apply_all': 'Apply all',
                'journal.debit_select_full': 'Debit account (Assets, Expenses)',
                'journal.credit_select_full': 'Credit account (Liabilities, Equity, Revenue)',
                'journal.edit': 'Edit',
                'journal.delete': 'Delete',

                // Neo AI panel
                'neo.panel_title': 'Ask Neo',
                'neo.panel_subtitle': 'Any accounting question, anytime',
                'neo.panel_placeholder': 'e.g. What is double-entry bookkeeping?',

                // Settings tab
                'settings.title': 'Settings',
                'settings.subtitle': 'Manage your account and app settings.',
                'settings.account_info': 'Account',
                'settings.loading': 'Loading...',
                'settings.session': 'Session',
                'settings.sign_out': 'Sign out',
                'settings.sign_out_desc': 'Sign out of this device. Your data will be preserved.',
                'settings.recovery_title': 'Data recovery',
            'settings.recovery_desc': 'Export your current local copy and unsynced records. This does not automatically restore data.',
            'settings.recovery_export': 'Download recovery file',
            'settings.danger_zone': 'Danger Zone',
                'settings.delete_account': 'Delete account',
                'settings.delete_account_desc': 'Deleting your account permanently removes all data (journal entries, chart of accounts, financial reports, etc.) and cannot be undone.',
                'settings.no_name': '(No name)',
                'settings.subscription': 'Subscription',
                'settings.sub_plan_free': 'Free',
                'settings.sub_plan_pro': 'Pro',
                'settings.sub_active': 'Active',
                'settings.sub_canceled': 'Cancelled',
                'settings.sub_past_due': 'Past due',
                'settings.sub_expires': 'Expires',
                'settings.sub_renews': 'Renews',
                'settings.sub_manage_btn': 'Manage subscription',
                'settings.sub_upgrade_btn': 'Upgrade to Pro',
                'settings.sub_cancel_note': 'To cancel your subscription, use Manage above. Deleting your account does not automatically cancel an active subscription.',

                // FAQ tab
                'faq.title': 'FAQ & Support',
                'faq.subtitle': 'Frequently asked questions and support.',
                'faq.q1': 'Where is my data stored?',
                'faq.a1': 'Without signing in, data is stored only in your browser on this device. Sign in with Google to sync securely to the cloud (Firebase) and access from multiple devices.',
                'faq.q2': 'Can I keep using it for free?',
                'faq.a2': 'Core double-entry bookkeeping and unlimited journal entries are available on Free. AI chat is limited to 30 requests per day on Free and 50 on Pro. Advanced features such as PDF export are available on Pro.',
                'faq.q3': 'Can I export my data?',
                'faq.a3': 'Excel (.xlsx) and PDF export are supported. Use the export buttons in the Reports tab.',
                'faq.q4': 'How does Smart Input (AI) work?',
                'faq.a4': 'Enter a transaction in plain language. Neo AI automatically suggests debit and credit accounts. Review and save to record it in the journal.',
                'faq.q5': 'Can I manage multiple fiscal years?',
                'faq.a5': 'Yes. Use the year selector to switch fiscal years. You can also generate annual reports by year in the Annual Report tab.',
                'faq.contact_title': 'Have more questions?',
                'faq.contact_desc': 'Email us and we\'ll get back to you promptly.',

                // File Import tab
                'fi.title': 'Import File',
                'fi.subtitle': 'Upload an Excel or CSV file and AI will automatically convert it to double-entry bookkeeping.',
                'fi.drag_drop': 'Drag & drop a file here, or click to select',
                'fi.supported': 'Supported: CSV, Excel (.xlsx, .xls) | Max size: 10MB',
                'fi.select_btn': 'Select File',
                'fi.sample_csv': 'Sample CSV file',
                'fi.sample_excel': 'Generate sample Excel',
                'fi.preview_title': 'File Preview',
                'fi.mapping_title': 'Column Mapping',
                'fi.date_col': 'Date column',
                'fi.desc_col': 'Description column',
                'fi.withdrawal_col': 'Withdrawal column (expenses)',
                'fi.deposit_col': 'Deposit column (income)',
                'fi.help_title': 'Smart Mapping Help',
                'fi.help_withdrawal': 'Withdrawal, debit, expense → mapped as expense',
                'fi.help_deposit': 'Deposit, income, credit → mapped as income',
                'fi.help_either': 'You can select just one and still convert!',
                'fi.convert_btn': 'Convert to Double-Entry',
                'fi.result_title': 'Conversion complete',
                'fi.view_journal': 'View in Journal',
                'fi.apply_all': 'Apply all',

                // Ledger tab + JS
                'ledger.title': 'General Ledger',
                'ledger.select_placeholder': 'Select an account',
                'ledger.select_prompt': 'Please select an account.',
                'ledger.no_entries': 'No transactions found.',
                'ledger.table_date': 'Date',
                'ledger.table_desc': 'Description',
                'ledger.table_debit': 'Debit',
                'ledger.table_credit': 'Credit',
                'ledger.table_balance': 'Balance',
                'ledger.suffix': 'Ledger',

                // Reports tab
                'reports.backup': 'Backup',
                'reports.reset': 'Reset',
                'reports.balance_sheet_title': 'Balance Sheet',
                'reports.income_title': 'Income Statement',
                'reports.summary_title': 'Financial Summary',
                'reports.key_metrics': 'Key Financial Metrics',
                'reports.monthly_status': 'Monthly Summary',
                'reports.budget_comparison': 'Budget vs Actual (coming soon)',
                'reports.budget_pending': 'Budget feature coming soon.',
                'reports.ads_area': 'Ad space',

                // Financial statement JS dynamic strings
                'stmt.balance_sheet': 'Balance Sheet',
                'stmt.income_statement': 'Income Statement',
                'stmt.assets': 'Assets',
                'stmt.assets_total': 'Total Assets',
                'stmt.liabilities': 'Liabilities',
                'stmt.liabilities_total': 'Total Liabilities',
                'stmt.equity': 'Equity',
                'stmt.equity_total': 'Total Equity',
                'stmt.net_income': 'Net Income',
                'stmt.revenue': 'Revenue',
                'stmt.revenue_total': 'Total Revenue',
                'stmt.expenses': 'Expenses',
                'stmt.expenses_total': 'Total Expenses',
                'stmt.no_data': 'No data yet.',
                'stmt.society_title': 'Organization Report',

                // Annual Report tab
                'ar.title': 'Annual Disclosure Report',
                'ar.subtitle': 'Automatically generate a year-end financial report you can publish on your website!',
                'ar.setup_title': 'Disclosure Settings',
                'ar.std_label': '🌍 Accounting Standard',
                'ar.std_kifrs': 'K-IFRS (Korean IFRS)',
                'ar.std_sme': 'IFRS for SMEs',
                'ar.std_gaap': 'US GAAP',
                'ar.std_custom': 'Other (custom)',
                'ar.currency_label': '💱 Reporting Currency',
                'ar.cur_krw': 'KRW (₩) - Korean Won',
                'ar.cur_usd': 'USD ($) - US Dollar',
                'ar.cur_eur': 'EUR (€) - Euro',
                'ar.cur_gbp': 'GBP (£) - British Pound',
                'ar.cur_cad': 'CAD (C$) - Canadian Dollar',
                'ar.cur_aud': 'AUD (A$) - Australian Dollar',
                'ar.org_name': 'Organization Name',
                'ar.org_placeholder': 'e.g. ABC Research Institute, XYZ Foundation',
                'ar.year': 'Reporting Year',
                'ar.type': 'Report Type',
                'ar.type_annual': 'Year-end Financial Disclosure',
                'ar.type_general': 'General Meeting',
                'ar.type_audit': 'Audit Report',
                'ar.type_govt': 'Government Submission',
                'ar.type_esg': '🌿 ESG Integrated Report',
                'ar.president': 'Head of Organization (optional)',
                'ar.treasurer': 'Contact Person (optional)',
                'ar.generate_btn': '🚀 Generate Disclosure Page',
                'ar.preview_title': '📱 Preview',
                'ar.download_html': '📄 Download HTML',
                'ar.copy_html': '📋 Copy HTML',
                'ar.open_window': '🔍 Open in new window',
                'ar.guide_title': '📖 How to Use',
                'ar.step1_title': 'Enter Info',
                'ar.step1_desc': 'Enter organization name, year, and contact details',
                'ar.step2_title': 'Auto-generate',
                'ar.step2_desc': 'A disclosure page is automatically generated from your accounting data',
                'ar.step3_title': 'Publish',
                'ar.step3_desc': 'Upload the generated HTML file to your website and you\'re done!',
                'ar.feat_title': '✨ Key Features',
                'ar.feat1': '📱 Mobile responsive design',
                'ar.feat2': '🎨 Professional design template',
                'ar.feat3': '📊 Interactive charts and graphs',
                'ar.feat4': '🔍 Search engine optimization (SEO)',
                'ar.feat5': '📋 Accessibility standards',
                'ar.feat6': '💾 Works offline',

                // Tutorial tab
                'tut.title': 'Accounting Tutorial',
                'tut.subtitle': 'Neo guides you step by step. Learn the theory, then practice right here in NeoGen.',
                'tut.basic': 'Basics',
                'tut.advanced': 'Advanced',
                'tut.card1_title': '1. What is double-entry bookkeeping?',
                'tut.card1_desc': 'From the basics of debit and credit to the principles of double-entry',
                'tut.card1_btn': 'Start learning',
                'tut.card2_title': '2. Understanding chart of accounts',
                'tut.card2_desc': '5 account categories: assets, liabilities, equity, revenue, expenses',
                'tut.card2_btn': 'Learn',
                'tut.card3_title': '3. Journal entry practice',
                'tut.card3_desc': 'Learn to write journal entries with real transaction examples',
                'tut.card3_btn': 'Practice',
                'tut.adv_title': 'Academic Society Accounting',
                'tut.adv_desc': 'Membership fees, event expenses, and sponsorship accounting',
                'tut.adv_btn': 'Professional course',
                'tut.solo_title': 'Sole Proprietor Basics',
                'tut.solo_desc': 'Revenue tracking, expense management, and basic tax calculation',
                'tut.solo_btn': 'Business course',
                'tut.disc_title': 'Transparency Disclosure',
                'tut.disc_desc': 'Annual disclosure reports and transparent governance practice',
                'tut.disc_btn': 'Advanced course',
                'tut.neo_title': 'Learn with Neo',
                'tut.neo_desc': 'Become an accounting expert with step-by-step personalized learning',
                'tut.tile1_title': 'Progress Tracking',
                'tut.tile1_desc': 'Track your progress and get guided to the next step',
                'tut.tile2_title': 'Real-time Help',
                'tut.tile2_desc': 'Instant explanations whenever you get stuck',
                'tut.tile3_title': 'Custom Practice',
                'tut.tile3_desc': 'Practice what you learned directly in NeoGen',
                'tut.ad_text': 'Free accounting education — supported by ads',

                // JS dynamic messages
                'accounts.no_accounts': 'No accounts yet.',
                'accounts.duplicate_code': 'This account code already exists.',
                'accounts.added_ok': 'Account added successfully.',
                'si.required_fields': 'Please fill in description, amount, and date.',
                'main.reset_confirm1': '⚠️ Reset all transaction data?\n\nThe following will be deleted:\n• All journal entries\n• Account balances (reset to 0)\n• Learned AI patterns\n• AI performance data\n\n✅ Your chart of accounts will be preserved.\nThis action cannot be undone!',
                'main.reset_confirm2': 'Are you sure? This is your final confirmation.',
                'main.reset_error': 'Error during reset: ',
                'main.backup_ok': '💾 Excel backup downloaded!',
                'main.backup_error': 'Error creating backup file.',
                'main.update_error': 'Error updating page: ',
                'main.test_data_confirm': 'Load test data? Existing data will be deleted.',
                'main.test_data_ok': 'Test data loaded!',
                'main.accounts_exist': 'Chart of accounts already exists.',
                'main.accounts_created': '✅ Default accounts created!',
                'main.data_mismatch': '⚠️ Data inconsistency detected. Please check your data!',
                'main.data_saved': '💾 Data saved safely!',
                'main.go_home': '🏠 Back to NeoGen home! Welcome! ✨',
                'main.all_updated': '🎉 All data updated in real time!<br>📊 Dashboard, 📋 Reports, 📚 Ledger — all up to date!',
                'ar.data_updated': '📄 Annual disclosure updated with latest data!',
                'neo.coming_soon_msg': '🚧 <strong>{feature}</strong> is coming soon!<br>✨ Stay tuned for something better!',
                'si.streak_tip': 'You\'re on a roll! 🔥<br>Now check your financial reports!',
                'si.first_entry': 'First transaction saved! 🎉<br>Neo will learn patterns to get faster!',
                'si.analyzing_file': '🚀 Analyzing file!<br>Just a moment...',
                'si.cols_all_ok': '🎉 All {count} columns recognized!',
                'si.cols_partial': '⚠️ Only {count} columns recognized.<br>Check your CSV format!',
                'si.auto_mapped': '🎯 Auto-mapped!<br>{result}',
                'si.required_cols_tip': '⚠️ Date and description columns are required.<br>Please check your columns!',
                'si.convert_ok': '🎉 Done!<br>{count} journal entries created!',
                'si.sample_downloaded': '📊 Sample Excel downloaded!<br>Use it to test the file upload!',
                'ai.accuracy': '🎯 AI accuracy: {pct}%<br>Keep learning!',
                'pay.sales_soon': '💎 Pro subscriptions are coming soon.<br>Stay tuned! Use the free plan in the meantime.',
                'pay.module_error': 'Failed to load payment module. Please refresh and try again.',
                'pay.info_error': 'Failed to load payment info. Please refresh and try again.',
                'pay.process_error': 'Failed to process payment. Please try again shortly.',
                'pay.success': '🎉 Payment complete! Your Pro subscription is being applied. Refresh in a moment.',
                'pay.error_alert': 'Payment error: ',
                'pay.error_unknown': 'Unknown error',
                'pay.bank_guide': 'Please deposit using the reference name <b>{code}</b> and we\'ll activate Pro for you!',
                'pay.cancelled': 'Payment cancelled.',
                'pay.sub_login': 'Please log in to manage your subscription.',
                'pay.sub_loading': 'Loading subscription management page...',
                'pay.sub_none': 'No web subscription found. Manage App Store or Google Play subscriptions in the respective store.',
                'pay.sub_error': 'Failed to open subscription management page. Please try again.',

                // App header
                'app.title': 'NeoGen',
                'app.subtitle': 'Smart AI Bookkeeping Assistant',

                // Remaining nav buttons
                'nav.file_import': '📂 Import File',
                'nav.tutorial': '📚 Learn Accounting',
                'nav.faq_support': '💬 FAQ & Support',
                'nav.settings_btn': '⚙️ Settings',

                // Neo bubble / search UI
                'neo.searching': '🤖 Neo is preparing an answer...',
                'neo.send': 'Send',
                'neo.login_required': 'Please sign in to use AI.',
                'neo.limit_error': 'Your daily AI limit has been reached.',
                'neo.request_error': 'Unable to get an AI response. Please try again shortly.',
                'neo.answer_header': '🤖 <strong>Neo\'s answer:</strong><br><br>',
                'neo.after_search': 'Was that helpful? 😊<br>Ask me anything else anytime!',
                'neo.welcome.0': 'Hello! I\'m Neo ✨<br>Let me help you with AI-powered smart accounting!',
                'neo.welcome.1': 'Nice to meet you! I\'m Neo 🤖<br>Ask me anything about accounting anytime!',
                'neo.welcome.2': 'Neo has arrived! 🚀<br>Ready to start smart accounting?',
                'neo.idle_tip': 'Haven\'t tried any features yet? 😊<br>🚀 Start with <strong>AI Smart Input</strong>!',

                // Journal alert/confirm
                'journal.unbalanced': 'Debit and credit totals do not match.',
                'journal.no_entry_rows': 'Please enter journal entries.',
                'journal.saved_ok': 'Journal entry saved.',
                'journal.delete_confirm': 'Delete this journal entry?',
                'journal.edited_ok': 'Journal entry updated! 🎉',
                'journal.no_pending': 'No journal entries to apply.\nImport a file or enter entries first.',
                'journal.batch_confirm': '🔄 Apply all journal entries to the system?\n\n📋 What will happen:\n• Apply {count} journal entries\n• 🏦 Update general ledger\n• 📊 Generate financial reports (Balance Sheet, Income Statement)\n• 📈 Update dashboard in real time\n• 💼 Update account balances\n• 🌐 Sync annual disclosure data\n\n✨ All pages will be fully synchronized!\nThis may take a few seconds.',
                'journal.batch_error': 'Error during batch apply: ',
                'journal.no_patterns_msg': 'No patterns learned yet. Enter transactions to start learning.',

                // Reports export alert
                'feature.pdf_export': 'PDF export',
                'feature.excel_export': 'Excel export',
                'feature.annual_download': 'Annual disclosure download',
                // Financial summary metric labels
                'reports.metric_assets': 'Total Assets',
                'reports.metric_net_assets': 'Net Assets (Equity)',
                'reports.metric_net_income': 'Net Income',
                'reports.metric_current_ratio': 'Current Ratio',
                'reports.metric_profit_margin': 'Profit Margin',
                'reports.metric_revenue': 'Total Revenue',
                'reports.metric_expenses': 'Total Expenses',
                'reports.metric_net_balance': 'Net Balance',
                'reports.metric_profitability': 'Profitability',
                'reports.surplus': 'Surplus',
                'reports.deficit': 'Deficit',
                'reports.last_txn_date': 'Last Transaction',

                'reports.pdf_ok': 'PDF downloaded!',
                'reports.pdf_error': 'Error generating PDF.',
                'reports.excel_ok': 'Excel file downloaded!',
                'reports.excel_error': 'Error generating Excel file.',

                // Annual report alert
                'ar.required_org': 'Please enter your organization name.',
                'ar.no_page': 'Please generate the disclosure page first.',
                'ar.download_ok': 'HTML downloaded!\n\nUpload it to your organization website.',
                'ar.copy_ok': 'HTML copied to clipboard!\n\nPaste it into your website editor.',
                'ar.copy_ok_short': 'HTML copied!',

                // Smart input / file import alert
                'si.no_recommendation': 'No recommendation available.',
                'si.no_file': 'Please select a file.',
                'si.file_too_large': 'File size exceeds 10MB. Please select a smaller file.',
                'si.invalid_format': 'Unsupported file format. Please select a CSV or Excel file.',
                'si.read_error': 'Error reading file.',
                'si.csv_no_data': 'No data found in the CSV file.',
                'si.csv_parse_error': 'Error parsing CSV file: ',
                'si.excel_no_data': 'No data found in the Excel file.',
                'si.excel_too_few_rows': 'Not enough data in the Excel file. At least a header row and one data row are required.',
                'si.excel_parse_error': 'Error parsing Excel file: ',
                'si.no_upload': 'Please upload a file first.',
                'si.required_columns': 'Date and description columns are required.',
                'si.required_amount_col': 'Please select at least one amount column (withdrawal or deposit).',
                'si.excel_export_error': 'Error generating Excel file.',
                'si.select_col': 'Select column',
                'si.empty_col': '(empty column)',
                'si.col_label': 'Col {n}',
                'pay.processing': 'Processing...',
                'pay.copy': 'Copy',
                'pay.copied': 'Copied'
            }
        };
    }

    /**
     * 언어 선택기 초기화
     */
    initLanguageSelector() {
        // 언어 선택 버튼이 없으면 생성
        if (!document.getElementById('language-selector')) {
            this.createLanguageSelector();
        }
        
        // 현재 언어로 페이지 번역
        this.translatePage();
    }

    /**
     * 언어 선택기 생성
     */
    createLanguageSelector() {
        const header = document.querySelector('.header');
        if (!header) return;
        
        // 한국어 페이지에서는 선택기를 생성하지 않음 (수동 언어 전환기가 이미 있음)
        if (this.currentLanguage === 'ko') return;

        const selectorContainer = document.createElement('div');
        selectorContainer.id = 'global-selectors';
        selectorContainer.className = 'global-selectors';
        
        // 언어 선택기
        const languageSelector = document.createElement('div');
        languageSelector.className = 'selector-group';
        languageSelector.innerHTML = `
            <label>🌍</label>
            <select id="language-select" onchange="i18n.changeLanguage(this.value)">
                <option value="ko" ${this.currentLanguage === 'ko' ? 'selected' : ''}>🇰🇷 한국어</option>
                <option value="en" ${this.currentLanguage === 'en' ? 'selected' : ''}>🇺🇸 English</option>
            </select>
        `;

        // 통화 선택기
        const currencySelector = document.createElement('div');
        currencySelector.className = 'selector-group';
        const currentCurrency = this.getUserCurrency();
        const currencies = this.getSupportedCurrencies();
        
        let currencyOptions = '';
        for (const [code, info] of Object.entries(currencies)) {
            currencyOptions += `<option value="${code}" ${currentCurrency === code ? 'selected' : ''}>${info.symbol} ${code}</option>`;
        }
        
        currencySelector.innerHTML = `
            <label>💰</label>
            <select id="currency-select" onchange="i18n.setCurrency(this.value)">
                ${currencyOptions}
            </select>
        `;

        selectorContainer.appendChild(languageSelector);
        selectorContainer.appendChild(currencySelector);
        header.appendChild(selectorContainer);
    }

    /**
     * 번역 텍스트 가져오기
     */
    t(key, defaultValue = key) {
        const translation = this.translations[this.currentLanguage]?.[key];
        return translation || defaultValue;
    }

    /**
     * 언어 변경
     */
    changeLanguage(language) {
        if (!['ko', 'en'].includes(language)) return;
        
        this.currentLanguage = language;
        localStorage.setItem('neogen_language', language);
        this.translatePage();
        
        // URL 업데이트 (히스토리 추가 없이)
        const url = new URL(window.location);
        url.searchParams.set('lang', language);
        window.history.replaceState({}, '', url);
        
        // 이벤트 발생
        window.dispatchEvent(new CustomEvent('languageChanged', {
            detail: { language }
        }));
        
        // 계정 목록 다시 렌더링 (언어별 계정명 표시)
        if (typeof renderAccounts === 'function') {
            renderAccounts();
        }
    }

    /**
     * 페이지 번역
     */
    translatePage() {
        // data-i18n 속성을 가진 모든 요소 번역
        document.querySelectorAll('[data-i18n]').forEach(element => {
            const key = element.getAttribute('data-i18n');
            const translation = this.t(key);
            
            if (element.tagName === 'INPUT' && element.type === 'submit') {
                element.value = translation;
            } else if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') {
                element.placeholder = translation;
            } else {
                element.textContent = translation;
            }
        });

        // title 속성 번역
        document.querySelectorAll('[data-i18n-title]').forEach(element => {
            const key = element.getAttribute('data-i18n-title');
            element.title = this.t(key);
        });

        // placeholder 속성 번역
        document.querySelectorAll('[data-i18n-placeholder]').forEach(element => {
            const key = element.getAttribute('data-i18n-placeholder');
            element.placeholder = this.t(key);
        });

        // data-i18n-href 속성 처리 (언어별 링크 URL)
        document.querySelectorAll('[data-i18n-href]').forEach(element => {
            const key = element.getAttribute('data-i18n-href');
            const href = this.t(key);
            if (href && href !== key) {
                element.href = href;
            }
        });

        // 페이지 제목 업데이트
        const pageTitle = this.currentLanguage === 'ko'
            ? '네오젠 (NeoGen) - AI 회계시스템'
            : 'NeoGen - AI Accounting System';
        document.title = pageTitle;

        // HTML lang 속성 업데이트
        document.documentElement.lang = this.currentLanguage;
    }

    /**
     * 현재 언어 가져오기
     */
    getCurrentLanguage() {
        return this.currentLanguage;
    }

    /**
     * 지원 통화 목록
     */
    getSupportedCurrencies() {
        return {
            'USD': { symbol: '$', name: 'US Dollar', locale: 'en-US' },
            'EUR': { symbol: '€', name: 'Euro', locale: 'en-GB' },
            'GBP': { symbol: '£', name: 'British Pound', locale: 'en-GB' },
            'KRW': { symbol: '₩', name: 'Korean Won', locale: 'ko-KR' },
            'CAD': { symbol: 'C$', name: 'Canadian Dollar', locale: 'en-CA' },
            'AUD': { symbol: 'A$', name: 'Australian Dollar', locale: 'en-AU' },
            'JPY': { symbol: '¥', name: 'Japanese Yen', locale: 'ja-JP' },
            'CNY': { symbol: '¥', name: 'Chinese Yuan', locale: 'zh-CN' }
        };
    }

    /**
     * 현재 사용자 통화 가져오기
     */
    getUserCurrency() {
        // localStorage에서 사용자 설정 확인
        const savedCurrency = localStorage.getItem('neogen_currency');
        if (savedCurrency && this.getSupportedCurrencies()[savedCurrency]) {
            return savedCurrency;
        }

        // 언어별 기본 통화
        const defaultCurrencies = {
            'ko': 'KRW',
            'en': 'USD'
        };

        return defaultCurrencies[this.currentLanguage] || 'USD';
    }

    /**
     * 통화 설정
     */
    setCurrency(currency) {
        if (this.getSupportedCurrencies()[currency]) {
            localStorage.setItem('neogen_currency', currency);
            window.dispatchEvent(new CustomEvent('currencyChanged', {
                detail: { currency }
            }));
        }
    }

    /**
     * 숫자 포맷팅 (통화별)
     */
    formatCurrency(amount, currency = null, options = {}) {
        if (!currency) {
            currency = this.getUserCurrency();
        }

        const currencyInfo = this.getSupportedCurrencies()[currency];
        if (!currencyInfo) {
            currency = 'USD';
        }

        const locale = currencyInfo?.locale || (this.currentLanguage === 'ko' ? 'ko-KR' : 'en-US');
        
        const defaultOptions = {
            style: 'currency',
            currency: currency,
            minimumFractionDigits: currency === 'KRW' || currency === 'JPY' ? 0 : 2,
            maximumFractionDigits: currency === 'KRW' || currency === 'JPY' ? 0 : 2
        };
        
        return new Intl.NumberFormat(locale, { ...defaultOptions, ...options }).format(amount);
    }

    /**
     * 간단한 금액 표시 (심볼만)
     */
    formatAmount(amount, currency = null) {
        if (!currency) {
            currency = this.getUserCurrency();
        }

        const currencyInfo = this.getSupportedCurrencies()[currency];
        const symbol = currencyInfo?.symbol || '$';
        
        const formattedNumber = new Intl.NumberFormat(
            this.currentLanguage === 'ko' ? 'ko-KR' : 'en-US'
        ).format(amount);
        
        return `${symbol} ${formattedNumber}`;
    }

    /**
     * 날짜 포맷팅 (지역별)
     */
    formatDate(date, options = {}) {
        const locale = this.currentLanguage === 'ko' ? 'ko-KR' : 'en-US';
        const defaultOptions = {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        };
        
        return new Intl.DateTimeFormat(locale, { ...defaultOptions, ...options }).format(date);
    }
}

// 전역 인스턴스 생성
const i18n = new NeoGenI18n();

// DOM 로드 후 초기화
document.addEventListener('DOMContentLoaded', () => {
    i18n.initLanguageSelector();
});

// ESModule 호환성
if (typeof module !== 'undefined' && module.exports) {
    module.exports = NeoGenI18n;
}
