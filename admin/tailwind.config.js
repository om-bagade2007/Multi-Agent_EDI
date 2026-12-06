/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        admin: {
          bg: '#090D16',
          card: '#111827',
          border: '#1F2937',
        }
      }
    },
  },
  plugins: [],
}

