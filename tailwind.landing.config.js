import defaultColors from 'tailwindcss/colors';

/** @type {import('tailwindcss').Config} */
// Until-style design language (see Figma blueprint): warm paper, ink actions, signal orange accent.
export default {
  // hover styles only on devices that really hover (no sticky hovers after a tap)
  future: { hoverOnlyWhenSupported: true },
  // Only the landing page uses this theme (src/landing.css); the app keeps tailwind.config.js.
  content: ['./src/pages/LandingPage.tsx', './src/components/landing/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Geist', 'Inter', '"Noto Sans Devanagari"', '"Noto Sans Kannada"', 'system-ui', 'sans-serif'],
        // editorial display face (Until-style neo-grotesk)
        display: ['"Geist"', 'Inter', '"Noto Sans Devanagari"', '"Noto Sans Kannada"', 'system-ui', 'sans-serif'],
        // data, dates, day counters and bracketed labels
        mono: ['"Geist Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      // Until-style language: warm paper, ink for actions, one signal orange for accents/time,
      // olive only for "understood/solved", red only for real danger.
      colors: {
        // surfaces are warm off-white, never pure white
        white: '#FAF9F6',
        slate: defaultColors.slate,
        rose: defaultColors.red,
        // neutrals: page #F2F0EB, surface #FAF9F6, hairline #D9D5CB
        paper: { DEFAULT: '#F7F3EC', 50: '#FBF9F5', 100: '#F7F3EC', 200: '#E9E6DF', 300: '#D9D5CB' },
        // ink #121212; every step used for text keeps >= 4.5:1 on paper
        ink: { DEFAULT: '#121212', 700: '#2A2825', 500: '#56524B', 400: '#66625A', 300: '#A8A398' },
        // family stage: warm near-black
        night: { DEFAULT: '#121212', 800: '#1A1917', 700: '#24221F', 600: '#2F2C28' },
        // danger only
        ember: { DEFAULT: '#C42B3A', 50: '#FBECEC', 600: '#B4232F', 700: '#951C27' },
        // understood / solved only (olive)
        sage: { DEFAULT: '#545E33', 50: '#EEF0E5', 400: '#6C7844' },
        // the accent: time, counters, focus, highlights. Text on paper uses signal-ink.
        signal: { DEFAULT: '#CE5834', ink: '#A8431F', 50: '#FBEDE7', 100: '#F6DACE', 300: '#E8A285', 400: '#DB7A57' },
        // actions are ink (was teal). Light steps are warm greys for selected/hover states.
        med: {
          DEFAULT: '#121212', 50: '#EDEAE3', 100: '#E7E3DA', 200: '#D9D5CB', 300: '#E8A285', 400: '#8C877C',
          500: '#2A2825', 600: '#121212', 700: '#000000', 800: '#000000', 900: '#000000',
        },
        canvas: '#F2F0EB',
        brand: { 50: '#EDEAE3', 100: '#E7E3DA', 200: '#D9D5CB', 500: '#2A2825', 600: '#121212', 700: '#000000' },
      },
      boxShadow: {
        glass: '0 1px 0 rgba(18,18,18,0.04), 0 12px 32px -18px rgba(18,18,18,0.18)',
        soft: '0 1px 0 rgba(18,18,18,0.04), 0 8px 24px -16px rgba(18,18,18,0.16)',
        lift: '0 1px 0 rgba(18,18,18,0.04), 0 24px 48px -24px rgba(18,18,18,0.28)',
      },
      letterSpacing: { eyebrow: '0.06em' },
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
