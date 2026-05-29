<script setup lang="ts">
/**
 * 根组件 App.vue
 * 布局：
 *   左侧固定栏 — 游戏路径选择 + 启动器 + Mod 管理
 *   右侧主区域 — Tab 导航：中控台 / 植物修改 / 僵尸修改 / 场地修改 / 卡槽修改
 */
import { computed, onMounted, ref, watch } from 'vue'
import GameDirSelector from './components/GameDirSelector.vue'
import GameLauncher from './components/GameLauncher.vue'
import ModManager from './components/ModManager.vue'
import ConsolePanel from './components/ConsolePanel.vue'
import FieldEditor from './components/FieldEditor.vue'
import SlotEditor from './components/SlotEditor.vue'
import FieldPlacementEditor from './components/FieldPlacementEditor.vue'
import PlantPanel from './components/PlantPanel.vue'
import ZombiePanel from './components/ZombiePanel.vue'
import ProjectilePanel from './components/ProjectilePanel.vue'
import FireComponentPanel from './components/FireComponentPanel.vue'
import RelayLobby from './components/RelayLobby.vue'
import AboutPage from './components/AboutPage.vue'
import { useGameState } from './composables/useGameState'
import { useSavedGameConfig } from './composables/useSavedGameConfig'

const appVersion = ref('')
const { isConnected, lastMessage, lastMessageType } = useGameState()
const {
  savedConfigCount, autoApplySavedConfig, savedConfigMessage, savedConfigMessageType,
  applySavedGameConfig, clearSavedGameConfig,
} = useSavedGameConfig()

const toastMessage = computed(() => savedConfigMessage.value || lastMessage.value)
const toastType = computed(() => savedConfigMessage.value ? savedConfigMessageType.value : lastMessageType.value)
const appliedSavedThisConnection = ref(false)

watch(isConnected, connected => {
  if (!connected) {
    appliedSavedThisConnection.value = false
    return
  }
  if (!appliedSavedThisConnection.value && autoApplySavedConfig.value && savedConfigCount.value > 0) {
    appliedSavedThisConnection.value = true
    setTimeout(() => applySavedGameConfig(), 300)
  }
})

function clearSavedConfigWithConfirm() {
  if (savedConfigCount.value === 0) return
  if (window.confirm('清空所有已保存的配置修改？')) clearSavedGameConfig()
}

onMounted(async () => {
  try {
    appVersion.value = await window.api.getAppVersion()
  } catch { /* 开发模式下忽略 */ }
})

// ─── Tab 定义 ─────────────────────────────────────────────────────────────────
const TABS = [
  { id: 'console',     label: '中控台' },
  { id: 'relay',       label: '联机大厅' },
  { id: 'common',      label: '常用功能' },
  { id: 'placement',   label: '场地修改' },
  { id: 'slot',        label: '卡槽修改' },
  { id: 'plant',       label: '植物修改' },
  { id: 'zombie',      label: '僵尸修改' },
  { id: 'projectile',    label: '射弹修改' },
  { id: 'firecomponent', label: '开火组件' },
  { id: 'about',       label: '关于' },
] as const

type TabId = typeof TABS[number]['id']
const activeTab = ref<TabId>('console')
</script>

<template>
  <div class="h-full flex flex-col bg-gray-900 text-gray-100 select-none">

    <!-- ── 顶部标题栏 ──────────────────────────────────────────────────────── -->
    <header class="flex items-center gap-4 px-6 py-3 bg-gray-950 border-b border-gray-800 shrink-0">
      <div class="flex items-center gap-3 shrink-0">
        <div class="w-7 h-7 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 shrink-0" />
        <span class="font-bold text-base tracking-wide">杂交重制版修改器</span>
      </div>
      <p class="flex-1 text-center text-xs text-amber-400 font-medium leading-snug">
        ⚠&nbsp;本软件<span class="font-bold text-amber-300">完全免费</span> — 若你通过付费、关注、点赞或任何使分享者获益的途径获取，则说明你已上当受骗
      </p>
      <span v-if="appVersion" class="text-xs text-gray-500 font-mono shrink-0">v{{ appVersion }}</span>
    </header>

    <!-- ── 主体内容区 ──────────────────────────────────────────────────────── -->
    <main class="flex-1 min-h-0 flex gap-4 p-4">

      <!-- 左侧固定栏：游戏路径 + 启动器 + Mod 管理 -->
      <aside class="w-[360px] shrink-0 flex flex-col gap-4 overflow-y-auto">
        <GameDirSelector />
        <GameLauncher />
        <ModManager />
      </aside>

      <!-- 右侧主区域 -->
      <div class="flex-1 min-w-0 flex flex-col">

        <!-- Tab 导航栏 -->
        <nav class="mb-3 flex shrink-0 flex-wrap gap-1 rounded-xl border border-gray-800 bg-gray-950/40 p-1">
          <button
            v-for="tab in TABS"
            :key="tab.id"
            @click="activeTab = tab.id"
            class="shrink-0 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors"
            :class="activeTab === tab.id
              ? 'bg-gray-700 text-white'
              : 'text-gray-500 hover:text-gray-300 hover:bg-gray-800'"
          >
            {{ tab.label }}
          </button>
        </nav>

        <div v-if="savedConfigCount > 0" class="mb-3 flex shrink-0 items-center gap-3 rounded-lg border border-emerald-900/60 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-100">
          <span class="font-medium">已保存 {{ savedConfigCount }} 条配置修改</span>
          <label class="flex items-center gap-1.5 text-emerald-200/80">
            <input v-model="autoApplySavedConfig" type="checkbox" class="accent-emerald-500" />
            连接后自动应用
          </label>
          <button
            @click="applySavedGameConfig"
            :disabled="!isConnected"
            class="ml-auto rounded bg-emerald-700 px-2.5 py-1 text-white hover:bg-emerald-600 disabled:opacity-40"
          >立即应用</button>
          <button
            @click="clearSavedConfigWithConfirm"
            class="rounded bg-gray-700 px-2.5 py-1 text-gray-200 hover:bg-gray-600"
          >清空保存</button>
        </div>

        <!-- Tab 内容区 -->
        <div class="flex-1 min-h-0 flex flex-col">
          <ConsolePanel          v-show="activeTab === 'console'"    class="flex-1 min-h-0" />
          <RelayLobby            v-if="activeTab === 'relay'"       class="flex-1 min-h-0" />
          <FieldEditor           v-show="activeTab === 'common'"     class="flex-1 min-h-0 rounded-xl bg-gray-800" />
          <FieldPlacementEditor  v-show="activeTab === 'placement'"  class="flex-1 min-h-0 rounded-xl bg-gray-800" />
          <SlotEditor            v-show="activeTab === 'slot'"       class="flex-1 min-h-0 rounded-xl bg-gray-800" />
          <PlantPanel            v-show="activeTab === 'plant'"      class="flex-1 min-h-0" />
          <ZombiePanel           v-show="activeTab === 'zombie'"     class="flex-1 min-h-0" />
          <ProjectilePanel       v-show="activeTab === 'projectile'"   class="flex-1 min-h-0" />
          <FireComponentPanel  v-show="activeTab === 'firecomponent'" class="flex-1 min-h-0" />
          <AboutPage             v-show="activeTab === 'about'"      :app-version="appVersion" class="flex-1 min-h-0" />
        </div>

      </div>
    </main>

    <div
      v-if="toastMessage"
      class="fixed bottom-4 right-4 z-50 max-w-[32rem] rounded-lg border px-4 py-2 text-sm shadow-xl"
      :class="toastType === 'error'
        ? 'border-red-700 bg-red-950 text-red-100'
        : 'border-emerald-700 bg-emerald-950 text-emerald-100'"
    >
      {{ toastMessage }}
    </div>

  </div>
</template>
