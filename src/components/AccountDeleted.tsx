import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle, Clock, Home, MessageSquare } from 'lucide-react'

type Status = 'deleted' | 'pending'
type Lang   = 'ko' | 'en'

const COPY: Record<Lang, Record<Status, {
  icon:  React.ReactNode
  badge: string
  title: string
  body:  string
  sub:   string
}> & { feedback: { prompt: string; placeholder: string; submit: string; skip: string; thanks: string }; home: string }> = {
  ko: {
    deleted: {
      icon:  <CheckCircle className="w-10 h-10 text-teal-400" />,
      badge: '삭제 완료',
      title: '함께해 주셔서 감사합니다.',
      body:  '개인정보와 회계 데이터가 모두 삭제되었습니다. NeoGen을 이용해 주셔서 감사합니다.',
      sub:   '구독이 있으시다면 결제 플랫폼에서 직접 취소하셔야 합니다. 자동 갱신이 완전히 중단되었는지 Paddle 고객센터(paddle.com)에서 최종 확인하실 수 있습니다.',
    },
    pending: {
      icon:  <Clock className="w-10 h-10 text-amber-400" />,
      badge: '처리 중',
      title: '함께해 주셔서 감사합니다.',
      body:  '회계 데이터는 즉시 삭제되었으며, 계정 정보는 최대 30일 내에 완전히 삭제됩니다. 처리 완료 전에는 로그인이 불가합니다.',
      sub:   '구독이 있으시다면 결제 플랫폼에서 직접 취소하셔야 합니다. 자동 갱신이 완전히 중단되었는지 Paddle 고객센터(paddle.com)에서 최종 확인하실 수 있습니다.',
    },
    feedback: {
      prompt:      '서비스 개선에 도움이 될 의견을 남겨주세요. (선택, 익명)',
      placeholder: '무엇이 불편하셨나요? 어떻게 개선하면 좋을까요?',
      submit:      '의견 보내기',
      skip:        '건너뛰기',
      thanks:      '소중한 의견 감사합니다.',
    },
    home: '홈으로 돌아가기',
  },
  en: {
    deleted: {
      icon:  <CheckCircle className="w-10 h-10 text-teal-400" />,
      badge: 'Account deleted',
      title: 'Thank you for being with us.',
      body:  'Your personal information and accounting data have been permanently removed. Thank you for using NeoGen.',
      sub:   'If you have an active subscription, please cancel it directly via your billing provider. For final confirmation that auto-renewal has stopped, please contact Paddle support at paddle.com.',
    },
    pending: {
      icon:  <Clock className="w-10 h-10 text-amber-400" />,
      badge: 'Deletion in progress',
      title: 'Thank you for being with us.',
      body:  'Your accounting data was removed immediately. Account information will be fully deleted within 30 days. You will not be able to log in during this period.',
      sub:   'If you have an active subscription, please cancel it directly via your billing provider. For final confirmation that auto-renewal has stopped, please contact Paddle support at paddle.com.',
    },
    feedback: {
      prompt:      'Help us improve — optional and completely anonymous.',
      placeholder: 'What could we have done better?',
      submit:      'Send feedback',
      skip:        'Skip',
      thanks:      'Thank you for your feedback.',
    },
    home: 'Return to home',
  },
}

const AccountDeleted: React.FC = () => {
  const navigate = useNavigate()
  const [status, setStatus] = useState<Status | null>(null)
  const [lang,   setLang]   = useState<Lang>('ko')
  const [fbText, setFbText] = useState('')
  const [fbDone, setFbDone] = useState(false)
  const [fbOpen, setFbOpen] = useState(true)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const s = params.get('status')
    const l = params.get('lang')
    if (s !== 'deleted' && s !== 'pending') {
      navigate('/', { replace: true })
      return
    }
    setStatus(s as Status)
    if (l === 'en') setLang('en')
    // Clean URL immediately
    window.history.replaceState(null, '', '/account-deleted')
  }, [navigate])

  if (!status) return null

  const t   = COPY[lang]
  const c   = t[status]
  const fb  = t.feedback
  const isDeleted = status === 'deleted'

  return (
    <main className="min-h-[70vh] flex items-center justify-center px-4 py-20">
      <div className="w-full max-w-lg">
        {/* Card */}
        <div className="glass-card p-8 text-center">

          {/* Neo character */}
          <img
            src="/app/neo-character.png"
            alt="Neo"
            className="w-16 h-16 mx-auto mb-5 rounded-full object-cover"
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
          />

          {/* Status badge */}
          <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold mb-4
            ${isDeleted
              ? 'bg-teal-500/15 text-teal-400 border border-teal-500/20'
              : 'bg-amber-500/15 text-amber-400 border border-amber-500/20'}`}
          >
            {c.icon}
            {c.badge}
          </div>

          {/* Title */}
          <h1 className="text-2xl font-extrabold text-white mb-3 leading-snug">
            {c.title}
          </h1>

          {/* Body */}
          <p className="text-slate-400 text-sm leading-relaxed mb-5">
            {c.body}
          </p>

          {/* Subscription note */}
          <div className="bg-white/[0.04] border border-white/[0.08] rounded-xl px-4 py-3 text-left mb-6">
            <p className="text-xs text-slate-500 leading-relaxed">
              {c.sub}
            </p>
          </div>

          {/* Feedback section */}
          {fbOpen && (
            <div className="text-left mb-6">
              <div className="flex items-center gap-2 mb-2">
                <MessageSquare className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                <p className="text-xs text-slate-500">{fb.prompt}</p>
              </div>
              {fbDone ? (
                <p className="text-xs text-teal-400 py-2">{fb.thanks}</p>
              ) : (
                <>
                  <textarea
                    value={fbText}
                    onChange={e => setFbText(e.target.value)}
                    placeholder={fb.placeholder}
                    rows={3}
                    maxLength={500}
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white
                               placeholder-slate-600 outline-none focus:border-cyan-500/40 transition-colors resize-none"
                  />
                  <div className="flex gap-2 mt-2">
                    <button
                      onClick={() => { if (fbText.trim()) setFbDone(true); else setFbOpen(false) }}
                      className="flex-1 py-1.5 rounded-lg bg-cyan-500/15 text-cyan-400 text-xs font-semibold
                                 hover:bg-cyan-500/25 transition-colors border border-cyan-500/20"
                    >
                      {fb.submit}
                    </button>
                    <button
                      onClick={() => setFbOpen(false)}
                      className="px-3 py-1.5 rounded-lg text-slate-500 text-xs hover:text-slate-400 transition-colors"
                    >
                      {fb.skip}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Home button */}
          <a
            href="/"
            className="btn-primary w-full flex items-center justify-center gap-2 text-sm"
          >
            <Home className="w-4 h-4" />
            {t.home}
          </a>
        </div>
      </div>
    </main>
  )
}

export default AccountDeleted
