# React + Vite

## Deploying the frontend to Vercel

Set the Vercel project Root Directory to `frontend`, use the Vite framework
preset, build with `npm run build`, and set the output directory to `dist`.
The existing [vercel.json](./vercel.json) rewrites browser routes to
`index.html` so React Router routes also work on refresh.

Add this environment variable in Vercel for each deployment environment:

```env
VITE_BACKEND_URL=https://someshakakuma-u04a.onrender.com
```

Vite embeds this value during the build, so redeploy after changing it. The
backend URL should be an origin only, without a trailing slash or `/api`; do
not use the Vercel frontend URL for `VITE_BACKEND_URL`.

For local development, run `npm run dev` and open the URL printed by Vite. It
uses port 5173 by default and automatically selects the next available port if
5173 is already in use.
The backend prefers port 5000 and automatically selects another port if it is
occupied. If it does, set `VITE_LOCAL_BACKEND_URL` in the frontend terminal to
the backend URL it printed, then restart Vite; for example,
`$env:VITE_LOCAL_BACKEND_URL='http://localhost:5001'`.
Local development and previews served from localhost/127.0.0.1 call
`http://localhost:5000` by default, ignoring a generic `.env` production
`VITE_BACKEND_URL`; set `VITE_LOCAL_BACKEND_URL` only when the backend selected
another local port. Do not use the deployed Vercel URL when testing local
routes.

The production frontend origin is
`https://somesha-kakuma-7bgs.vercel.app`. Configure the backend's `FRONTEND_URL`
and `FRONTEND_URLS` environment values on Render with that origin, otherwise
browser requests may be rejected by CORS. Add any additional Vercel preview
origins to `FRONTEND_URLS` if you need them.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
