/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Noto Sans Devanagari"', '"Noto Sans Kannada"', 'system-ui', 'sans-serif'],
        display: ['"Outfit"', '"Plus Jakarta Sans"', '"Noto Sans Devanagari"', '"Noto Sans Kannada"', 'system-ui', 'sans-serif'],
      },
      colors: {
        ink: '#0F2942',
        canvas: '#ECEFFA',
        brand: {
          50: '#F2F3FF',
          100: '#E3E5FE',
          200: '#C9CDFC',
          500: '#5B57F5',
          600: '#4844E2',
          700: '#3834C2',
        },
      },
      boxShadow: {
        glass: '0 14px 40px -14px rgba(31, 41, 102, 0.14)',
        soft: '0 6px 20px -6px rgba(31, 41, 102, 0.09)',
      },
      keyframes: {
        ring: { '0%': { transform: 'scale(1)', opacity: '0.55' }, '100%': { transform: 'scale(1.7)', opacity: '0' } },
        bar: { '0%,100%': { transform: 'scaleY(0.3)' }, '50%': { transform: 'scaleY(1)' } },
        slidein: { '0%': { transform: 'translateY(-12px)', opacity: '0' }, '100%': { transform: 'translateY(0)', opacity: '1' } },
        shake: { '0%,100%': { transform: 'translateX(0)' }, '25%': { transform: 'translateX(-6px)' }, '75%': { transform: 'translateX(6px)' } },
      },
      animation: {
        ring: 'ring 1.4s ease-out infinite',
        bar: 'bar 0.9s ease-in-out infinite',
        slidein: 'slidein 0.25s ease-out',
        shake: 'shake 0.35s ease-in-out 2',
      },
    },
  },
  plugins: [],
};
