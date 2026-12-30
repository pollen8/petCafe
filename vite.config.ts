import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import { mapEditorPlugin } from './mapEditorPlugin'
import { designerPlugin } from './designerPlugin'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), mapEditorPlugin(), designerPlugin()],
  build: {
    // Recommended minimum target (See FAQ for more details)
    target: 'es2022',
  },
})
