/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,html}"
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Be Vietnam Pro"', 'Inter', 'system-ui', 'sans-serif'],
        display: ['"Quicksand"', '"Be Vietnam Pro"', 'system-ui', 'sans-serif'],
        hand: ['"Patrick Hand"', '"Quicksand"', 'cursive'],
        serif: ['Georgia', '"Times New Roman"', '"Noto Serif"', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace']
      },
      colors: {
        cream: {
          bg: '#F3EFE7',
          warm: '#EFE9DD',
          sand: '#EAE2D3',
          border: '#E2D9C8',
          track: '#E4DCCB'
        },
        honey: {
          50: '#FFF6E8',
          100: '#FEE8C2',
          200: '#FBD594',
          400: '#F6A042',
          500: '#F28C28',
          600: '#DC7715',
          700: '#B45A08'
        },
        leaf: {
          50: '#EEF9F1',
          100: '#D6F1DD',
          500: '#4E9456',
          600: '#377740'
        },
        lavender: {
          50: '#F5F0FF',
          100: '#E7DCFC',
          500: '#7C5CBF',
          600: '#5D42A3'
        },
        skysoft: {
          50: '#EEF6FF',
          100: '#D9EBFE',
          600: '#1E568E'
        },
        ink: {
          900: '#1E241E',
          800: '#2E362E',
          700: '#424B42',
          600: '#566056',
          500: '#687367',
          400: '#8C968A',
          300: '#BAC3B8'
        }
      },
      boxShadow: {
        'nyan': '0 2px 4px rgba(42, 36, 24, 0.04), 0 16px 38px -14px rgba(68, 52, 26, 0.13)',
        'nyan-hover': '0 4px 10px rgba(42, 36, 24, 0.06), 0 20px 42px -14px rgba(68, 52, 26, 0.17)',
        'nyan-sm': '0 1px 2px rgba(42, 36, 24, 0.04), 0 8px 22px -10px rgba(68, 52, 26, 0.09)',
        'nyan-pill': '0 2px 8px -2px rgba(68, 52, 26, 0.11), 0 0 0 1px rgba(42, 36, 24, 0.05)',
        'nyan-dock': '0 -8px 28px -8px rgba(42, 36, 24, 0.12)',
        'xs': '0 1px 2px 0 rgba(42, 36, 24, 0.05)'
      },
      spacing: {
        '4.5': '1.125rem'
      }
    }
  },
  plugins: []
};
