/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/renderer/index.html',
    './src/renderer/src/**/*.{vue,js,ts,jsx,tsx}',
    './src/mobile/**/*.{html,vue,js,ts,jsx,tsx}'
  ],
  theme: {
    extend: {
      colors: {
        'ws-connected': '#22c55e',
        'ws-disconnected': '#ef4444',
        'ws-connecting': '#eab308'
      }
    }
  },
  plugins: []
}
