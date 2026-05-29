<script setup lang="ts">
const weChatPayImage = new URL('../assets/wechat-pay-qr.svg', import.meta.url).href
const aliPayImage = new URL('../assets/alipay-qr.svg', import.meta.url).href

defineProps<{
  appVersion?: string
}>()

const projectLinks = [
  { label: 'GitHub 仓库', value: 'github.com/EFrostBlade/pvzhe-modifier' },
  { label: '开源协议', value: 'MIT License' },
  { label: '交流/联机 QQ 群', value: '1098502492' },
]

const supportNotes = [
  '赞助完全自愿。软件本体免费，是否赞助不会影响基础功能使用。',
  '我可能会因为赞助，对赞助者提供技术支持、问题排查或功能更新等服务，但这不是绝对承诺，也不构成强制售后。',
  '赞助后可以在交流群内私聊群主，申请进入专属赞助群。',
]

const publicNotes = [
  '公开仓库主要包含客户端源码，不包含服务端实现、私有文档或不适合公开的 Mod 逆向资料。',
  'Mod 内可能包含游戏结构、协议或运行时行为的逆向信息；如有需要，可以自行在 Mods 文件夹中查找并研究相关文件。',
  '请不要倒卖、二次收费或通过关注、点赞等方式包装成本软件的获取门槛。',
]
</script>

<template>
  <div class="h-full min-h-0 rounded-xl bg-gray-800 p-4 overflow-y-auto select-text">
    <div class="mx-auto max-w-6xl space-y-4">
      <section class="rounded-xl border border-gray-700 bg-gray-900 p-5">
        <div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div class="space-y-3">
            <div>
              <p class="text-xs font-medium uppercase tracking-wider text-teal-300">About</p>
              <h2 class="mt-1 text-xl font-semibold text-white">杂交重制版修改器</h2>
            </div>
            <p class="max-w-3xl text-sm leading-6 text-gray-300">
              这是一个面向 PvZ 杂交重制版的免费开源客户端工具，用于连接本机 WsCheat Mod、编辑运行时数据、管理 Mod 更新，并提供联机大厅前端能力。
            </p>
          </div>
          <div class="grid w-full gap-2 rounded-lg border border-gray-700 bg-gray-950 p-3 text-xs sm:max-w-[360px] lg:w-[340px] lg:shrink-0">
            <div v-if="appVersion" class="rounded-md border border-gray-800 bg-gray-900/70 p-2.5">
              <span class="block text-gray-500">当前版本</span>
              <span class="mt-1 block cursor-text break-all font-mono leading-5 text-gray-200">v{{ appVersion }}</span>
            </div>
            <div v-for="item in projectLinks" :key="item.label" class="rounded-md border border-gray-800 bg-gray-900/70 p-2.5">
              <span class="block text-gray-500">{{ item.label }}</span>
              <span class="mt-1 block cursor-text break-all font-mono leading-5 text-gray-200">{{ item.value }}</span>
            </div>
          </div>
        </div>
      </section>

      <div class="grid gap-4 xl:grid-cols-2">
        <section class="rounded-xl border border-gray-700 bg-gray-900 p-5">
          <h3 class="text-base font-semibold text-white">开源与使用说明</h3>
          <div class="mt-4 grid gap-3">
            <div v-for="note in publicNotes" :key="note" class="rounded-lg border border-gray-700 bg-gray-950 p-3 text-sm leading-6 text-gray-300">
              {{ note }}
            </div>
          </div>
        </section>

        <section class="rounded-xl border border-gray-700 bg-gray-900 p-5">
          <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h3 class="text-base font-semibold text-white">交流与联机</h3>
            <span class="w-fit cursor-text rounded-full bg-blue-900/70 px-3 py-1 text-xs font-medium text-blue-200">QQ群 1098502492</span>
          </div>
          <p class="mt-3 text-sm leading-6 text-gray-300">
            交流群可用于获取更新消息、反馈问题、寻找联机玩家和讨论使用方式。相关问题反馈请尽量说明客户端版本、Mod 版本、错误提示和复现步骤。
          </p>
        </section>
      </div>

      <section class="rounded-xl border border-amber-700/50 bg-amber-950/20 p-5">
        <div class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_168px] lg:items-start">
          <div>
            <h3 class="text-base font-semibold text-amber-100">自愿赞助</h3>
            <p class="mt-2 text-sm leading-6 text-amber-50/90">
              这个项目从接口整理、前端实现、兼容适配、服务部署到联机维护都需要持续投入时间。服务器、带宽和 AI Token 都是真实成本，赞助只是给愿意支持项目的人留一个入口。
            </p>
            <p class="mt-2 text-sm leading-6 text-gray-300">
              如果这个工具节省了你的时间，或者你希望支持后续维护，可以选择任意方式赞助。谢谢你愿意让这个项目继续向前走。
            </p>
            <ul class="mt-4 grid gap-2 text-sm leading-6 text-amber-50/90">
              <li v-for="note in supportNotes" :key="note" class="rounded-lg border border-amber-700/40 bg-gray-950/70 px-3 py-2">
                {{ note }}
              </li>
            </ul>
          </div>
          <div class="grid gap-3 justify-items-center lg:justify-items-stretch">
            <figure class="w-full max-w-[168px] rounded-xl border border-emerald-500/60 bg-white p-2.5 shadow-sm shadow-emerald-950/40">
              <img :src="weChatPayImage" alt="微信支付赞助码" class="mx-auto w-full max-w-[138px]" />
              <figcaption class="mt-2 text-center text-xs font-semibold text-emerald-700">微信支付</figcaption>
            </figure>
            <figure class="w-full max-w-[168px] rounded-xl border border-blue-500/60 bg-white p-2.5 shadow-sm shadow-blue-950/40">
              <img :src="aliPayImage" alt="支付宝赞助码" class="mx-auto w-full max-w-[138px]" />
              <figcaption class="mt-2 text-center text-xs font-semibold text-blue-700">支付宝</figcaption>
            </figure>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>