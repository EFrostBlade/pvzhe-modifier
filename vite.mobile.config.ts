import { resolve } from 'path'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

const DEFAULT_UPDATE_SERVER = 'http://39.164.72.154:13669'
const DEFAULT_RELAY_CONTROL_URL = 'wss://relay.example.com/v1/control'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const updateServer = (env.PVZHE_UPDATE_SERVER || DEFAULT_UPDATE_SERVER).replace(/\/$/, '')
  const relayControlUrl = env.PVZHE_RELAY_CONTROL_URL || DEFAULT_RELAY_CONTROL_URL

  return {
    root: resolve(__dirname, 'src/mobile'),
    base: './',
    plugins: [vue()],
    define: {
      __PVZHE_UPDATE_SERVER__: JSON.stringify(updateServer),
      __PVZHE_RELAY_CONTROL_URL__: JSON.stringify(relayControlUrl)
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src/renderer/src')
      }
    },
    build: {
      emptyOutDir: true,
      outDir: resolve(__dirname, 'android-control/app/src/main/assets/web')
    }
  }
})
