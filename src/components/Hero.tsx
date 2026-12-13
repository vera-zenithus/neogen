import React from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, Play } from 'lucide-react'
import { useLang } from '../context/LangContext'
import translations from '../i18n/translations'

const DashboardPreview: React.FC<{ lang: 'ko' | 'en' }> = ({ lang }) => {
  const isKo = lang === 'ko'
  const months = isKo
    ? ['7월', '8월', '9월', '10월', '11월', '12월']
    : ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

  return (
    <div className="rounded-2xl overflow-hidden shadow-device" style={{ background: '#0D1F26' }}>
      {/* Browser chrome bar */}
      <div className="flex items-center gap-3 px-4 h-9" style={{ background: '#0A1A20' }}>
        <div className="flex gap-1.5">
          <div className="w-2.5 h-2.5 rounded-full bg-[#FF5F57]" />
          <div className="w-2.5 h-2.5 rounded-full bg-[#FEBC2E]" />
          <div className="w-2.5 h-2.5 rounded-full bg-[#28C840]" />
        </div>
        <div className="flex-1 bg-white/[0.08] rounded h-5 flex items-center px-2">
          <span className="text-[10px] text-white/40 font-mono">neogenworld.com/app</span>
        </div>
      </div>

      {/* Dashboard content */}
      <div className="px-3 py-2.5">
        {/* Net Assets label */}
        <div className="text-[9px] font-semibold uppercase tracking-widest text-white/40 mb-1">
          {isKo ? '순자산 (Net Assets)' : 'NET ASSETS'}
        </div>
        {/* Net Assets value */}
        <div className="text-xl font-bold text-white mb-2 font-mono tabular-nums">
          ₩ 42,580,000
        </div>

        {/* 3-col KPI grid */}
        <div className="grid grid-cols-3 gap-2 border-t border-white/[0.08] pt-2 mb-2">
          <div>
            <div className="text-[9px] text-white/40 mb-0.5">{isKo ? '총자산' : 'ASSETS'}</div>
            <div className="text-[13px] font-bold text-white font-mono">58,200,000</div>
          </div>
          <div>
            <div className="text-[9px] text-white/40 mb-0.5">{isKo ? '총부채' : 'LIABILITIES'}</div>
            <div className="text-[13px] font-bold text-[#F87171] font-mono">15,620,000</div>
          </div>
          <div>
            <div className="text-[9px] text-white/40 mb-0.5">{isKo ? '당기순이익' : 'NET INCOME'}</div>
            <div className="text-[13px] font-bold text-[#34D399] font-mono">+3,420,000</div>
          </div>
        </div>

        {/* Bar chart */}
        <svg viewBox="0 0 348 134" xmlns="http://www.w3.org/2000/svg" width="100%" style={{ display: 'block' }}>
          {/* Gridlines */}
          <line x1="46" y1="112" x2="344" y2="112" stroke="#F3F4F6" strokeWidth="1"/>
          <text x="43" y="115" textAnchor="end" fontSize="9" fill="#9CA3AF" fontFamily="Inter,sans-serif">0</text>
          <line x1="46" y1="79" x2="344" y2="79" stroke="#F3F4F6" strokeWidth="1"/>
          <text x="43" y="82" textAnchor="end" fontSize="9" fill="#9CA3AF" fontFamily="Inter,sans-serif">50</text>
          <line x1="46" y1="46" x2="344" y2="46" stroke="#F3F4F6" strokeWidth="1"/>
          <text x="43" y="49" textAnchor="end" fontSize="9" fill="#9CA3AF" fontFamily="Inter,sans-serif">100</text>
          <line x1="46" y1="12" x2="344" y2="12" stroke="#F3F4F6" strokeWidth="1"/>
          <text x="43" y="15" textAnchor="end" fontSize="9" fill="#9CA3AF" fontFamily="Inter,sans-serif">150</text>
          <text x="50" y="10" fontSize="8" fill="#9CA3AF" fontFamily="Inter,sans-serif">{isKo ? '(만원)' : '(₩K)'}</text>
          {/* Bars - income (cyan) + expense (red) pairs */}
          {[
            [50, 57, 55, 66, 77, 35],
            [98, 51, 61, 114, 82, 30],
            [146, 39, 73, 162, 59, 53],
            [194, 26, 86, 210, 88, 24],
            [242, 50, 62, 258, 66, 46],
            [290, 26, 86, 306, 96, 16],
          ].map(([ix, iy, ih, ex, ey, eh], i) => (
            <g key={i}>
              <rect x={ix} y={iy} width="14" height={ih} rx="2" fill="#0E7490" opacity=".9"/>
              <rect x={ex} y={ey} width="14" height={eh} rx="2" fill="#F87171" opacity=".85"/>
              <text x={ix + 15} y="124" textAnchor="middle" fontSize="9" fill="#9CA3AF" fontFamily="Inter,sans-serif">{months[i]}</text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  )
}

const Hero: React.FC = () => {
  const { lang } = useLang()
  const t = translations[lang].hero
  const isKo = lang === 'ko'

  return (
    <section className="bg-canvas pt-14">
      <div className="section-container py-14 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
          {/* Left: copy */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            {/* Eyebrow */}
            <div className="text-[11px] font-bold tracking-[0.12em] uppercase text-accent mb-2.5">
              Intelligent Accounting, Effortlessly.
            </div>

            {/* Headline */}
            <h1 className="text-[38px] sm:text-[42px] font-extrabold leading-[1.2] text-t1 tracking-tight mb-4">
              {t.title1}
              <br />
              {t.title2}
            </h1>

            {/* Description */}
            <p className="text-[15px] text-t2 leading-relaxed mb-6 max-w-md">
              {t.description}
            </p>

            {/* CTAs */}
            <div className="flex flex-wrap items-center gap-3 mb-5">
              <a href="/app/" className="btn-primary text-sm py-2.5 px-5 group">
                {t.cta1}
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </a>
              <a href="#features" className="btn-secondary text-sm py-2.5 px-5 group">
                <Play className="w-3.5 h-3.5" />
                {t.cta2}
              </a>
            </div>

            {/* Maker line */}
            <p className="text-[11px] text-t4">
              by ZenithUs Labs ·{' '}
              <span className="text-accent">neogenworld.com</span>
            </p>
          </motion.div>

          {/* Right: device preview */}
          <motion.div
            initial={{ opacity: 0, y: 32 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.15 }}
          >
            <DashboardPreview lang={isKo ? 'ko' : 'en'} />
          </motion.div>
        </div>
      </div>
    </section>
  )
}

export default Hero
