# 架构说明

## 系统架构

```
用户浏览器                   Bun/Hono 服务端
    │                            │
    │── Vite Dev Server ────────→│  /api/* 代理到 Hono
    │   (开发模式 / 端口 5173)    │
    │                            │
    │── GET /confuse ───────────→│  Vue Router → ConfusePage
    │── GET /gallery ───────────→│  Vue Router → GalleryPage
    │                            │
    │── POST /api/encrypt ──────→│  sharp 解码 → Gilbert 混淆 → sharp 编码 JPEG
    │←───── 混淆后图片 ──────────│
    │                            │
    │── POST /api/decrypt ──────→│  sharp 解码 → Gilbert 解混淆 → sharp 编码 JPEG
    │←──── 还原后图片 ───────────│
    │                            │
    │── POST /api/gallery/create ─→│  接收加密 ZIP → 含 metadata 直接导入，否则补写 metadata
    │── GET /api/gallery/list ──→│  扫描 storage/ → 读取 metadata → 返回漫画列表
    │── DELETE /api/gallery/:id ─→│  删除 storage/<id>/ 目录
    │── POST /api/gallery/:id/decrypt → 读取 storage/ → 解密全部页 → 存入 tmp/
```

## 核心模块

### 后端模块

| 模块 | 路径 | 职责 |
|------|------|------|
| 服务入口 | `src/index.ts` | Bun 服务启动，导出 app.fetch |
| 应用根 | `src/app.ts` | Hono 应用配置，路由挂载 |
| 混淆 API | `src/routes.ts` | /api/encrypt, /api/decrypt, /api/batch/* |
| 画廊 API | `src/server/gallery-routes.ts` | /api/gallery/* (create/list/decrypt/cleanup) |
| Gilbert 曲线 | `src/gilbert.ts` | 任意尺寸矩形空间填充曲线生成 |
| 混淆引擎 | `src/confuse.ts` | 像素级混淆/解混淆（Uint8Array 操作） |
| 批处理引擎 | `src/batch.ts` | 临时存储管理、ZIP 打包、ZIP 解压、TTL 清理 |
| 画廊存储 | `src/server/gallery-storage.ts` | storage/ 目录管理、漫画 ZIP 读写、封面解密 |
| 日志模块 | `src/logger.ts` | 日志写入（logs/ 目录） |

### 前端模块 (src/client/)

| 模块 | 路径 | 职责 |
|------|------|------|
| 应用入口 | `src/client/main.ts` | Vue 应用挂载 |
| 路由配置 | `src/client/router.ts` | /confuse → /gallery → /gallery/:id/detail → reader |
| 根组件 | `src/client/App.vue` | 导航栏 + 路由出口 |
| 混淆页 | `src/client/pages/ConfusePage.vue` | 混淆工具（单图/批量） |
| 画廊页 | `src/client/pages/GalleryPage.vue` | 漫画画廊展示 |
| 详情页 | `src/client/pages/ComicDetailPage.vue` | 漫画详情 + 解密入口 |
| 阅读器 | `src/client/pages/ReaderPage.vue` | 翻页阅读器 |

## 混淆算法

1. 生成 `width × height` 的 Gilbert 曲线坐标序列
2. 计算偏移量 `offset = round((√5 - 1) / 2 × width × height)`
3. 沿曲线做循环移位：`curve[i] → curve[(i + offset) % total]`
4. 解码/编码借助 sharp 完成

## 性能优化（方向1）

- 使用 `Uint8Array.set()` 批量拷贝像素块（4字节/像素）
- 避免 `slice()` 产生的临时数组分配

---

## 批量处理架构

### 双流程设计

**Encrypt 流程（多图选择 → 混淆 → 用户手动打包）：**
```
用户选择多张图片/文件夹 → POST /api/batch/encrypt (image[])
  → sharp 解码 → Gilbert 混淆 → sharp 编码 JPEG(q95)
  → 存入 temp 目录 → archiver 打包 ZIP → 保存 ZIP 到 temp
  → 返回 JSON { items, zipId }
  → 前端缩略图灰化，标记"已混淆"
  → 用户手动点击"打包下载" → POST /api/batch/download?zipId=xxx
  → 下载 encrypt_results.zip（可重复下载，TTL 到期清理）
```

**Decrypt 流程（ZIP 上传 → 解压 → 解密 → 预览 → 手动打包）：**
```
① 用户上传 encrypt_results.zip
→ POST /api/batch/decrypt-zip (zip file)
→ 服务端解压 → 过滤非图片 → 逐张:
   sharp 解码 → Gilbert 解混淆 → sharp 编码 JPEG(q95)
→ 存入 temp 目录 → 返回 JSON { sessionId, items: [{ id }] }

② 前端 GET /api/batch/image/:id → 逐图预览（用户肉眼验证）

③ 用户点击"打包下载" → POST /api/batch/download { sessionId, ids }
→ 下载 decrypt_results.zip
```

### 临时存储

| 项目 | 详情 |
|---|---|
| 根目录 | `os.tmpdir()/imageconfusion-{sessionId}/` |
| 文件命名 | `{uuid}.jpg` |
| 元数据 | `manifest.json` 记录 id ↔ 原始文件名映射 |
| 清理时机 | ① ZIP 下载后删除 ② 新批次清理旧 session ③ TTL 30 分钟 ④ 服务启动清场 |
| 清理实现 | 定时器每 5 分钟扫描，删除过期文件 |

### 画廊导入流程

**通过 NewComicModal 上传 ZIP：**

```
用户选择 ZIP → 前端本地检测 metadata.json
  │
  ├── 含 metadata.json → 禁用 name 输入 → POST /api/gallery/create (zip)
  │   → 服务端直接保存原 ZIP → 返回 { id, name, totalPages }
  │
  └── 不含 metadata.json → name 必填 → POST /api/gallery/create (zip + name + author + source)
      → 服务端解压 → 提取图片 → 补写 metadata.json
      → 重新打包为 page_NNN.png → 保存 → 返回 { id, name, totalPages }
```

**关键约束：**
- Gallery 只接收 ZIP，不接收单张/多张图片
- 导入流程不对图片像素做任何变换（不再调用 encrypt）
- 不含 metadata 的 ZIP 内图片统一重命名为 `page_NNN.png`，保持原 buffer

### 画廊存储

| 项目 | 详情 |
|------|------|
| 根目录 | `storage/` |
| 组织结构 | `storage/<comic-id>/encrypted.zip` |
| 漫画 ZIP 格式 | 内含 `metadata.json` + `page_NNN.png/jpg`（混淆后图片） |
| metadata.json | `{ name, author, source, createdAt, coverIndex }` |
| 生命周期 | 永久保存，直到用户手动删除 |
| 解密临时文件 | `tmp/gallery-{sessionId}/page_NNN.jpg`，退出阅读时清理 |

---

## Vite 代理大体积上传问题

### 根因

开发环境下，浏览器请求先经过 Vite Dev Server（`localhost:5173`），再由 Vite 内部 `http-proxy` 转发给 Bun（`localhost:3000`）。

Vite 的代理在转发 `multipart/form-data` 请求时，**不会流式 pipe**，而是先在内存在缓冲完整 body，再一次性转发。

| 文件数 | body 大小 | 缓冲耗时 | 结果 |
|--------|-----------|----------|------|
| 3-5 张 | ~1.5 MB | < Bun 默认 idleTimeout | 正常 |
| 32 张 | ~9.2 MB | > Bun 默认 idleTimeout | Bun 关闭空闲连接 → `connection was closed` |

即使去掉或调大 `idleTimeout` 也不是正解——缓冲期从数十秒到数分钟不等，连接始终空闲，只是延迟触发阈值。Bun 的 `idleTimeout` 上限为 255 秒，无法保证覆盖所有场景。

### 解决方案

开发环境下，**上传类请求绕过 Vite 代理，直连 Bun 3000 端口**。

前端通过 `import.meta.env.DEV` 判断环境，动态选择 base URL：

```ts
const API_BASE = import.meta.env.DEV ? 'http://localhost:3000' : ''
```

| 环境 | API_BASE | 原因 |
|------|----------|------|
| 开发 (`pnpm dev`) | `http://localhost:3000` | 绕过 Vite 代理，直连 Bun |
| 生产 (`bun run src/index.ts`) | `''`（相对路径） | 同源部署，不存在代理层 |

生产环境下前端静态文件由 Bun 直接 serve，不存在代理层，无需特殊处理。

### 受影响的端点

以下涉及大体积 body 的上传端点全部使用 `API_BASE` 前缀直连：

| 端点 | 文件 | 原因 |
|------|------|------|
| `POST /api/batch/encrypt` | `useConfuse.ts:93` | 多图 FormData（可达 10MB+） |
| `GET /api/batch/progress/:id` | `useConfuse.ts:102` | 需与 encrypt 同源（共享内存 session） |
| `POST /api/batch/decrypt` | `useConfuse.ts:134` | 多图 FormData |
| `POST /api/batch/decrypt-zip` | `ConfusePage.vue:191` | 加密 ZIP 文件 |
| `POST /api/gallery/save-from-batch` | `SaveAsComicModal.vue:45` | ZIP + 元数据 |
| `POST /api/gallery/create` | `NewComicModal.vue:72` | 漫画 ZIP 上传 |
| `POST /api/batch/download` | `SaveAsComicModal.vue:40` | 查询参数 POST（同源一致性） |

单图上传（`POST /api/encrypt`、`POST /api/decrypt`）body 较小（<500KB），不走直连，保持经过 Vite 代理。

### 验证

2026-07-22 实机验证：32 张 JPG（9.23 MB）直连 Bun 3000 端口后，进度条从 0/32 跑到 32/32，加密正常完成。确认根因为 Vite 代理缓冲。


