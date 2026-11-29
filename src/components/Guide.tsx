import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { BookOpen, PenLine, Rocket, ChevronDown, ChevronUp } from 'lucide-react'
import { useLang } from '../context/LangContext'

const content = {
  ko: {
    badge: '회계 가이드',
    title: '복식부기 시작 가이드',
    subtitle: '회계 전문가가 아니어도 괜찮습니다. NeoGen 팀이 쉽게 설명해 드립니다.',
    articles: [
      {
        icon: 'BookOpen',
        number: '01',
        title: '복식부기란 무엇인가?',
        summary: '복식부기의 기본 원리와 단식부기와의 차이를 이해합니다.',
        content: [
          {
            heading: '복식부기의 정의',
            body: '복식부기(Double-Entry Bookkeeping)는 모든 거래를 두 개의 계정에 동시에 기록하는 회계 방식입니다. 하나의 거래는 반드시 "차변(Debit)"과 "대변(Credit)" 양쪽에 같은 금액으로 기록됩니다. 이를 통해 항상 "자산 = 부채 + 자본"이라는 회계 등식이 유지됩니다.',
          },
          {
            heading: '단식부기 vs 복식부기',
            body: '단식부기는 현금 입출금만 기록하는 단순한 방식입니다. 소규모 가계부에는 충분하지만 사업 재무를 정확히 파악하기는 어렵습니다. 반면 복식부기는 자산, 부채, 수익, 비용 전체를 추적하므로 재무 상태를 정확히 파악하고, 세무 신고, 감사, 투자 유치에도 활용할 수 있습니다.',
          },
          {
            heading: '왜 복식부기인가?',
            body: '국제 회계 기준(IFRS)과 미국 회계 기준(GAAP)은 모두 복식부기를 기반으로 합니다. 비영리단체, 학회, 소규모 스타트업이라도 재무 투명성을 높이고 신뢰를 얻기 위해서는 복식부기가 필수입니다. NeoGen은 이 복잡한 작업을 AI로 자동화해 누구나 쉽게 사용할 수 있게 합니다.',
          },
        ],
      },
      {
        icon: 'PenLine',
        number: '02',
        title: '분개(Journal Entry) 작성 방법',
        summary: '실제 거래를 분개로 기록하는 방법을 예시와 함께 배웁니다.',
        content: [
          {
            heading: '분개란?',
            body: '분개(Journal Entry)는 각 거래를 회계 장부에 처음 기록하는 것입니다. 날짜, 계정 과목, 차변 금액, 대변 금액, 적요(설명)로 구성됩니다. 분개의 핵심 원칙: 차변 합계 = 대변 합계.',
          },
          {
            heading: '기본 분개 예시',
            body: '예시 1 — 현금 매출 발생: 제품을 100만 원에 판매하고 현금을 받았습니다.\n차변: 현금 1,000,000원 / 대변: 매출 1,000,000원\n\n예시 2 — 비용 지출: 사무용품 5만 원을 현금으로 구매했습니다.\n차변: 소모품비 50,000원 / 대변: 현금 50,000원\n\n예시 3 — 외상 매입: 상품 200만 원을 외상으로 구매했습니다.\n차변: 상품 2,000,000원 / 대변: 외상매입금 2,000,000원',
          },
          {
            heading: 'NeoGen에서 분개 입력하기',
            body: 'NeoGen의 "스마트 입력" 기능을 사용하면 거래 내용을 자연어로 입력하면 AI가 자동으로 계정 과목을 제안하고 분개를 완성해 줍니다. 예를 들어 "클라이언트에게 50만 원 입금받았어"라고 입력하면 Neo가 차변/대변을 자동으로 설정합니다.',
          },
        ],
      },
      {
        icon: 'Rocket',
        number: '03',
        title: 'NeoGen으로 재무 관리 시작하기',
        summary: '5분 안에 NeoGen을 설정하고 첫 분개를 입력하는 방법을 안내합니다.',
        content: [
          {
            heading: '1단계: 계정 만들기',
            body: 'neogenworld.com/app에서 Google 계정 또는 이메일로 무료 가입합니다. 별도의 설치 없이 브라우저에서 바로 사용 가능합니다.',
          },
          {
            heading: '2단계: 계정과목 설정',
            body: '대시보드에서 "계정과목" 탭으로 이동합니다. NeoGen은 기본 계정과목(현금, 매출, 매입, 비용 등)을 미리 제공합니다. 조직의 특성에 맞게 계정을 추가하거나 수정할 수 있습니다.',
          },
          {
            heading: '3단계: 첫 분개 입력',
            body: '"분개장" 탭에서 날짜, 계정 과목, 금액, 적요를 입력합니다. 스마트 입력 기능을 사용하면 AI가 자동으로 계정 과목을 제안합니다. 입력이 완료되면 재무제표(손익계산서, 대차대조표)가 자동으로 업데이트됩니다.',
          },
          {
            heading: '4단계: 보고서 출력',
            body: 'Pro 플랜에서는 PDF/Excel로 재무제표를 즉시 내보낼 수 있습니다. 연말 결산, 감사 자료 준비, 보조금 신청 등에 바로 활용 가능합니다.',
          },
        ],
      },
    ],
  },
  en: {
    badge: 'Accounting Guide',
    title: 'Getting Started with Double-Entry Bookkeeping',
    subtitle: "You don't need to be an accountant. The NeoGen team explains it simply.",
    articles: [
      {
        icon: 'BookOpen',
        number: '01',
        title: 'What is Double-Entry Bookkeeping?',
        summary: 'Understand the basic principles of double-entry bookkeeping and how it differs from single-entry.',
        content: [
          {
            heading: 'Definition',
            body: 'Double-entry bookkeeping is an accounting method where every transaction is recorded in two accounts simultaneously. Each transaction must have equal amounts on both the "Debit" side and the "Credit" side. This ensures the accounting equation "Assets = Liabilities + Equity" always holds.',
          },
          {
            heading: 'Single-Entry vs Double-Entry',
            body: "Single-entry bookkeeping only records cash inflows and outflows — simple enough for personal budgeting but insufficient for tracking business finances accurately. Double-entry tracks assets, liabilities, revenues, and expenses in full, making it essential for tax filing, audits, and investor reporting.",
          },
          {
            heading: 'Why Double-Entry?',
            body: 'Both IFRS and GAAP are built on double-entry bookkeeping. Nonprofits, associations, and small startups all benefit from its financial transparency. NeoGen automates the complexity with AI so anyone can use it.',
          },
        ],
      },
      {
        icon: 'PenLine',
        number: '02',
        title: 'How to Write Journal Entries',
        summary: 'Learn how to record real transactions as journal entries with examples.',
        content: [
          {
            heading: 'What is a Journal Entry?',
            body: 'A journal entry is the first record of a transaction in the accounting system. It includes: date, account names, debit amount, credit amount, and a description. The key rule: total debits must equal total credits.',
          },
          {
            heading: 'Basic Examples',
            body: 'Example 1 — Cash Sale: Sold a product for $1,000 and received cash.\nDebit: Cash $1,000 / Credit: Revenue $1,000\n\nExample 2 — Expense: Bought office supplies for $50 in cash.\nDebit: Office Supplies $50 / Credit: Cash $50\n\nExample 3 — Credit Purchase: Purchased goods worth $2,000 on credit.\nDebit: Inventory $2,000 / Credit: Accounts Payable $2,000',
          },
          {
            heading: 'Entering Journal Entries in NeoGen',
            body: 'Use NeoGen\'s "Smart Input" feature to describe a transaction in plain language and let the AI suggest accounts and complete the entry automatically. For example, type "received $500 from a client" and Neo will set up the debit and credit for you.',
          },
        ],
      },
      {
        icon: 'Rocket',
        number: '03',
        title: 'Getting Started with NeoGen',
        summary: 'Set up NeoGen in 5 minutes and enter your first journal entry.',
        content: [
          {
            heading: 'Step 1: Create an Account',
            body: 'Sign up for free at neogenworld.com/app with Google or email. No installation needed — works directly in your browser.',
          },
          {
            heading: 'Step 2: Set Up Your Chart of Accounts',
            body: 'Go to the "Accounts" tab in the dashboard. NeoGen provides default accounts (Cash, Revenue, Expenses, etc.) out of the box. Add or customize accounts to fit your organization.',
          },
          {
            heading: 'Step 3: Enter Your First Journal Entry',
            body: 'In the "Journal" tab, enter the date, accounts, amounts, and description. The Smart Input feature lets AI suggest the right accounts automatically. Financial statements update in real time.',
          },
          {
            heading: 'Step 4: Export Reports',
            body: 'Pro plan users can instantly export financial statements to PDF or Excel — perfect for year-end closings, audits, or grant applications.',
          },
        ],
      },
    ],
  },
}

const iconMap: Record<string, React.ReactNode> = {
  BookOpen: <BookOpen className="w-6 h-6" />,
  PenLine: <PenLine className="w-6 h-6" />,
  Rocket: <Rocket className="w-6 h-6" />,
}

const ArticleCard: React.FC<{ article: typeof content.ko.articles[0]; index: number }> = ({ article, index }) => {
  const [openSections, setOpenSections] = useState<Record<number, boolean>>({})

  const toggle = (i: number) => {
    setOpenSections(prev => ({ ...prev, [i]: !prev[i] }))
  }

  return (
    <motion.article
      initial={{ opacity: 0, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, delay: index * 0.1 }}
      className="glass-card overflow-hidden"
    >
      {/* Article header */}
      <div className="p-6 border-b border-white/5">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-500/20 to-teal-500/20 border border-cyan-500/20 flex items-center justify-center text-cyan-400 shrink-0">
            {iconMap[article.icon]}
          </div>
          <div>
            <div className="text-xs text-cyan-500 font-mono font-semibold mb-1">{article.number}</div>
            <h2 className="text-xl font-bold text-white mb-1">{article.title}</h2>
            <p className="text-slate-400 text-sm">{article.summary}</p>
          </div>
        </div>
      </div>

      {/* Accordion sections */}
      <div className="divide-y divide-white/5">
        {article.content.map((section, i) => (
          <div key={i}>
            <button
              onClick={() => toggle(i)}
              className="w-full flex items-center justify-between px-6 py-4 text-left hover:bg-white/5 transition-colors"
            >
              <span className="text-white font-medium text-sm">{section.heading}</span>
              {openSections[i]
                ? <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                : <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              }
            </button>
            {openSections[i] && (
              <div className="px-6 pb-5">
                {section.body.split('\n').map((line, j) => (
                  <p key={j} className="text-slate-400 text-sm leading-relaxed mb-2 last:mb-0">{line}</p>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </motion.article>
  )
}

const Guide: React.FC = () => {
  const { lang } = useLang()
  const t = content[lang]

  return (
    <main className="pt-24 pb-20">
      {/* Hero */}
      <section className="relative overflow-hidden section-padding">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[300px] bg-gradient-radial from-cyan-500/15 via-cyan-500/5 to-transparent rounded-full blur-3xl" />
        <div className="relative section-container text-center max-w-3xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 text-sm font-medium mb-6"
          >
            {t.badge}
          </motion.div>
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="text-4xl sm:text-5xl font-extrabold text-white mb-4 leading-tight"
          >
            {t.title}
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2 }}
            className="text-lg text-slate-400 leading-relaxed"
          >
            {t.subtitle}
          </motion.p>
        </div>
      </section>

      {/* Articles */}
      <section className="section-padding">
        <div className="section-container max-w-3xl mx-auto space-y-6">
          {t.articles.map((article, i) => (
            <ArticleCard key={i} article={article} index={i} />
          ))}
        </div>
      </section>
    </main>
  )
}

export default Guide
