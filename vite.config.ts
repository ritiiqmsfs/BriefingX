import { createRequire } from 'node:module';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const require = createRequire(import.meta.url);

function briefingxApiPlugin(): Plugin {
  return {
    name: 'briefingx-api-middleware',
    configureServer(server) {
      const proxy = require('./electron/aviationProxy.cjs');
      const chartsBridge = require('./electron/chartsBridge.cjs');
      const simBridge = require('./electron/simBridge.cjs');

      const readBody = (req: import('node:http').IncomingMessage): Promise<Record<string, unknown>> =>
        new Promise((resolve, reject) => {
          let raw = '';
          req.on('data', (chunk) => {
            raw += chunk;
          });
          req.on('end', () => {
            try {
              resolve(raw ? JSON.parse(raw) : {});
            } catch (e) {
              reject(e);
            }
          });
          req.on('error', reject);
        });

      const sendJson = (
        res: import('node:http').ServerResponse,
        status: number,
        payload: unknown
      ) => {
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(payload));
      };

      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/api/')) return next();

        try {
          if (req.url.startsWith('/api/simbrief') && req.method === 'POST') {
            const body = await readBody(req);
            const data = await proxy.fetchSimbrief(body);
            return sendJson(res, 200, data);
          }

          if (req.url.startsWith('/api/weather-atis') && req.method === 'POST') {
            const body = await readBody(req);
            const data = await proxy.fetchWeatherAtis(body);
            return sendJson(res, 200, data);
          }

          if (req.url.startsWith('/api/charts/list') && req.method === 'POST') {
            const body = await readBody(req);
            const data = await chartsBridge.fetchAirportCharts(body);
            return sendJson(res, 200, data);
          }

          if (req.url.startsWith('/api/charts/document') && req.method === 'POST') {
            const body = await readBody(req);
            const data = await chartsBridge.fetchChartDocument(body);
            return sendJson(res, 200, data);
          }

          if (req.url.startsWith('/api/sim-bridge') && req.method === 'GET') {
            return sendJson(res, 200, simBridge.getSimBridgeStatus());
          }

          return sendJson(res, 404, { error: 'Unknown API route' });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return sendJson(res, 500, { error: message });
        }
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), briefingxApiPlugin()],
  server: {
    port: 5173,
    strictPort: true,
  },
});
