import React, { useEffect, useState } from 'react'
import Hero from './Hero'
import Features from './Features'
import Pricing from './Pricing'
import NeoChat from './NeoChat'

const LogoutBanner: React.FC = () => {
  const [visible, setVisible] = useState(false)
  const [isKo, setIsKo] = useState(true)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('loggedout') !== '1') return
    const lang = params.get('lang') || localStorage.getItem('neogen_language') || 'ko'
    setIsKo(lang !== 'en')
    setVisible(true)
    // URL 정리 (히스토리 오염 방지)
    window.history.replaceState(null, '', window.location.pathname)
    const timer = setTimeout(() => setVisible(false), 4000)
    return () => clearTimeout(timer)
  }, [])

  if (!visible) return null

  return (
    <div
      style={{
        position: 'fixed', top: 72, left: '50%', transform: 'translateX(-50%)',
        zIndex: 9000, background: '#0d9488', color: '#fff',
        padding: '10px 24px', borderRadius: 12, fontSize: 14, fontWeight: 600,
        boxShadow: '0 4px 20px rgba(0,0,0,0.3)', pointerEvents: 'none',
        opacity: visible ? 1 : 0, transition: 'opacity 0.3s',
      }}
    >
      {isKo ? '안전하게 로그아웃되었습니다.' : 'You have been safely signed out.'}
    </div>
  )
}

const Home: React.FC = () => {
  return (
    <main>
      <LogoutBanner />
      <Hero />
      <Features />
      <Pricing />
      <NeoChat />
    </main>
  )
}

export default Home
