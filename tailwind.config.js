import defaultColors from 'tailwindcss/colors';

/** @type {import('tailwindcss').Config} */
// Two voices, two colours. Marigold = the family speaking. Indigo = the hospital speaking.
// Green = they now mean the same thing (solved). Red = danger. Nothing else is coloured.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        // Anek (Ek Type, Mumbai): one family drawn for Latin, Devanagari and Kannada together
        sans: ['"Anek Latin Variable"', '"Anek Devanagari Variable"', '"Anek Kannada Variable"', 'system-ui', 'sans-serif'],
        display: ['"Anek Latin Variable"', '"Anek Devanagari Variable"', '"Anek Kannada Variable"', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace'],
      },
      // Anek is drawn small on its body, and nothing here should need squinting
      fontSize: {
        xs: ['14px', { lineHeight: '19px' }],
        sm: ['16px', { lineHeight: '22px' }],
        base: ['17px', { lineHeight: '25px' }],
        lg: ['20px', { lineHeight: '27px' }],
      },
      colors: {
        slate: defaultColors.slate,
        rose: defaultColors.red,
        // the family's voice
        marigold: { DEFAULT: '#FFB31A', 50: '#FFF6E0', 100: '#FFE9B8', 200: '#FFD980', 400: '#FFC24A', 600: '#E89A00' },
        // the hospital's voice, and every action
        med: {
          DEFAULT: '#25337F', 50: '#F0F2FA', 100: '#E2E6F5', 200: '#C5CDEB', 300: '#9FABDD', 400: '#6C7CC4',
          500: '#3B4CA3', 600: '#25337F', 700: '#1C2868', 800: '#162054', 900: '#10183F',
        },
        brand: { 50: '#F0F2FA', 100: '#E2E6F5', 200: '#C5CDEB', 500: '#3B4CA3', 600: '#25337F', 700: '#1C2868' },
        // cool neutrals tinted toward the indigo
        paper: { DEFAULT: '#F4F5F9', 50: '#FAFBFD', 100: '#F4F5F9', 200: '#EAECF3', 300: '#DDE0EA' },
        ink: { DEFAULT: '#121A3A', 700: '#2A3357', 500: '#525B7C', 400: '#626B8C', 300: '#A6ADC4' },
        night: { DEFAULT: '#10183F', 800: '#162054', 700: '#1C2868', 600: '#25337F' },
        ember: { DEFAULT: '#D12C3E', 50: '#FDECEE', 600: '#C42436', 700: '#A01B2B' },
        sage: { DEFAULT: '#0E7A52', 50: '#E3F5EC' },
        canvas: '#F4F5F9',
      },
      boxShadow: {
        glass: '0 1px 0 rgba(18,26,58,0.04), 0 12px 32px -18px rgba(18,26,58,0.18)',
        soft: '0 1px 0 rgba(18,26,58,0.04), 0 8px 24px -16px rgba(18,26,58,0.16)',
        lift: '0 1px 0 rgba(18,26,58,0.04), 0 24px 48px -24px rgba(18,26,58,0.28)',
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
