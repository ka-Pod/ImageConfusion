import { app } from "../app"
import { BrowserWindow } from "electrobun/bun"

const port = parseInt(process.env.PORT || "3000", 10)
Bun.serve({ port, fetch: app.fetch })

async function main() {
  let url = `http://localhost:${port}`

  const viteDevUrl = process.env.VITE_DEV_URL
  if (viteDevUrl) {
    url = viteDevUrl
  }

  new BrowserWindow({
    title: "ImageConfusion",
    url,
    frame: { x: 0, y: 0, width: 1280, height: 800 },
  })
}

main()
