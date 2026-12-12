import defaultColors from 'tailwindcss/colors';

/** @type {import('tailwindcss').Config} */
// Design language shared with Aether Health (aether-health/): white surfaces on #F5F7FA, ink text,
// teal as the one action colour, red only for danger, green only for "solved".
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '"Noto Sans Devanagari"', '"Noto Sans Kannada"', 'system-ui', 'sans-serif'],
        // headings, as in Aether Health
        display: ['Manrope', 'Inter', '"Noto Sans Devanagari"', '"Noto Sans Kannada"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      // One look with Aether Health: teal for actions only, red only for real danger, green only for "solved".
      colors: {
        slate: defaultColors.slate,
        rose: defaultColors.red,
        // neutrals: page #F5F7FA, hairline #E5EAF0
        paper: { DEFAULT: '#F5F7FA', 50: '#F8FAFC', 100: '#F5F7FA', 200: '#EEF1F5', 300: '#E5EAF0' },
        // ink #172B36; every step used for text keeps >= 4.5:1 on white
        ink: { DEFAULT: '#172B36', 700: '#243B48', 500: '#55677A', 400: '#627285', 300: '#A3AFBD' },
        // family stage: deep teal-ink
        night: { DEFAULT: '#0A1B22', 800: '#0F242C', 700: '#15313B', 600: '#1E434F' },
        // danger only
        ember: { DEFAULT: '#DC3545', 50: '#FDECEE', 600: '#C42B3A', 700: '#A1222F' },
        // solved / understood only
        sage: { DEFAULT: '#16805C', 50: '#E6F5EE' },
        // teal, the action colour (Aether brand #086F68)
        med: {
          DEFAULT: '#086F68', 50: '#EEF8F6', 100: '#E5F5F2', 200: '#BFE5DF', 300: '#8CCFC5', 400: '#46B1A3',
          500: '#13897F', 600: '#086F68', 700: '#075B56', 800: '#05524D', 900: '#043F3B',
        },
        canvas: '#F5F7FA',
        brand: { 50: '#EEF8F6', 100: '#E5F5F2', 200: '#BFE5DF', 500: '#13897F', 600: '#086F68', 700: '#075B56' },
      },
      boxShadow: {
        glass: '0 1px 0 rgba(23,43,54,0.04), 0 12px 32px -18px rgba(23,43,54,0.18)',
        soft: '0 1px 0 rgba(23,43,54,0.04), 0 8px 24px -16px rgba(23,43,54,0.16)',
        lift: '0 1px 0 rgba(23,43,54,0.04), 0 24px 48px -24px rgba(23,43,54,0.28)',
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
