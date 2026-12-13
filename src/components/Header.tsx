import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import { useLang } from '../context/LangContext'
import translations from '../i18n/translations'
import { NeoGenWordmark } from './NeoGenLogo'

const Header: React.FC = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isScrolled, setIsScrolled] = useState(false)
  const { lang, toggleLang } = useLang()
  const t = translations[lang].nav

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 10)
    }
    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  const navItems = [
    { name: t.features, href: '#features' },
    { name: t.pricing, href: '#pricing' },
    { name: t.guide, href: '/guide', internal: true },
    { name: t.about, href: '/about', internal: true },
  ]

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 bg-white ${
        isScrolled ? 'shadow-sh1 border-b border-border-base' : 'border-b border-border-base'
      }`}
    >
      <nav className="section-container">
        <div className="flex items-center justify-between h-14">
          {/* Logo */}
          <div className="flex items-center">
            <NeoGenWordmark className="text-lg" />
          </div>

          {/* Desktop Navigation */}
          <div className="hidden md:flex items-center gap-6">
            {navItems.map((item) =>
              item.internal ? (
                <Link
                  key={item.name}
                  to={item.href}
                  className="text-sm font-medium text-t3 hover:text-t1 transition-colors duration-200"
                >
                  {item.name}
                </Link>
              ) : (
                <a
                  key={item.name}
                  href={item.href}
                  className="text-sm font-medium text-t3 hover:text-t1 transition-colors duration-200"
                >
                  {item.name}
                </a>
              )
            )}

            {/* Language Toggle */}
            <div className="flex gap-0.5 bg-canvas border border-border-base rounded-md p-0.5">
              <button
                onClick={() => lang !== 'ko' && toggleLang()}
                className={`text-xs font-semibold px-2.5 py-1 rounded transition-all duration-150 ${
                  lang === 'ko'
                    ? 'bg-white text-accent shadow-sh1'
                    : 'text-t3 hover:text-t2'
                }`}
              >
                KO
              </button>
              <button
                onClick={() => lang !== 'en' && toggleLang()}
                className={`text-xs font-semibold px-2.5 py-1 rounded transition-all duration-150 ${
                  lang === 'en'
                    ? 'bg-white text-accent shadow-sh1'
                    : 'text-t3 hover:text-t2'
                }`}
              >
                EN
              </button>
            </div>

            <a
              href="/app/"
              className="btn-primary text-sm py-2 px-4"
            >
              {t.startFree}
            </a>
          </div>

          {/* Mobile menu button */}
          <div className="md:hidden flex items-center gap-2">
            <div className="flex gap-0.5 bg-canvas border border-border-base rounded-md p-0.5">
              <button
                onClick={() => lang !== 'ko' && toggleLang()}
                className={`text-xs font-semibold px-2 py-1 rounded ${
                  lang === 'ko' ? 'bg-white text-accent shadow-sh1' : 'text-t3'
                }`}
              >
                KO
              </button>
              <button
                onClick={() => lang !== 'en' && toggleLang()}
                className={`text-xs font-semibold px-2 py-1 rounded ${
                  lang === 'en' ? 'bg-white text-accent shadow-sh1' : 'text-t3'
                }`}
              >
                EN
              </button>
            </div>
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="p-2 rounded-lg text-t3 hover:text-t1 transition-colors"
            >
              {isMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation */}
        {isMenuOpen && (
          <div className="md:hidden bg-white rounded-xl mt-2 shadow-sh2 border border-border-base overflow-hidden">
            <div className="px-5 py-3 space-y-1">
              {navItems.map((item) =>
                item.internal ? (
                  <Link
                    key={item.name}
                    to={item.href}
                    className="block py-2.5 text-sm text-t2 hover:text-t1 font-medium border-b border-border-base last:border-0 transition-colors"
                    onClick={() => setIsMenuOpen(false)}
                  >
                    {item.name}
                  </Link>
                ) : (
                  <a
                    key={item.name}
                    href={item.href}
                    className="block py-2.5 text-sm text-t2 hover:text-t1 font-medium border-b border-border-base last:border-0 transition-colors"
                    onClick={() => setIsMenuOpen(false)}
                  >
                    {item.name}
                  </a>
                )
              )}
              <a
                href="/app/"
                className="block w-full text-center py-2.5 mt-2 bg-accent hover:bg-accent-hover text-white rounded-lg font-bold text-sm transition-colors"
                onClick={() => setIsMenuOpen(false)}
              >
                {t.startFree}
              </a>
            </div>
          </div>
        )}
      </nav>
    </header>
  )
}

export default Header
