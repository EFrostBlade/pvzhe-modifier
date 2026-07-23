<script setup lang="ts">
/**
 * 开火组件默认配置查看器（只读）
 * API: query_config_fire_components — 两步加载：先拉名单，点击后按名查详情
 */
import { ref, computed, onBeforeUnmount, watch } from 'vue'
import { useGameState, type FireComponentData } from '../composables/useGameState'
import { useWebSocket } from '../composables/useWebSocket'
import PlantNameSelect from './PlantNameSelect.vue'
import PropertyHint from './PropertyHint.vue'

const { isConnected, configFireComponents, queryConfigFireComponents } = useGameState()
const { onMessage } = useWebSocket()

const selectedKey = ref<string | null>(null)
const isLoadingDetail = ref(false)
const pendingQuery = ref<'list' | 'detail' | null>(null)
const queryStatus = ref('')
let queryTimer: ReturnType<typeof setTimeout> | null = null

const selected = computed(() =>
  configFireComponents.value.find(c => c.packetName === selectedKey.value) ?? null
)

const hasDetail = computed(() =>
  selected.value !== null && Array.isArray(selected.value.fire_components) &&
  selected.value.fire_components.length > 0
)

function selectItem(key: string) {
  if (pendingQuery.value) return
  selectedKey.value = key
  const item = configFireComponents.value.find(c => c.packetName === key)
  if (!item?.fire_components?.length) {
    sendQuery('detail', { name: key })
  }
}

function sendQuery(kind: 'list' | 'detail', filter?: { name: string }) {
  if (!isConnected.value || pendingQuery.value) return
  if (!queryConfigFireComponents(filter)) {
    queryStatus.value = '发送失败，可重试'
    return
  }
  pendingQuery.value = kind
  isLoadingDetail.value = kind === 'detail'
  queryStatus.value = kind === 'detail' ? '正在加载配置详情' : '正在刷新配置列表'
  clearQueryTimer()
  queryTimer = setTimeout(() => {
    queryTimer = null
    pendingQuery.value = null
    isLoadingDetail.value = false
    queryStatus.value = '等待配置回包超时，可重试'
  }, 8000)
}

watch(selected, (v) => {
  if (v?.fire_components?.length) isLoadingDetail.value = false
})

const cleanupMessage = onMessage(data => {
  if (!isRecord(data) || data.cmd !== 'query_config_fire_components' || !pendingQuery.value) return
  if (data.status !== 'ok' && data.status !== 'error') return
  const completed = pendingQuery.value
  clearQueryTimer()
  pendingQuery.value = null
  isLoadingDetail.value = false
  queryStatus.value = data.status === 'ok'
    ? completed === 'detail' ? '配置详情已更新' : '配置列表已更新'
    : String(data.message || '配置查询失败')
})

watch(isConnected, connected => {
  if (connected) return
  clearQueryTimer()
  pendingQuery.value = null
  isLoadingDetail.value = false
  queryStatus.value = '连接已断开'
})

onBeforeUnmount(() => {
  cleanupMessage()
  clearQueryTimer()
})

// FC 展开/折叠
const expandedFC = ref<Set<number>>(new Set([0]))
function toggleFC(id: number) {
  expandedFC.value.has(id) ? expandedFC.value.delete(id) : expandedFC.value.add(id)
}

// 当切换植物时重置展开状态
watch(selectedKey, () => { expandedFC.value = new Set([0]) })

function poolBulletLabel(item: { name?: string; bullet?: string; weight?: number }): string {
  const name = item.name || item.bullet || '-'
  return item.weight === undefined ? name : `${name}(${item.weight})`
}

function bulletLabel(fc: FireComponentData): string {
  const checks = fc.checks ?? []
  if (!checks.length) return '无检测'
  const types = [...new Set(checks.map(c => c.projectile?.type ?? '?'))]
  const bullets = checks
    .filter(c => c.projectile?.type === 'single' && c.projectile?.bullet)
    .map(c => c.projectile!.bullet!)
    .slice(0, 2)
  if (bullets.length) return bullets.join(' / ')
  return types.join(' / ')
}

function clearQueryTimer() {
  if (queryTimer) clearTimeout(queryTimer)
  queryTimer = null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
</script>

<template>
  <div class="config-fire-component flex flex-col h-full overflow-hidden p-3 gap-3">
    <!-- 顶部控制栏 -->
    <div class="config-fire-toolbar flex items-center gap-2 shrink-0">
      <button
        @click="sendQuery('list')"
        :disabled="!isConnected || Boolean(pendingQuery)"
        class="px-3 py-1.5 rounded-lg text-sm font-medium bg-orange-600 hover:bg-orange-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >{{ pendingQuery ? '等待回包' : '查询配置列表' }}</button>
      <div class="flex-1">
        <PlantNameSelect
          :model-value="selectedKey ?? ''"
          :items="configFireComponents"
          :disabled="Boolean(pendingQuery)"
          placeholder="搜索或选择植物..."
          @update:model-value="v => v && selectItem(v)"
        />
      </div>
      <span class="text-xs text-gray-500 shrink-0">{{ configFireComponents.length }} 条</span>
    </div>
    <p v-if="queryStatus" class="m-0 text-xs text-gray-500">{{ queryStatus }}</p>

    <div class="flex-1 min-h-0 overflow-y-auto">
      <!-- 未选中 -->
      <div v-if="!selected" class="flex items-center justify-center py-16 text-gray-500 text-sm">
        从上方选择植物查看默认开火组件配置
      </div>

      <!-- 加载中 -->
      <div v-else-if="isLoadingDetail" class="flex items-center justify-center py-16 gap-2 text-orange-400 text-sm">
        <span class="animate-spin text-base">⟳</span>
        <span class="animate-pulse">加载详情中...</span>
      </div>

      <!-- 详情 -->
      <div v-else-if="hasDetail" class="flex flex-col gap-3">
        <div class="config-fire-summary flex items-center gap-2 text-orange-300 text-sm font-medium">
          <span>{{ selected?.display }}</span>
          <span class="text-gray-500 text-xs">{{ selected?.packetName }}</span>
          <span class="ml-auto text-xs bg-gray-700 rounded px-2 py-0.5 text-gray-400">只读 · 出厂默认值</span>
        </div>

          <div
            v-for="fc in selected?.fire_components"
            :key="fc.fire_component_id"
            class="rounded-xl border border-gray-700 overflow-hidden"
          >
            <!-- FC 标题栏 -->
            <button
              @click="toggleFC(fc.fire_component_id)"
              class="config-fire-heading w-full flex items-center gap-2 px-4 py-2.5 bg-gray-750 hover:bg-gray-700 transition-colors text-left"
            >
              <span class="text-xs font-mono bg-orange-800 text-orange-200 rounded px-2 py-0.5">FC #{{ fc.fire_component_id }}</span>
              <span class="text-sm text-gray-300 flex-1">
                间隔 {{ fc.fireInterval.toFixed(2) }}s · 连射 ×{{ fc.fireNum }} · 子弹 {{ bulletLabel(fc) }}
              </span>
              <span class="text-gray-500 text-xs">{{ expandedFC.has(fc.fire_component_id) ? '▲' : '▼' }}</span>
            </button>

            <div v-show="expandedFC.has(fc.fire_component_id)" class="p-4 space-y-4 bg-gray-800">
              <!-- 通用参数 -->
              <section>
                <h4 class="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">通用参数</h4>
                <div class="config-fire-property-grid grid grid-cols-3 gap-x-6 gap-y-1 text-xs font-mono">
                  <div class="flex justify-between"><PropertyHint prop-key="fireAudioName" label="开火音效" label-class="text-gray-500" /><span class="truncate max-w-[8rem] text-right">{{ fc.fireAudioName || '-' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="fireEventName" label="开火事件" label-class="text-gray-500" /><span class="truncate max-w-[8rem] text-right">{{ fc.fireEventName || '-' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="fireOverEventName" label="结束事件" label-class="text-gray-500" /><span class="truncate max-w-[8rem] text-right">{{ fc.fireOverEventName || '-' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="fireAnimeClips" label="攻击动画" label-class="text-gray-500" /><span class="truncate max-w-[8rem] text-right">{{ fc.fireAnimeClips || '-' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="restoreAnimeClips" label="恢复动画" label-class="text-gray-500" /><span class="truncate max-w-[8rem] text-right">{{ fc.restoreAnimeClips || '-' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="restoreTime" label="恢复时间" label-class="text-gray-500" /><span>{{ fc.restoreTime ?? '-' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="spliceIdleAnimeClips" label="待机拼接" label-class="text-gray-500" /><span class="truncate max-w-[8rem] text-right">{{ fc.spliceIdleAnimeClips || '-' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="spliceIdleAnimeTimeScale" label="待机速率" label-class="text-gray-500" /><span>{{ fc.spliceIdleAnimeTimeScale ?? '-' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="isSpliceSprite" label="拼接精灵" label-class="text-gray-500" /><span :class="fc.isSpliceSprite ? 'text-green-400' : 'text-gray-600'">{{ fc.isSpliceSprite ? '是' : '否' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="onlyEmitSignal" label="仅发信号" label-class="text-gray-500" /><span :class="fc.onlyEmitSignal ? 'text-green-400' : 'text-gray-600'">{{ fc.onlyEmitSignal ? '是' : '否' }}</span></div>
                </div>
              </section>

              <!-- 射速参数 -->
              <section>
                <h4 class="text-xs font-medium text-orange-400 uppercase tracking-wide mb-2">射速参数</h4>
                <div class="config-fire-property-grid grid grid-cols-3 gap-x-6 gap-y-1 text-xs font-mono">
                  <div class="flex justify-between"><PropertyHint prop-key="fireInterval" label="当前间隔" label-class="text-gray-500" /><span>{{ fc.fireInterval.toFixed(3) }}s</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="fireIntervalBase" label="基准间隔" label-class="text-gray-500" /><span>{{ fc.fireIntervalBase.toFixed(3) }}s</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="fireIntervalOffset" label="随机偏移" label-class="text-gray-500" /><span>{{ fc.fireIntervalOffset.toFixed(3) }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="fireNum" label="连射数" label-class="text-gray-500" /><span>{{ fc.fireNum }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="fireAnimeTimeScale" label="动画速率" label-class="text-gray-500" /><span>{{ fc.fireAnimeTimeScale }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="fireDirect" label="直接发射" label-class="text-gray-500" /><span :class="fc.fireDirect ? 'text-green-400' : 'text-gray-600'">{{ fc.fireDirect ? '是' : '否' }}</span></div>
                </div>
              </section>

              <!-- 检测参数 -->
              <section>
                <h4 class="text-xs font-medium text-blue-400 uppercase tracking-wide mb-2">检测参数</h4>
                <div class="config-fire-property-grid grid grid-cols-3 gap-x-6 gap-y-1 text-xs font-mono">
                  <div class="flex justify-between"><PropertyHint prop-key="fireLength" label="射程" label-class="text-gray-500" /><span>{{ fc.fireLength === -1 ? '全场' : fc.fireLength }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="checkLength" label="检测距离" label-class="text-gray-500" /><span>{{ fc.checkLength === -1 ? '全场' : fc.checkLength }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="checkIntervalMax" label="检测帧间" label-class="text-gray-500" /><span>{{ fc.checkIntervalMax }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="checkUse" label="需要敌人" label-class="text-gray-500" /><span :class="fc.checkUse ? 'text-gray-300' : 'text-yellow-400'">{{ fc.checkUse ? '是' : '无限开火' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="useCollisionEveryPos" label="发射点碰撞" label-class="text-gray-500" /><span :class="fc.useCollisionEveryPos ? 'text-green-400' : 'text-gray-600'">{{ fc.useCollisionEveryPos ? '独立' : '共用' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="readyConfirmProjectile" label="确认射弹" label-class="text-gray-500" /><span :class="fc.readyConfirmProjectile ? 'text-green-400' : 'text-gray-600'">{{ fc.readyConfirmProjectile ? '是' : '否' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="checkAllLine" label="全行检测" label-class="text-gray-500" /><span :class="fc.checkAllLine ? 'text-green-400' : 'text-gray-600'">{{ fc.checkAllLine ? '是' : '否' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="checkHeight" label="区分高低" label-class="text-gray-500" /><span :class="fc.checkHeight ? 'text-green-400' : 'text-gray-600'">{{ fc.checkHeight ? '是' : '否' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="airFirst" label="优先空中" label-class="text-gray-500" /><span :class="fc.airFirst ? 'text-green-400' : 'text-gray-600'">{{ fc.airFirst ? '是' : '否' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="catapultFirstFar" label="投石最远" label-class="text-gray-500" /><span :class="fc.catapultFirstFar ? 'text-green-400' : 'text-gray-600'">{{ fc.catapultFirstFar ? '是' : '否' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="randomChoose" label="随机目标" label-class="text-gray-500" /><span :class="fc.randomChoose ? 'text-green-400' : 'text-gray-600'">{{ fc.randomChoose ? '是' : '否' }}</span></div>
                  <div class="flex justify-between"><PropertyHint prop-key="canTargetGargantuar" label="锁定巨人" label-class="text-gray-500" /><span :class="fc.canTargetGargantuar ? 'text-green-400' : 'text-gray-600'">{{ fc.canTargetGargantuar ? '是' : '否' }}</span></div>
                </div>
              </section>

              <!-- 发射规则 -->
              <section v-if="fc.fire_projectile_list?.length">
                <h4 class="text-xs font-medium text-purple-400 uppercase tracking-wide mb-2">发射规则 ({{ fc.fire_projectile_list.length }})</h4>
                <div class="overflow-x-auto">
                  <table class="text-xs w-full">
                    <thead>
                      <tr class="text-gray-500 border-b border-gray-700">
                        <th class="text-left py-1 pr-3">ID</th>
                        <th class="text-left py-1 pr-3"><PropertyHint prop-key="checkProjectileId" label="CheckID" label-class="text-gray-500" side="right" /></th>
                        <th class="text-left py-1 pr-3"><PropertyHint prop-key="firePosId" label="发射点" label-class="text-gray-500" side="right" /></th>
                        <th class="text-left py-1 pr-3"><PropertyHint prop-key="speed" label="速度" label-class="text-gray-500" side="right" /></th>
                        <th class="text-left py-1 pr-3"><PropertyHint prop-key="dir" label="方向°" label-class="text-gray-500" side="right" /></th>
                        <th class="text-left py-1 pr-3"><PropertyHint prop-key="offsetLine" label="行偏移" label-class="text-gray-500" side="right" /></th>
                        <th class="text-left py-1 pr-3"><PropertyHint prop-key="fireNumSkip" label="跳过N次" label-class="text-gray-500" side="right" /></th>
                        <th class="text-left py-1 pr-3"><PropertyHint prop-key="fireEventNeed" label="事件" label-class="text-gray-500" side="right" /></th>
                        <th class="text-left py-1"><PropertyHint prop-key="projectileFlip" label="翻转" label-class="text-gray-500" /></th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="fp in fc.fire_projectile_list" :key="fp.fp_id" class="border-b border-gray-700/40 font-mono">
                        <td class="py-1 pr-3 text-purple-300">{{ fp.fp_id }}</td>
                        <td class="py-1 pr-3">{{ fp.checkProjectileId }}</td>
                        <td class="py-1 pr-3">{{ fp.firePosId }}</td>
                        <td class="py-1 pr-3">{{ fp.speed }}</td>
                        <td class="py-1 pr-3">{{ fp.dir }}</td>
                        <td class="py-1 pr-3">{{ fp.offsetLine }}</td>
                        <td class="py-1 pr-3">{{ fp.fireNumSkip === -1 ? '不跳' : fp.fireNumSkip }}</td>
                        <td class="py-1 pr-3">{{ fp.fireEventNeed || '-' }}</td>
                        <td class="py-1" :class="fp.projectileFlip ? 'text-green-400' : 'text-gray-600'">{{ fp.projectileFlip ? '是' : '否' }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              <!-- 检测规则 -->
              <section v-if="fc.checks?.length">
                <h4 class="text-xs font-medium text-teal-400 uppercase tracking-wide mb-2">检测规则 ({{ fc.checks.length }})</h4>
                <div class="space-y-2">
                  <div v-for="ch in fc.checks" :key="ch.check_id" class="bg-gray-750 rounded-lg p-3 text-xs">
                    <div class="flex items-center gap-3 mb-1.5">
                      <span class="font-mono bg-teal-900 text-teal-200 rounded px-2 py-0.5">Check #{{ ch.check_id }}</span>
                      <span class="text-gray-400">类型: <span class="text-teal-300">{{ ch.projectile?.type }}</span></span>
                    </div>
                    <div class="font-mono text-gray-300">
                      <template v-if="ch.projectile?.type === 'single'">
                        子弹: <span class="text-yellow-300">{{ ch.projectile.bullet }}</span>
                      </template>
                      <template v-else-if="ch.projectile?.type === 'weight'">
                        随机池: <span class="text-yellow-300">{{ ch.projectile.bullets?.map(poolBulletLabel).join(', ') || '空' }}</span>
                      </template>
                      <template v-else>继承基础子弹</template>
                    </div>
                    <div class="mt-1 text-gray-500">
                      <PropertyHint prop-key="useParentCollision" label="碰撞" label-class="text-gray-500" side="right" />:
                      {{ ch.useParentCollision ? '继承植物' : `自定义 (${ch.collisionFlags})` }}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>

      <!-- 详情为空 -->
      <div v-else class="flex items-center justify-center py-16 text-gray-500 text-sm">
        该植物无开火组件数据
      </div>
    </div>
  </div>
</template>

<style scoped>
@media (max-width: 700px) {
  .config-fire-component {
    height: auto;
    min-height: 100%;
    overflow: visible;
  }

  .config-fire-toolbar,
  .config-fire-summary,
  .config-fire-heading {
    flex-wrap: wrap;
  }

  .config-fire-toolbar > div {
    min-width: 12rem;
  }

  .config-fire-summary > span:last-child {
    margin-left: 0;
  }

  .config-fire-property-grid {
    grid-template-columns: minmax(0, 1fr);
    row-gap: 0.35rem;
  }
}
</style>
