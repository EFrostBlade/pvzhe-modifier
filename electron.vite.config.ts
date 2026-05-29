import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import { loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

const DEFAULT_UPDATE_SERVER = 'http://127.0.0.1:13669'
const DEFAULT_RELAY_CONTROL_URL = 'wss://relay.example.com/v1/control'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const updateServer = (env.PVZHE_UPDATE_SERVER || DEFAULT_UPDATE_SERVER).replace(/\/$/, '')
  const relayControlUrl = env.PVZHE_RELAY_CONTROL_URL || DEFAULT_RELAY_CONTROL_URL
  const appDefines = {
    __PVZHE_UPDATE_SERVER__: JSON.stringify(updateServer),
    __PVZHE_RELAY_CONTROL_URL__: JSON.stringify(relayControlUrl)
  }

  return {
    // ── Electron 主进程构建配置 ──────────────────────────────────
    main: {
      // externalizeDepsPlugin 自动将 node_modules 排除在打包之外
      plugins: [externalizeDepsPlugin()],
      define: appDefines,
      build: {
        rollupOptions: {
          input: {
            index: resolve(__dirname, 'src/main/index.ts')
          }
        }
      }
    },

    // ── Preload 预加载脚本构建配置 ────────────────────────────────
    preload: {
      plugins: [externalizeDepsPlugin()],
      define: appDefines,
      build: {
        rollupOptions: {
          input: {
            index: resolve(__dirname, 'src/preload/index.ts')
          }
        }
      }
    },

    // ── Vue 渲染进程（Vite）构建配置 ────────────────────────────
    renderer: {
      plugins: [vue()],
      define: appDefines,
      resolve: {
        alias: {
          // 在 Vue 文件中可使用 @/ 代替 src/renderer/src/
          '@': resolve(__dirname, 'src/renderer/src')
        }
      }
    }
  }
})
