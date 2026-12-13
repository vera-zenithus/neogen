import React from 'react'
import { motion } from 'framer-motion'
import { BookOpen, Brain, FileDown, BarChart3, Upload, Bot } from 'lucide-react'
import { useLang } from '../context/LangContext'
import translations from '../i18n/translations'

const iconMap: Record<string, React.ReactNode> = {
  BookOpen: <BookOpen className="w-4 h-4" />,
  Brain: <Brain className="w-4 h-4" />,
  FileDown: <FileDown className="w-4 h-4" />,
  BarChart3: <BarChart3 className="w-4 h-4" />,
  Upload: <Upload className="w-4 h-4" />,
  Bot: <Bot className="w-4 h-4" />,
}

const Features: React.FC = () => {
  const { lang } = useLang()
  const t = translations[lang].features

  return (
    <section id="features" className="bg-canvas section-padding">
      <div className="section-container">
        {/* Section header */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
          className="text-center mb-8"
        >
          <h2 className="text-[22px] font-extrabold text-t1 mb-2">{t.title}</h2>
          <p className="text-[13px] text-t3">{t.description}</p>
        </motion.div>

        {/* Feature grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {t.items.map((feature, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-40px' }}
              transition={{ duration: 0.4, delay: i * 0.07 }}
              className="feat-card"
            >
              <div className="feat-icon">
                <span className="text-accent">{iconMap[feature.icon]}</span>
              </div>
              <h3 className="text-[13px] font-bold text-t1 mb-1.5">{feature.title}</h3>
              <p className="text-[12px] text-t3 leading-relaxed">{feature.description}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}

export default Features
