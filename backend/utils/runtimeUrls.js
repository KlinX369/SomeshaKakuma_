function resolveRuntimeUrls({ isProduction, port, frontendUrl, frontendUrls, backendUrl }) {
  if (!isProduction) {
    return {
      frontendUrl: 'http://localhost:5173',
      frontendUrls: ['http://localhost:5173', 'http://127.0.0.1:5173'],
      backendUrl: `http://localhost:${port}`,
    };
  }

  const resolvedFrontendUrl = String(frontendUrl || 'http://localhost:5173').replace(/\/$/, '');
  const resolvedFrontendUrls = String(frontendUrls || resolvedFrontendUrl)
    .split(',')
    .map((url) => url.trim().replace(/\/$/, ''))
    .filter(Boolean);

  return {
    frontendUrl: resolvedFrontendUrl,
    frontendUrls: [...new Set(resolvedFrontendUrls)],
    backendUrl: String(backendUrl || `http://localhost:${port}`).replace(/\/$/, ''),
  };
}

module.exports = { resolveRuntimeUrls };
