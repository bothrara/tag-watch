import { createApp } from 'vue'
import App from './App.vue'
import container from '../tags/container.json'
import { start } from '../tags/manager'

createApp(App).mount('#app')
// Tags load after the page, as they do on a real site. Events that came first are waiting in the data layer.
setTimeout(() => start(container as any, window.dataLayer), 60)
