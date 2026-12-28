import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs'
import sharp from 'sharp'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { catalogPath, validateCatalog } from './src/catalog.js'

export default defineConfig({
  base: "./",
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "validate-artwork-catalogue",
      async buildStart() {
        const catalog = validateCatalog(JSON.parse(readFileSync(new URL(catalogPath, import.meta.url), "utf8")));
        const panels = new URL("./src/generated-panels/", import.meta.url);
        mkdirSync(panels, { recursive: true });
        for (const work of catalog.artworks) {
          for (const path of [work.image, work.thumbnail]) {
            if (!existsSync(new URL(encodeURI(path).replace(/#/g, "%23").replace(/\?/g, "%3F"), import.meta.url))) {
              this.error(`Artwork asset missing for “${work.title}”: ${path}`);
            }
          }
          if (work.visible) {
            const input = readFileSync(new URL(encodeURI(work.thumbnail).replace(/#/g, "%23").replace(/\?/g, "%3F"), import.meta.url));
            const panel = await sharp(input).rotate().resize(320, 420, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
            const file = new URL(work.id + ".webp", panels);
            if (!existsSync(file) || !readFileSync(file).equals(panel)) writeFileSync(file, panel);
          }
        }
      },
    },
  ],
})
