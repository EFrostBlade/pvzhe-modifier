/**
 * Vue 应用入口
 * 挂载根组件并注入全局样式
 */
import { createApp } from 'vue'
import App from './App.vue'
import './assets/tailwind.css'

createApp(App).mount('#app')
