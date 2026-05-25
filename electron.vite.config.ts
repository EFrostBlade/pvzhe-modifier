import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  // ── Electron 主进程构建配置 ──────────────────────────────────
  main: {
    // externalizeDepsPlugin 自动将 node_modules 排除在打包之外
    plugins: [externalizeDepsPlugin()],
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
    resolve: {
      alias: {
        // 在 Vue 文件中可使用 @/ 代替 src/renderer/src/
        '@': resolve(__dirname, 'src/renderer/src')
      }
    }
  }
})
