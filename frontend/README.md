## Benchmark the portfolio background

From `frontend`, build the site and compare the same homepage with the background off and on. The site normally uses the original WebGL effect at approximately 20 fps with a roughly 1080p rendering budget. If WebGL is unavailable, software-rendered, or persistently slow, the site switches to a smaller Canvas 2D renderer that keeps the reveal, grain, and changing glyphs. Reduced motion shows the completed scene without animation.

Add `?background=canvas` to the homepage URL to preview Canvas 2D on any device. Use `?background=auto` for normal renderer selection. Both preview URLs label the selected renderer and link to the other preview. Remove the query parameter for the standard view.

The benchmark uses an isolated headless Chrome, Chromium, or Edge profile and runs on the local machine with Node.js 24 or later. Set `CHROME_PATH` to the executable if the script cannot find it.

```sh
npm run build
node scripts/benchmark-background.mjs
node scripts/benchmark-background.mjs --viewport 3840x2160 --scroll
node scripts/benchmark-background.mjs --software --scroll
```

Use `--runs` and `--seconds` to change the defaults of three runs per mode and eight seconds per run. `--cpu 4` applies Chrome's renderer CPU throttling. `--software` forces SwiftShader for a software-rendering stress test. Repeat `--candidate path/to/dist` to compare additional production builds. Each sample opens a new tab, disables the HTTP cache, and blocks external HTTPS requests.

Each run reports the selected renderer, content paint and first background submission times, submitted canvas frames per second, and the 95th-percentile gap between page animation callbacks. It also reports CPU time as a percentage of one logical core, resident system memory for the renderer and GPU processes, and the JavaScript heap. The GPU process's CPU time and resident memory describe host resources. GPU hardware utilization and board power are available separately with `--gpu-power` and `nvidia-smi` for NVIDIA GPU 0. Board readings include other activity on the card. Close other GPU-heavy apps and keep power settings and viewport constant when comparing builds.

# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```
