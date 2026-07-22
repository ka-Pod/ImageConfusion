import type { ElectrobunConfig } from "electrobun"

export default {
  app: {
    name: "ImageConfusion",
    identifier: "com.imageconfusion.app",
    version: "1.0.2",
  },
  runtime: {
    exitOnLastWindowClosed: true,
  },
  build: {
    bun: {
      entrypoint: "src/desktop/index.ts",
    },
  },
} satisfies ElectrobunConfig
