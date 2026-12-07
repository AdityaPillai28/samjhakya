import defaultColors from 'tailwindcss/colors';

/** @type {import('tailwindcss').Config} */
// Design language: warm paper + ink for the nurse side, a dark immersive "night"
// surface for the family side, one serif for display type, hairlines instead of shadows.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '"Noto Sans Devanagari"', '"Noto Sans Kannada"', 'system-ui', 'sans-serif'],
        display: ['Fraunces', '"Noto Serif Devanagari"', '"Noto Sans Kannada"', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        // every existing slate-* class becomes a warm neutral that sits on paper
        slate: defaultColors.stone,
        // alerts / critical badges share the ember accent
        rose: {
          50: '#FBEFEB', 100: '#F7DDD5', 200: '#EFC0B2', 300: '#E39A86', 400: '#D6765E',
          500: '#C8553D', 600: '#B0432C', 700: '#8E3522', 800: '#6F2A1C', 900: '#4F1E14', 950: '#2E110B',
        },
        paper: { DEFAULT: '#F5F3EE', 50: '#FBFAF7', 100: '#F5F3EE', 200: '#ECE9E2', 300: '#E2DED5' },
        ink: { DEFAULT: '#151515', 700: '#2B2A28', 500: '#5E5C57', 400: '#8A8780', 300: '#B5B2AA' },
        night: { DEFAULT: '#0B0B0D', 800: '#121215', 700: '#1A1A1E', 600: '#26262B' },
        ember: { DEFAULT: '#C8553D', 50: '#FBEFEB', 600: '#B0432C', 700: '#8E3522' },
        sage: { DEFAULT: '#4F6F5A', 50: '#EEF3EF' },
        // kept for any older markup
        canvas: '#F5F3EE',
        brand: { 50: '#F5F3EE', 100: '#ECE9E2', 200: '#E2DED5', 500: '#151515', 600: '#2B2A28', 700: '#000000' },
      },
      boxShadow: {
        glass: '0 1px 0 rgba(21,21,21,0.04), 0 12px 32px -18px rgba(21,21,21,0.18)',
        soft: '0 1px 0 rgba(21,21,21,0.04), 0 8px 24px -16px rgba(21,21,21,0.16)',
        lift: '0 1px 0 rgba(21,21,21,0.04), 0 24px 48px -24px rgba(21,21,21,0.28)',
      },
      letterSpacing: { eyebrow: '0.18em' },
      keyframes: {
        ring: { '0%': { transform: 'scale(1)', opacity: '0.55' }, '100%': { transform: 'scale(1.7)', opacity: '0' } },
        bar: { '0%,100%': { transform: 'scaleY(0.3)' }, '50%': { transform: 'scaleY(1)' } },
        slidein: { '0%': { transform: 'translateY(-12px)', opacity: '0' }, '100%': { transform: 'translateY(0)', opacity: '1' } },
        shake: { '0%,100%': { transform: 'translateX(0)' }, '25%': { transform: 'translateX(-6px)' }, '75%': { transform: 'translateX(6px)' } },
        breathe: { '0%,100%': { opacity: '0.55' }, '50%': { opacity: '1' } },
      },
      animation: {
        ring: 'ring 1.4s ease-out infinite',
        bar: 'bar 0.9s ease-in-out infinite',
        slidein: 'slidein 0.3s cubic-bezier(0.22,1,0.36,1)',
        shake: 'shake 0.35s ease-in-out 2',
        breathe: 'breathe 2.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
