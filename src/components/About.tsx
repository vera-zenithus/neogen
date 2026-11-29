import React from 'react'
import { motion } from 'framer-motion'
import { Target, Users, Lightbulb, Mail, ArrowRight } from 'lucide-react'
import { useLang } from '../context/LangContext'

const content = {
  ko: {
    badge: 'About NeoGen',
    title: '회계를 모두를 위해',
    subtitle: '복잡한 복식부기를 누구나 쉽게. NeoGen은 그 믿음에서 시작했습니다.',
    mission: {
      label: '미션',
      title: '우리가 NeoGen을 만드는 이유',
      body: 'NeoGen은 소규모 기관, 비영리단체, 스타트업이 전문 회계 소프트웨어의 복잡함 없이도 정확하고 신뢰할 수 있는 재무 관리를 할 수 있도록 돕기 위해 탄생했습니다. 회계는 규모가 작다고 덜 중요한 게 아닙니다. NeoGen은 AI 기술로 그 간극을 메웁니다.',
    },
    values: [
      {
        icon: 'Target',
        title: '정확성',
        description: 'IFRS/GAAP의 복식부기 원칙에 따른 엔진으로 차변·대변을 자동 검증합니다.',
      },
      {
        icon: 'Lightbulb',
        title: '접근성',
        description: '회계 전문 지식이 없어도 누구나 사용할 수 있는 직관적인 인터페이스를 설계합니다.',
      },
      {
        icon: 'Users',
        title: '신뢰',
        description: '사용자 데이터는 Firebase로 안전하게 보호되며, 투명한 운영 방침을 유지합니다.',
      },
    ],
    zenithus: {
      label: '개발사',
      title: 'Zenithus Labs',
      body: 'Zenithus Labs는 AI, 사회혁신, 지속가능성을 연구하고 실행하는 글로벌 리서치 인텔리전스 기관입니다. "We research. We build. We act."라는 슬로건 아래, 기술이 사람의 삶을 실질적으로 개선할 수 있는 방향을 끊임없이 탐구합니다. NeoGen은 거버넌스(G) 분야의 연구를 실행으로 옮긴 결과물입니다.',
      site: 'zenithuslabs.com 방문하기',
      siteUrl: 'https://zenithuslabs.com',
    },
    contact: {
      label: '문의',
      title: '궁금한 점이 있으신가요?',
      body: '기능 요청, 파트너십, 미디어 문의 등 언제든지 연락 주세요.',
      email: 'support@neogenworld.com',
    },
  },
  en: {
    badge: 'About NeoGen',
    title: 'Accounting for Everyone',
    subtitle: 'Complex double-entry bookkeeping made simple for everyone. That belief is where NeoGen began.',
    mission: {
      label: 'Mission',
      title: 'Why We Built NeoGen',
      body: 'NeoGen was created to help small organizations, nonprofits, and startups manage their finances accurately and reliably — without the complexity of traditional accounting software. Accounting doesn\'t matter less just because you\'re small. NeoGen bridges that gap with AI.',
    },
    values: [
      {
        icon: 'Target',
        title: 'Accuracy',
        description: 'Our double-entry engine, built on IFRS/GAAP principles, checks every debit and credit.',
      },
      {
        icon: 'Lightbulb',
        title: 'Accessibility',
        description: 'Designed so anyone can use it — no accounting expertise required.',
      },
      {
        icon: 'Users',
        title: 'Trust',
        description: 'User data is secured via Firebase, and we maintain a transparent operating policy.',
      },
    ],
    zenithus: {
      label: 'Developer',
      title: 'Zenithus Labs',
      body: 'Zenithus Labs is a global research intelligence institution that studies and acts on AI, social innovation, and sustainability. Under the motto "We research. We build. We act.", we continuously explore how technology can meaningfully improve people\'s lives. NeoGen is the operational result of our research in the Governance (G) domain.',
      site: 'Visit zenithuslabs.com',
      siteUrl: 'https://zenithuslabs.com',
    },
    contact: {
      label: 'Contact',
      title: 'Have a question?',
      body: 'Feature requests, partnerships, media inquiries — reach out anytime.',
      email: 'support@neogenworld.com',
    },
  },
}

const iconMap: Record<string, React.ReactNode> = {
  Target: <Target className="w-6 h-6" />,
  Lightbulb: <Lightbulb className="w-6 h-6" />,
  Users: <Users className="w-6 h-6" />,
}

const About: React.FC = () => {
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

      {/* Mission */}
      <section className="section-padding">
        <div className="section-container max-w-3xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
          >
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 text-sm font-medium mb-4">
              {t.mission.label}
            </div>
            <h2 className="text-3xl font-bold text-white mb-6">{t.mission.title}</h2>
            <p className="text-slate-400 text-lg leading-relaxed">{t.mission.body}</p>
          </motion.div>
        </div>
      </section>

      {/* Values */}
      <section className="section-padding bg-gradient-to-b from-navy-900 via-navy-800/20 to-navy-900">
        <div className="section-container">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-4xl mx-auto">
            {t.values.map((v, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.1 }}
                className="glass-card p-6"
              >
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-500/20 to-teal-500/20 border border-cyan-500/20 flex items-center justify-center text-cyan-400 mb-4">
                  {iconMap[v.icon]}
                </div>
                <h3 className="text-lg font-semibold text-white mb-2">{v.title}</h3>
                <p className="text-slate-400 text-sm leading-relaxed">{v.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Zenithus Labs */}
      <section className="section-padding">
        <div className="section-container max-w-3xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
          >
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 text-sm font-medium mb-4">
              {t.zenithus.label}
            </div>
            <h2 className="text-3xl font-bold text-white mb-6">{t.zenithus.title}</h2>
            <p className="text-slate-400 text-lg leading-relaxed mb-6">{t.zenithus.body}</p>
            <a
              href={t.zenithus.siteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-cyan-400 hover:text-cyan-300 font-medium transition-colors"
            >
              {t.zenithus.site}
              <ArrowRight className="w-4 h-4" />
            </a>
          </motion.div>
        </div>
      </section>

      {/* Contact */}
      <section className="section-padding">
        <div className="section-container max-w-3xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="glass-card p-8 text-center"
          >
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 text-sm font-medium mb-4">
              {t.contact.label}
            </div>
            <h2 className="text-2xl font-bold text-white mb-3">{t.contact.title}</h2>
            <p className="text-slate-400 mb-6">{t.contact.body}</p>
            <a
              href={`mailto:${t.contact.email}`}
              className="inline-flex items-center gap-2 btn-primary"
            >
              <Mail className="w-4 h-4" />
              {t.contact.email}
            </a>
          </motion.div>
        </div>
      </section>
    </main>
  )
}

export default About
