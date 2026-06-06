/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#22c55e',
        dark: '#0f172a',
        card: '#1e293b',
        muted: '#94a3b8',
      },
    },
  },
  plugins: [],
};
