# Installation & Setup

## 1. Initialize the React Project

Navigate to the root directory of your generated VS Code extension project and run the following commands in your terminal:

```bash
# Generate a clean TypeScript-flavored React application using Vite
npm create vite@latest webview-ui -- --template react-ts

# Navigate to the webview directory and install dependencies
cd webview-ui
npm install
npm install @vscode/webview-ui-toolkit
```

## 2. Vite Configuration (`webview-ui/vite.config.ts`)

By default, Vite appends random hashes to built assets. Freeze the names to `index.js` and `index.css` so the backend extension router can consistently find and serve them:

```typescript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // Freezing asset filenames for predictable VS Code URI mapping
        entryFileNames: `assets/[name].js`,
        chunkFileNames: `assets/[name].js`,
        assetFileNames: `assets/[name].[ext]`
      }
    }
  }
});
```

Predictable filenames are essential: the extension host builds webview URIs from static paths (`assets/index.js`, `assets/index.css`), so hashed names would break asset resolution on every build.
