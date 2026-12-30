import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ground: '#ECEAEF',
        line: '#D8D2DB',
        ink: '#2A1428',
        muted: '#6B5E6D',
        plum: { DEFAULT: '#4B1B45', deep: '#3A1436', bright: '#6A2A62', soft: '#F4ECF2', pale: '#E9B8DF' },
        // Tiga kondisi sambungan. Selalu dipasangkan dengan bentuk atau teks, tidak hanya warna.
        ok: { DEFAULT: '#12775A', soft: '#E3F1EC' },
        warn: { DEFAULT: '#9A5A00', soft: '#F8EEDC' },
        bad: { DEFAULT: '#BF2B2B', soft: '#F9E6E4' }
      },
      fontFamily: {
        sans: ['Barlow', 'system-ui', 'sans-serif'],
        label: ['"Barlow Semi Condensed"', 'Barlow', 'system-ui', 'sans-serif']
      },
      // Barlow tampak lebih kecil dari font sistem, jadi ukuran kecilnya dinaikkan sedikit.
      fontSize: { xs: ['0.8125rem', '1.15rem'], sm: ['0.9375rem', '1.35rem'] }
    }
  },
  plugins: []
} satisfies Config
