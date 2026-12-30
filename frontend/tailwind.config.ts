import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ground: '#0A0A0A',
        panel: '#141414',
        raised: '#212121',
        line: '#2B2B2B',
        edge: '#4A4A4A',
        ink: '#F5F5F5',
        muted: '#A3A3A3',
        accent: { DEFAULT: '#FFFFFF', ink: '#0A0A0A' },
        // Putih berarti beres. Hanya yang perlu ditangani yang berwarna, dan selalu disertai bentuk atau teks.
        ok: { DEFAULT: '#F5F5F5', soft: '#212121' },
        warn: { DEFAULT: '#F0B545', soft: '#2A2213' },
        bad: { DEFAULT: '#F47070', soft: '#2E1818' }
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
