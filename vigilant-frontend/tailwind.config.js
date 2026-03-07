/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        soil:    '#2C1810',
        bark:    '#5C3D2E',
        amber:   '#D4A017',
        harvest: '#E8C547',
        meadow:  '#4A7C59',
        sage:    '#7A9E7E',
        frost:   '#EEF5EF',
        cream:   '#FAF6EF',
        clay:    '#C4956A',
        cricket: '#8B9E8A',
      },
      fontFamily: {
        display: ['"Playfair Display"', 'Georgia', 'serif'],
        serif:   ['"DM Serif Display"', 'Georgia', 'serif'],
        sans:    ['"DM Sans"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}