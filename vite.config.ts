import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import { mapEditorPlugin } from './mapEditorPlugin'
import { designerPlugin } from './designerPlugin'
import { questsPlugin } from './questsPlugin'
import { gamesPlugin } from './gamesPlugin'
import { assetManifestPlugin } from './assetManifestPlugin'
import { workflowPlugin } from './workflowPlugin'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), assetManifestPlugin(), gamesPlugin(), workflowPlugin(), mapEditorPlugin(), designerPlugin(), questsPlugin()],
  build: {
    // Recommended minimum target (See FAQ for more details)
    target: 'es2022',
  },
})
