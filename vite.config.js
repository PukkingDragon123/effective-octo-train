import { defineConfig } from 'vite';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

/** Big geometry files are gzipped in place (src/core/packed.js unpacks them). */
function packGeometry() {
  let out = 'dist';
  return {
    name: 'pack-geometry',
    apply: 'build',
    configResolved: (c) => void (out = c.build.outDir),
    closeBundle() {
      let before = 0, after = 0;
      const walk = (dir) => {
        for (const f of readdirSync(dir)) {
          const p = join(dir, f), st = statSync(p);
          if (st.isDirectory()) walk(p);
          else if (/\.(glb|bin)$/.test(f) && st.size > 150e3) {
            const raw = readFileSync(p);
            if (raw[0] === 0x1f && raw[1] === 0x8b) continue;
            const z = gzipSync(raw, { level: 9 });
            if (z.length > raw.length * 0.88) continue;
            writeFileSync(p, z);
            (before += raw.length), (after += z.length);
          }
        }
      };
      walk(out);
      console.log(`packed geometry: ${(before / 1e6).toFixed(1)} -> ${(after / 1e6).toFixed(1)} MB`);
    },
  };
}


export default defineConfig({
  base: './',
  plugins: [packGeometry()],
  server: { host: '127.0.0.1', port: 5173 },
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 4000,
    sourcemap: false,
  },
});
