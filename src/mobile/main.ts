import { createApp } from 'vue'
import MobileApp from './MobileApp.vue'
import OverlayApp from './OverlayApp.vue'
import '../renderer/src/assets/tailwind.css'

const overlayMode = new URLSearchParams(window.location.search).get('overlay') === '1'
createApp(overlayMode ? OverlayApp : MobileApp).mount('#app')
