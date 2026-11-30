/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Noto Sans"', '"Noto Sans Devanagari"', '"Noto Sans Kannada"', 'system-ui', 'sans-serif'],
      },
      colors: {
        ink: '#0f172a',
        brand: { 50: '#eef7f6', 100: '#d5ecea', 500: '#0f766e', 600: '#0d6560', 700: '#0b524e' },
      },
      keyframes: {
        ring: { '0%': { transform: 'scale(1)', opacity: '0.6' }, '100%': { transform: 'scale(1.7)', opacity: '0' } },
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
