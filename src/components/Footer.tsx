import React from 'react'
import { Link } from 'react-router-dom'
import { Mail, ExternalLink } from 'lucide-react'
import { NeoGenIcon, NeoGenWordmark } from './NeoGenLogo'
import { useLang } from '../context/LangContext'
import translations from '../i18n/translations'

// 사업자 정보 (전자상거래법상 표시 항목). 빈 값은 화면에 표시하지 않는다.
const BUSINESS_INFO: { label: string; value: string }[] = [
  { label: '상호', value: '제니스어스랩 (Zenith Us Labs)' },
  { label: '대표자', value: '이혜윤' },
  { label: '사업자등록번호', value: '579-45-01317' },
  { label: '통신판매업 신고번호', value: '제2026-서울강남-06939호' },
  { label: '주소', value: '서울특별시 강남구 영동대로 602, 6층 z293호 (삼성동, 미켈란107)' },
  { label: '대표전화', value: '070-8098-1626' },
  { label: '호스팅제공자', value: 'Vercel Inc.' },
  { label: '고객문의', value: 'support@neogenworld.com' },
]

const Footer: React.FC = () => {
  const { lang } = useLang()
  const t = translations[lang].footer

  const currentYear = new Date().getFullYear()

  return (
    <footer className="relative border-t border-white/5 bg-navy-900">
      {/* Top gradient */}
      <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-cyan-500/30 to-transparent" />

      <div className="section-container py-16">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-12 mb-12">
          {/* Brand */}
          <div className="md:col-span-1">
            <div className="flex items-center mb-4">
              <NeoGenWordmark className="text-xl" />
            </div>
            <p className="text-sm text-slate-500 mb-3">{t.tagline}</p>
            <a
              href="mailto:support@neogenworld.com"
              className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-cyan-400 transition-colors"
            >
              <Mail className="w-3.5 h-3.5" />
              support@neogenworld.com
            </a>
          </div>

          {/* Product links */}
          <div>
            <h4 className="text-sm font-semibold text-white mb-4">{t.links.product}</h4>
            <ul className="space-y-3">
              {[
                { label: t.links.features, href: '#features' },
                { label: t.links.pricing, href: '#pricing' },
                { label: t.links.docs, href: 'https://docs.neogenworld.com' },
              ].map((item) => (
                <li key={item.label}>
                  <a
                    href={item.href}
                    className="text-sm text-slate-500 hover:text-slate-200 transition-colors"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Company links */}
          <div>
            <h4 className="text-sm font-semibold text-white mb-4">{t.links.company}</h4>
            <ul className="space-y-3">
              <li>
                <Link to="/about" className="text-sm text-slate-500 hover:text-slate-200 transition-colors">
                  {t.links.aboutNeogen}
                </Link>
              </li>
              <li>
                <Link to="/guide" className="text-sm text-slate-500 hover:text-slate-200 transition-colors">
                  {t.links.guide}
                </Link>
              </li>
              <li>
                <a
                  href="https://zenithuslabs.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-200 transition-colors"
                >
                  {t.links.about}
                  <ExternalLink className="w-3 h-3" />
                </a>
              </li>
              <li>
                <a
                  href="/app/contact.html"
                  className="text-sm text-slate-500 hover:text-slate-200 transition-colors"
                >
                  {t.links.contact}
                </a>
              </li>
            </ul>
          </div>

          {/* Legal links */}
          <div>
            <h4 className="text-sm font-semibold text-white mb-4">{t.links.legal}</h4>
            <ul className="space-y-3">
              {[
                { label: t.links.privacy, href: '/app/privacy-policy.html' },
                { label: t.links.terms, href: '/app/terms-of-service.html' },
                { label: (t.links as any).refund || '환불정책', href: '/app/refund-policy.html' },
              ].map((item) => (
                <li key={item.label}>
                  <a
                    href={item.href}
                    className="text-sm text-slate-500 hover:text-slate-200 transition-colors"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Business info */}
        <div className="pb-6 text-xs text-slate-600 leading-relaxed flex flex-wrap gap-x-4 gap-y-1">
          {BUSINESS_INFO.filter((i) => i.value).map((i) => (
            <span key={i.label}>{i.label}: {i.value}</span>
          ))}
        </div>

        {/* Bottom bar */}
        <div className="pt-8 border-t border-white/5 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4">
            <p className="text-sm text-slate-600">
              &copy; {currentYear} {t.copyright}
            </p>
            <nav className="flex items-center gap-3 text-xs">
              <a href="/terms" className="text-slate-500 hover:text-slate-200 transition-colors">{t.links.terms}</a>
              <span className="text-slate-700">·</span>
              {/* 개인정보처리방침은 다른 링크보다 눈에 띄게 표시한다 */}
              <a href="/privacy" className="font-semibold text-slate-300 hover:text-white transition-colors">{t.links.privacy}</a>
              <span className="text-slate-700">·</span>
              <a href="/app/refund-policy.html" className="text-slate-500 hover:text-slate-200 transition-colors">{(t.links as any).refund || '환불정책'}</a>
            </nav>
          </div>
          <a
            href="https://zenithuslabs.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-slate-600 hover:text-slate-400 transition-colors flex items-center gap-1"
          >
            by ZenithUs Labs
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </footer>
  )
}

export default Footer
