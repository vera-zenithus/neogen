import React from 'react'
import { Routes, Route } from 'react-router-dom'
import Header from './components/Header'
import Home from './components/Home'
import About from './components/About'
import Guide from './components/Guide'
import AccountDeleted from './components/AccountDeleted'
import Footer from './components/Footer'

const App: React.FC = () => {
  return (
    <div className="min-h-screen bg-navy-900 text-slate-100">
      <Header />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/guide" element={<Guide />} />
        <Route path="/account-deleted" element={<AccountDeleted />} />
      </Routes>
      <Footer />
    </div>
  )
}

export default App
