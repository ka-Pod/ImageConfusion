# Electrobun 桌面壳设计

> Phase 1：Electrobun 包装现有 Web 应用为桌面应用

## 目标

把 ImageConfusion 从纯 Web 应用（浏览器访问）变成桌面应用（Electrobun 窗口），零改动现有业务逻辑和前端代码。

## 架构决策

### 方案：桌面壳（Approach A）

- Electrobun 只负责开窗口 + 管理桌面生命周期
- 现有 Bun/Hono 后端不变，Vue 3 前端不变，Vite 构建不变
- 新增 `src/desktop/` 目录隔离 Electrobun 专用代码
- 包管理器统一为 **bun**（替换 pnpm）

### 核心约束

- 不改 `src/app.ts`、`src/index.ts`、`src/client/` 下任何现有文件
- 纯浏览器开发流程（`bun run dev`）完全不受影响
- Phase 2 预留 API 集成入口

## 新增文件

| 文件 | 用途 |
|------|------|
| `src/desktop/index.ts` | Electrobun 主进程入口：启动 Hono 服务器 + 创建 BrowserWindow |
| `electrobun.config.ts` | Electrobun 构建配置 |
| `scripts/desktop-dev.ts` | 开发环境启动脚本：同时启动 Vite 和 Electrobun |

## 主进程设计：`src/desktop/index.ts`

```typescript
import { BrowserWindow } from "electrobun/bun"
import { app } from "../app"

const port = parseInt(process.env.PORT || "3000", 10)
Bun.serve({ port, fetch: app.fetch })

async function main() {
  let url = `http://localhost:${port}`

  if (!process.env.NODE_ENV || process.env.NODE_ENV === "development") {
    const viteDevUrl = process.env.VITE_DEV_URL
    if (viteDevUrl) {
      url = viteDevUrl
    }
  }

  new BrowserWindow({
    title: "ImageConfusion",
    url,
    frame: { width: 1280, height: 800 },
  })
}

main()
```

## 构建配置：`electrobun.config.ts`

```typescript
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
```

无 `views` 配置 — 前端仍由 Vite 管理，BrowserWindow 加载 HTTP URL。

## 开发启动脚本：`scripts/desktop-dev.ts`

用 `Bun.spawn` 同时启动 Vite 和 Electrobun：

```
1. spawn("bunx", ["vite"])       → Vite HMR (port 5173)
2. 等待 stdout 出现 "Local:"    → 确认 Vite 就绪
3. spawn("bun", ["run", "desktop:start"], { env: { VITE_DEV_URL: "http://localhost:5173" } })
4. 捕获 SIGINT (Ctrl+C) → 同时 kill 两个子进程
```

## `package.json` 脚本

```json
{
  "scripts": {
    "dev": "concurrently \"bun run dev:server\" \"bun run dev:client\"",
    "dev:server": "bun run --hot src/index.ts",
    "dev:client": "bunx vite",
    "build": "bunx vite build",
    "test": "bun test",
    "lint": "bunx vue-tsc --noEmit",
    "desktop": "bun run scripts/desktop-dev.ts",
    "desktop:start": "electrobun dev --watch",
    "desktop:build": "electrobun build --env=stable"
  }
}
```

## 依赖

新增 `electrobun` 依赖（CLI 和 API）。

## 开发工作流

```
bun run desktop
```

一个命令等效于：
1. 启动 Vite（:5173）
2. 等待 Vite 就绪
3. 启动 Electrobun（构建并运行 `src/desktop/index.ts`）
4. Electrobun 窗口加载 `http://localhost:5173`
5. 修改代码 → Vite HMR 实时更新 / Electrobun --watch 自动重启
6. Ctrl+C → 同时退出 Vite 和 Electrobun

## 生产构建

```
bun run build              # vite build → public/
bun run desktop:build      # electrobun build --env=stable → artifacts/
```

Electrobun 生成自解压安装包（Windows: .zip 内含 Setup.exe），含 Bun 运行时约 30-60MB。

## 出错处理

| 场景 | 行为 |
|------|------|
| Vite 未就绪 | `desktop-dev.ts` 等待 stdout `"Local:"`，超时 10s 报错退出 |
| 端口被占用 | Bun.serve 报错，进程退出 |
| 用户关闭窗口 | `exitOnLastWindowClosed: true` → 整个进程退出 |
| Ctrl+C | 同时 kill Vite 和 Electrobun 子进程 |
| `desktop:build` 失败 | Electrobun CLI 输出构建错误 |

## 测试策略

- 不改现有测试（140 pass，完全不受影响）
- `scripts/desktop-dev.ts` 的子进程管理逻辑需单元测试
- 桌面构建验证：`bun run desktop:build` 能成功产出 `artifacts/`

## Phase 2 扩展点

| 特性 | 入口 | 说明 |
|------|------|------|
| 原生菜单 | `src/desktop/index.ts` | Electrobun ApplicationMenu API |
| 系统托盘 | `src/desktop/index.ts` | Electrobun Tray API |
| 文件对话框 | `src/desktop/index.ts` + RPC | 原生打开/保存文件 |
| 自动更新 | `electrobun.config.ts` release.baseUrl | 差分更新（bsdiff） |
| 自定义标题栏 | `titleBarStyle: "hidden"` + 前端 | 拖拽区域 + 窗口控制按钮 |

## 不受影响的部分

- 纯浏览器开发：`bun run dev` 完全不变
- 所有 API 端点：不变
- 混淆/解混淆逻辑：不变
- 前端 Vue 组件：不变
- 测试：不变

## Git 安全

- `artifacts/` 和 `build/`（Electrobun 输出目录）必须加入 `.gitignore`
- `storage/`、`logs/`、`tmp/`、`node_modules/` 等已在 `.gitignore` 中
- 新增的 `src/desktop/` 和 `electrobun.config.ts` 可安全提交
