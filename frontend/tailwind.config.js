/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          red: '#DC2626',
          blue: '#2563EB',
          amber: '#D97706',
          dark: '#0F172A',
        }
      }
    },
  },
  plugins: [],
}

