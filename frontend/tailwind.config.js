export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        primary: 'var(--primary)',
        surface: 'var(--surface)',
        forest: 'var(--forest)',
        nav: 'var(--nav-surface)',
      },
      fontFamily: { sans: ['Public Sans', 'sans-serif'] },
    },
  },
  plugins: [],
};
