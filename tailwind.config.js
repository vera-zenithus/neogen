/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: '#F4F6F9',
        'deep-navy': '#0D1F26',
        'deep-navy-2': '#132C35',
        'deep-navy-bar': '#0A1A20',
        accent: {
          DEFAULT: '#0E7490',
          hover: '#0C6A82',
          light: '#E0F4F8',
        },
        t1: '#111827',
        t2: '#374151',
        t3: '#6B7280',
        t4: '#9CA3AF',
        'border-base': '#E5E7EB',
        navy: {
          900: '#0a0f1e',
          800: '#0d1530',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        sh1: '0 1px 3px rgba(0,0,0,.08), 0 1px 2px rgba(0,0,0,.04)',
        sh2: '0 4px 8px rgba(0,0,0,.08), 0 1px 3px rgba(0,0,0,.04)',
        sh3: '0 10px 24px rgba(0,0,0,.12), 0 4px 8px rgba(0,0,0,.06)',
        device: '0 20px 48px rgba(0,0,0,.18)',
      },
      animation: {
        'fade-in': 'fadeIn 0.8s ease-out forwards',
        'slide-up': 'slideUp 0.6s ease-out forwards',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { transform: 'translateY(20px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
      },
    },
  },
  plugins: [],
}
