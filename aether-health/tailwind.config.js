/** Design tokens live in src/styles/globals.css as RGB triplets, so every colour supports /alpha. */
const c = (v) => `rgb(var(--${v}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class'],
  theme: {
    extend: {
      colors: {
        canvas: c('canvas'),
        surface: c('surface'),
        subtle: c('subtle'),
        sunken: c('sunken'),
        line: c('line'),
        'line-strong': c('line-strong'),
        ink: { DEFAULT: c('ink'), 2: c('ink-2'), 3: c('ink-3') },
        brand: { DEFAULT: c('brand'), hover: c('brand-hover'), soft: c('brand-soft'), ink: c('brand-ink') },
        blue: { DEFAULT: c('blue'), soft: c('blue-soft') },
        ok: { DEFAULT: c('ok'), soft: c('ok-soft') },
        warn: { DEFAULT: c('warn'), soft: c('warn-soft') },
        crit: { DEFAULT: c('crit'), soft: c('crit-soft') },
        info: { DEFAULT: c('info'), soft: c('info-soft') },
        neutral: { DEFAULT: c('neutral'), soft: c('neutral-soft') },
        mon: { bg: '#08141D', surface: '#10212C', line: '#1B3240', ecg: '#3BE08E', spo2: '#35D0E8', resp: '#F2B544', text: '#E6EEF3', dim: '#7B93A3' },
      },
      fontFamily: {
        sans: ['"Anek Latin Variable"', '"Anek Devanagari Variable"', '"Anek Kannada Variable"', 'system-ui', 'sans-serif'],
        display: ['"Anek Latin Variable"', '"Anek Devanagari Variable"', '"Anek Kannada Variable"', 'system-ui', 'sans-serif'],
        mono: ['"Geist Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: {
        '2xs': ['13px', { lineHeight: '16px', letterSpacing: '0.01em' }],
        xs: ['14px', { lineHeight: '18px' }],
        sm: ['15px', { lineHeight: '20px' }],
        base: ['16px', { lineHeight: '22px' }],
        md: ['17px', { lineHeight: '24px' }],
        lg: ['18px', { lineHeight: '24px', letterSpacing: '-0.01em' }],
        xl: ['20px', { lineHeight: '26px', letterSpacing: '-0.015em' }],
        '2xl': ['24px', { lineHeight: '30px', letterSpacing: '-0.02em' }],
        '3xl': ['30px', { lineHeight: '36px', letterSpacing: '-0.025em' }],
        kpi: ['32px', { lineHeight: '36px', letterSpacing: '-0.03em' }],
      },
      borderRadius: { sm: '6px', DEFAULT: '8px', md: '10px', lg: '12px', xl: '14px', '2xl': '16px' },
      boxShadow: {
        xs: '0 1px 0 rgb(16 24 40 / 0.03)',
        card: '0 1px 2px rgb(16 24 40 / 0.04), 0 0 0 1px rgb(var(--line) / 1)',
        pop: '0 12px 32px -8px rgb(16 24 40 / 0.18), 0 0 0 1px rgb(var(--line) / 1)',
        drawer: '-24px 0 48px -24px rgb(16 24 40 / 0.22)',
        focus: '0 0 0 3px rgb(var(--brand) / 0.22)',
      },
      keyframes: {
        'pulse-ring': { '0%': { transform: 'scale(.8)', opacity: '.6' }, '100%': { transform: 'scale(2.2)', opacity: '0' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
      },
      animation: {
        'pulse-ring': 'pulse-ring 1.8s cubic-bezier(.2,.6,.4,1) infinite',
        shimmer: 'shimmer 1.4s infinite',
      },
    },
  },
  plugins: [],
};
