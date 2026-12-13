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
    <footer className="border-t border-border-base bg-white">
      <div className="section-container py-14">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10 mb-10">
          {/* Brand */}
          <div className="md:col-span-1">
            <div className="flex items-center mb-3">
              <NeoGenWordmark className="text-lg" />
            </div>
            <p className="text-sm text-t4 mb-3">{t.tagline}</p>
            <a
              href="mailto:support@neogenworld.com"
              className="inline-flex items-center gap-1.5 text-sm text-t3 hover:text-accent transition-colors"
            >
              <Mail className="w-3.5 h-3.5" />
              support@neogenworld.com
            </a>
          </div>

          {/* Product links */}
          <div>
            <h4 className="text-sm font-semibold text-t1 mb-4">{t.links.product}</h4>
            <ul className="space-y-2.5">
              {[
                { label: t.links.features, href: '#features' },
                { label: t.links.pricing, href: '#pricing' },
                { label: t.links.docs, href: 'https://docs.neogenworld.com' },
              ].map((item) => (
                <li key={item.label}>
                  <a href={item.href} className="text-sm text-t3 hover:text-t1 transition-colors">
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Company links */}
          <div>
            <h4 className="text-sm font-semibold text-t1 mb-4">{t.links.company}</h4>
            <ul className="space-y-2.5">
              <li>
                <Link to="/about" className="text-sm text-t3 hover:text-t1 transition-colors">
                  {t.links.aboutNeogen}
                </Link>
              </li>
              <li>
                <Link to="/guide" className="text-sm text-t3 hover:text-t1 transition-colors">
                  {t.links.guide}
                </Link>
              </li>
              <li>
                <a
                  href="https://zenithuslabs.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sm text-t3 hover:text-t1 transition-colors"
                >
                  {t.links.about}
                  <ExternalLink className="w-3 h-3" />
                </a>
              </li>
              <li>
                <a href="/app/contact.html" className="text-sm text-t3 hover:text-t1 transition-colors">
                  {t.links.contact}
                </a>
              </li>
            </ul>
          </div>

          {/* Legal links */}
          <div>
            <h4 className="text-sm font-semibold text-t1 mb-4">{t.links.legal}</h4>
            <ul className="space-y-2.5">
              {[
                { label: t.links.privacy, href: lang === 'en' ? '/app/privacy-policy-en.html' : '/app/privacy-policy.html' },
                { label: t.links.terms, href: lang === 'en' ? '/app/terms-of-service-en.html' : '/app/terms-of-service.html' },
                { label: (t.links as any).refund || '환불정책', href: lang === 'en' ? '/app/refund-policy-en.html' : '/app/refund-policy.html' },
              ].map((item) => (
                <li key={item.label}>
                  <a href={item.href} className="text-sm text-t3 hover:text-t1 transition-colors">
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Business info */}
        <div className="pb-6 text-xs text-t4 leading-relaxed flex flex-wrap gap-x-4 gap-y-1">
          {BUSINESS_INFO.filter((i) => i.value).map((i) => (
            <span key={i.label}>{i.label}: {i.value}</span>
          ))}
        </div>

        {/* Bottom bar */}
        <div className="pt-6 border-t border-border-base flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4">
            <p className="text-sm text-t4">
              &copy; {currentYear} {t.copyright}
            </p>
            <nav className="flex items-center gap-3 text-xs">
              <a href={lang === 'en' ? '/app/terms-of-service-en.html' : '/app/terms-of-service.html'} className="text-t4 hover:text-t2 transition-colors">{t.links.terms}</a>
              <span className="text-border-base">·</span>
              <a href={lang === 'en' ? '/app/privacy-policy-en.html' : '/app/privacy-policy.html'} className="font-semibold text-t3 hover:text-t1 transition-colors">{t.links.privacy}</a>
              <span className="text-border-base">·</span>
              <a href={lang === 'en' ? '/app/refund-policy-en.html' : '/app/refund-policy.html'} className="text-t4 hover:text-t2 transition-colors">{(t.links as any).refund || '환불정책'}</a>
            </nav>
          </div>
          <a
            href="https://zenithuslabs.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-t4 hover:text-t2 transition-colors flex items-center gap-1"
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
