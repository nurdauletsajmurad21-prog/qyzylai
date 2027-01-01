import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const MIME_BY_EXT: Record<string, string> = {
  '.gltf': 'model/gltf+json',
  '.glb': 'model/gltf-binary',
  '.fbx': 'application/octet-stream',
  '.obj': 'text/plain; charset=utf-8',
  '.mtl': 'text/plain; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function serveLegacy3dModels(): Plugin {
  const legacyRoot = path.resolve(__dirname, '../frontend');

  const attachMiddleware = (
    middlewares: {
      use: (
        route: string,
        fn: (
          req: { url?: string },
          res: {
            statusCode: number;
            setHeader: (k: string, v: string | number) => void;
            end: (msg?: string) => void;
          } & NodeJS.WritableStream,
          next: () => void
        ) => void
      ) => void;
    }
  ) => {
    middlewares.use('/legacy-3d', (req, res, next) => {
      const rawUrl = (req.url || '/').split('?')[0];
      const decoded = decodeURIComponent(rawUrl).replace(/^\/+/, '');
      const filePath = path.resolve(legacyRoot, decoded);
      if (!filePath.startsWith(legacyRoot + path.sep)) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
      }
      fs.stat(filePath, (err, stat) => {
        if (err || !stat.isFile()) {
          next();
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.setHeader('Content-Type', MIME_BY_EXT[ext] || 'application/octet-stream');
        res.setHeader('Content-Length', stat.size);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        fs.createReadStream(filePath).pipe(res);
      });
    });
  };

  return {
    name: 'qyzyl-serve-legacy-3d',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serveLegacy3dModels()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@legacy': path.resolve(__dirname, '../frontend/js'),
      '@legacy-assets': path.resolve(__dirname, '../frontend/assets'),
    },
  },
  server: {
    port: 5173,
    fs: {
      allow: ['..'],
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
});
