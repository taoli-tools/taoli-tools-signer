import { bindings, defineConfig } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'taoli-tools-signer',
    compatibilityDate: '2025-05-25',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: './src/index.ts',
    placement: {
      mode: 'smart',
    },
    env: {
      KEYCHAIN: bindings.secret(),
    },
  },
})
