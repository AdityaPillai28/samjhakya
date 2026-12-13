import defaultColors from 'tailwindcss/colors';

/** @type {import('tailwindcss').Config} */
// Design language: clinical. White surfaces on cool grey, navy text, hospital blue
// as the one action colour, standard red / amber / green for clinical status.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '"Noto Sans Devanagari"', '"Noto Sans Kannada"', 'system-ui', 'sans-serif'],
        // one clinical sans everywhere; "display" is kept as an alias for older markup
        display: ['Inter', '"Noto Sans Devanagari"', '"Noto Sans Kannada"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        slate: defaultColors.slate,
        rose: defaultColors.red,
        // cool hospital greys for surfaces
        paper: { DEFAULT: '#F2F5F9', 50: '#F8FAFC', 100: '#F2F5F9', 200: '#E8EDF3', 300: '#D7DFE9' },
        // navy text
        ink: { DEFAULT: '#0E1B2E', 700: '#1D2C42', 500: '#4A5A70', 400: '#6B7A8F', 300: '#A7B3C2' },
        // family stage: deep hospital navy
        night: { DEFAULT: '#061629', 800: '#0A1F38', 700: '#0F2A4A', 600: '#183A62' },
        // clinical red: alerts, critical, wrong
        ember: { DEFAULT: '#D92D20', 50: '#FEF3F2', 600: '#B42318', 700: '#912018' },
        // clinical green: understood, all clear
        sage: { DEFAULT: '#067647', 50: '#ECFDF3' },
        // primary: hospital blue
        med: {
          DEFAULT: '#0B5CC9', 50: '#EFF5FF', 100: '#DCE9FD', 200: '#BCD5FB', 300: '#8DB8F6', 400: '#4F91EE',
          500: '#1A6FE0', 600: '#0B5CC9', 700: '#0A4BA3', 800: '#0C3D82', 900: '#0E3166',
        },
        canvas: '#F2F5F9',
        brand: { 50: '#EFF5FF', 100: '#DCE9FD', 200: '#BCD5FB', 500: '#1A6FE0', 600: '#0B5CC9', 700: '#0A4BA3' },
      },
      boxShadow: {
        glass: '0 1px 0 rgba(14,27,46,0.04), 0 12px 32px -18px rgba(14,27,46,0.18)',
        soft: '0 1px 0 rgba(14,27,46,0.04), 0 8px 24px -16px rgba(14,27,46,0.16)',
        lift: '0 1px 0 rgba(14,27,46,0.04), 0 24px 48px -24px rgba(14,27,46,0.28)',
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
