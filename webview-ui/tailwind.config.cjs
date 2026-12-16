/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#03050A',
          900: '#070B14',
          850: '#0C1220',
          800: '#121B2E',
          750: '#19253E',
          border: 'rgba(148, 163, 184, 0.11)',
          borderStrong: 'rgba(148, 163, 184, 0.20)',
        },
        ink: {
          primary: '#EDF2F7',
          secondary: '#B2C0D8',
          muted: '#6E82A3',
        },
        accent: {
          sky: '#38BDF8',
          indigo: '#6366F1',
          emerald: '#34D399',
          amber: '#FBBF24',
          rose: '#FB7185',
          violet: '#A78BFA',
        },
      },
      fontFamily: {
        sans: [
          'Vazirmatn',
          'IRANSansWeb(FaNum)',
          'IRANSans',
          'var(--vscode-font-family, "Inter", "Segoe UI", Tahoma, sans-serif)',
        ],
        mono: [
          'var(--vscode-editor-font-family, "JetBrains Mono", "Fira Code", Consolas, monospace)',
        ],
      },
      boxShadow: {
        popover: '0 18px 42px -10px rgba(0, 0, 0, 0.92), 0 0 0 1px rgba(148, 163, 184, 0.14)',
        glow: '0 0 0 1px rgba(56, 189, 248, 0.32), 0 8px 24px -8px rgba(56, 189, 248, 0.22)',
      },
    },
  },
  plugins: [],
};
