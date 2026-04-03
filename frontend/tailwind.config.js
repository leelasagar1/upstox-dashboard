/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: {
          primary: '#080810',
          secondary: '#0f0f1a',
          card: '#13131f',
          hover: '#1a1a2e',
          border: '#1e1e35',
        },
        accent: {
          blue: '#4f8ef7',
          green: '#22c55e',
          red: '#f43f5e',
          yellow: '#f59e0b',
          purple: '#a855f7',
          cyan: '#06b6d4',
          orange: '#f97316',
        },
        text: {
          primary: '#e8e8f0',
          secondary: '#8888a8',
          muted: '#4a4a6a',
        },
        nse: '#1d6fa4',
        bse: '#c0392b',
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
    },
  },
  plugins: [],
}
