const assert = require('node:assert/strict');
const test = require('node:test');
const { resolveRuntimeUrls } = require('../utils/runtimeUrls');

test('development runtime ignores configured deployment URLs', () => {
  const urls = resolveRuntimeUrls({
    isProduction: false,
    port: 5000,
    frontendUrl: 'https://somesha-kakuma-7bgs.vercel.app',
    frontendUrls: 'https://somesha-kakuma-7bgs.vercel.app,https://preview.example.com',
    backendUrl: 'https://api.example.com',
  });

  assert.deepEqual(urls, {
    frontendUrl: 'http://localhost:5173',
    frontendUrls: ['http://localhost:5173', 'http://127.0.0.1:5173'],
    backendUrl: 'http://localhost:5000',
  });
});

test('production runtime keeps explicitly configured deployment URLs', () => {
  const urls = resolveRuntimeUrls({
    isProduction: true,
    port: 8080,
    frontendUrl: 'https://app.example.com/',
    frontendUrls: 'https://app.example.com/, https://preview.example.com',
    backendUrl: 'https://api.example.com/',
  });

  assert.deepEqual(urls, {
    frontendUrl: 'https://app.example.com',
    frontendUrls: ['https://app.example.com', 'https://preview.example.com'],
    backendUrl: 'https://api.example.com',
  });
});
