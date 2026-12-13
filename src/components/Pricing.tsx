import React from 'react'
import { motion } from 'framer-motion'
import { Check, Star, Zap } from 'lucide-react'
import { useLang } from '../context/LangContext'
import translations from '../i18n/translations'

const Pricing: React.FC = () => {
  const { lang } = useLang()
  const t = translations[lang].pricing

  const [loading, setLoading] = React.useState<string | null>(null)

  const handleCheckout = async (plan: any) => {
    if (plan.price === '0') {
      window.location.href = lang === 'en' ? `${plan.href}?lang=en` : plan.href
      return
    }

    if (plan.price === 'custom') {
      window.location.href = plan.href
      return
    }

    setLoading(plan.name)
    try {
      // 결제는 로그인한 계정에 연결되어야 하므로 앱에서 진행한다.
      // 앱이 ?upgrade= 값을 읽어 업그레이드 창을 연다 (로그인 안 되어 있으면 로그인부터).
      const upgradePlan = plan.name === 'Pro_Yearly' ? 'pro_yearly' : 'pro_monthly'
      const langParam = lang === 'en' ? '&lang=en' : ''
      window.location.href = `/app/?upgrade=${upgradePlan}${langParam}`
    } catch (error) {
      console.error('Checkout error:', error)
      alert(lang === 'ko' ? '결제 창을 여는 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' : 'Error opening checkout. Please try again later.')
    } finally {
      setLoading(null)
    }
  }

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren: 0.15 },
    },
  }

  const cardVariants = {
    hidden: { opacity: 0, y: 40 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.5 } },
  }

  return (
    <section id="pricing" className="section-padding bg-white border-t border-border-base">
      <div className="section-container">
        {/* Section header */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
          className="text-center mb-10"
        >
          <h2 className="text-[22px] font-extrabold text-t1 mb-2">{t.title}</h2>
          <p className="text-[13px] text-t3">{t.description}</p>
        </motion.div>

        {/* Pricing cards */}
        <motion.div
          variants={containerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: '-50px' }}
          className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto"
        >
          {t.plans.map((plan, i) => (
            <motion.div
              key={i}
              variants={cardVariants}
              className={`relative flex flex-col h-full p-7 rounded-xl ${
                plan.highlighted
                  ? 'bg-deep-navy border-2 border-accent/60 shadow-sh3'
                  : 'bg-white border border-border-base shadow-sh1'
              }`}
            >
              {/* Popular badge */}
              {plan.highlighted && (
                <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-gradient-to-r from-amber-500 to-orange-500 text-white text-[10px] font-extrabold px-3 py-1 rounded-full uppercase tracking-widest shadow-lg flex items-center gap-1.5 whitespace-nowrap">
                  <Star className="w-3 h-3 fill-white" />
                  {lang === 'ko' ? 'EARLY BIRD (런칭 한정 특가)' : 'Early Bird Launch Special'}
                </div>
              )}

              {/* Plan name */}
              <div className="mb-5">
                <h3 className={`text-base font-bold mb-1 ${plan.highlighted ? 'text-white' : 'text-t1'}`}>
                  {plan.name}
                </h3>
                <p className={`text-sm leading-relaxed ${plan.highlighted ? 'text-white/60' : 'text-t3'}`}>
                  {plan.description}
                </p>
              </div>

              {/* Price */}
              <div className="mb-6">
                {plan.price === 'custom' ? (
                  <div>
                    <span className={`text-4xl font-extrabold ${plan.highlighted ? 'text-white' : 'text-t1'}`}>{lang === 'ko' ? '문의' : 'Custom'}</span>
                    <div className={`text-sm mt-1 ${plan.highlighted ? 'text-white/50' : 'text-t4'}`}>{lang === 'ko' ? '규모에 따라 협의' : 'Tailored to your scale'}</div>
                  </div>
                ) : (
                  <div>
                    {(plan as any).originalPrice && (
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`text-sm line-through ${plan.highlighted ? 'text-white/40' : 'text-t4'}`}>${(plan as any).originalPrice}{t.monthly}</span>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-600 border border-amber-300">
                          {lang === 'ko' ? '얼리 액세스' : 'Early Access'}
                        </span>
                      </div>
                    )}
                    <div className="flex items-baseline gap-1">
                      <span className={`text-sm ${plan.highlighted ? 'text-white/50' : 'text-t3'}`}>{(t as any).currency || '$'}</span>
                      <span className={`text-5xl font-extrabold ${plan.highlighted ? 'text-white' : 'text-t1'}`}>{plan.price}</span>
                      {parseInt(plan.price) > 0 && (
                        <span className={`text-sm ${plan.highlighted ? 'text-white/50' : 'text-t3'}`}>{t.monthly}</span>
                      )}
                    </div>
                    {parseInt(plan.price) === 0 && (
                      <div className={`text-sm mt-1 ${plan.highlighted ? 'text-white/50' : 'text-t4'}`}>
                        {lang === 'ko' ? '영구 무료' : 'Forever free'}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Features list */}
              <ul className="space-y-2.5 mb-6 flex-1">
                {plan.features.map((feature, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <div className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                      plan.highlighted
                        ? 'bg-accent/30 text-white'
                        : 'bg-accent-light text-accent'
                    }`}>
                      <Check className="w-2.5 h-2.5" />
                    </div>
                    <span className={`text-sm ${plan.highlighted ? 'text-white/80' : 'text-t2'}`}>{feature}</span>
                  </li>
                ))}
              </ul>

              {/* Annual CTA for Pro */}
              {plan.highlighted && (
                <button
                  onClick={() => handleCheckout({ ...plan, name: 'Pro_Yearly' })}
                  disabled={loading !== null}
                  className="w-full text-center py-2.5 px-5 rounded-lg font-medium text-sm transition-colors mb-2 bg-white/10 text-white/70 hover:bg-white/15 border border-white/10 disabled:opacity-50"
                >
                  {loading === 'Pro_Yearly'
                    ? (lang === 'ko' ? '연결 중...' : 'Connecting...')
                    : (lang === 'ko' ? '연간권 $99/년으로 시작 (약 41% 절약)' : 'Annual plan — $99/year (save ~41%)')}
                </button>
              )}

              {/* CTA Button */}
              <button
                onClick={() => handleCheckout(plan)}
                disabled={loading !== null}
                className={`w-full text-center py-3 px-5 rounded-lg font-bold text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50 ${
                  plan.highlighted
                    ? 'bg-accent hover:bg-accent-hover text-white'
                    : 'bg-canvas hover:bg-border-base text-t1 border border-border-base'
                }`}
              >
                {loading === plan.name ? (
                  lang === 'ko' ? '연결 중...' : 'Connecting...'
                ) : (
                  <>
                    {plan.highlighted && <Zap className="w-4 h-4" />}
                    {plan.cta}
                  </>
                )}
              </button>
            </motion.div>
          ))}
        </motion.div>

        {/* Bottom note */}
        <motion.p
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, delay: 0.5 }}
          className="text-center text-t4 text-[12px] mt-8"
        >
          {lang === 'ko'
            ? '구독 취소 시 기간 만료까지 이용 가능 · 결제 후 14일 이내 전액 환불 · 연간권 약 41% 절약'
            : 'Cancel anytime · access until period end · Full refund within 14 days · Save ~41% with annual plan'}
        </motion.p>
      </div>
    </section>
  )
}

export default Pricing
