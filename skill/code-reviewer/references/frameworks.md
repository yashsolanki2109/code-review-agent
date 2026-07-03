# Framework-specific review checklists

Detect the stack from the repo (`package.json` dependencies, config files, file
extensions), then apply the matching checklist. A repo can be more than one (e.g.
a Next.js app with a Node API) — apply all that fit. Focus on **crash-safety** and
**performance** first; these are the highest-signal issues.

## Detecting the stack

- **ReactJS** — `react` + `react-dom`, `src/**/*.jsx|tsx`, Vite/CRA/webpack config, no `next`.
- **React Native** — `react-native`, `metro.config.js`, `app.json`/`expo`, `android/` + `ios/` folders.
- **Next.js** — `next` dependency, `next.config.*`, `app/` or `pages/` router, `getServerSideProps`/route handlers.
- **Node.js / Sails.js** — `sails` dependency, `config/`, `api/controllers`, `api/models`, `api/policies`, Waterline models.

---

## ReactJS

Crash-safety:
- Hooks called conditionally or inside loops/callbacks (violates rules of hooks).
- `useEffect` missing dependencies (stale values) or missing cleanup (leaks, listeners not removed).
- State updates after unmount (set state in async callback with no mounted guard/abort).
- Reading `.map`/`.length` on data that can be `undefined` before it loads.
- Missing/duplicate `key` props causing wrong reconciliation.
- Accessing `ref.current` before mount, or context consumed outside its provider.

Performance:
- New object/array/function props created inline every render → children re-render (memoize with `useMemo`/`useCallback`, `React.memo`).
- Expensive work in render body instead of `useMemo`.
- Large lists without virtualization (`react-window`/`react-virtualized`).
- `useEffect` running too often (bad deps) causing refetch loops.
- Unbatched or cascading state updates; deriving state that should be computed.

## React Native

Everything in ReactJS, plus:

Crash-safety:
- `FlatList`/`SectionList` with unstable `keyExtractor` or missing it.
- Native module calls without platform guards (`Platform.OS`) → crash on the other OS.
- Unhandled promise rejections from native bridges (permissions, camera, storage).
- Reading from `AsyncStorage`/SecureStore without try/catch or null handling.
- Images/timers/listeners not cleaned up → memory growth and crashes on low-end devices.
- Navigation params assumed present (`route.params.x` when undefined).

Performance:
- `ScrollView` rendering long lists instead of `FlatList` (renders everything at once).
- Missing `getItemLayout`, `initialNumToRender`, `windowSize` on long lists.
- Heavy JS work on the JS thread blocking gestures/animations (use `InteractionManager`, `useNativeDriver: true`).
- Large/unoptimized images (no resizing, no caching) → memory pressure.
- Inline functions/styles in list item renderers.
- Bridge chatter: frequent small calls across the native bridge in a loop.

## Next.js

Crash-safety:
- Using browser APIs (`window`, `document`, `localStorage`) in server components or during SSR → runtime crash / hydration error.
- Client/server component boundary mistakes (`"use client"` missing, importing server-only code into client).
- Hydration mismatches (random values, dates, locale rendered differently on server vs client).
- API route handlers / `getServerSideProps` without try/catch → 500s and unhandled rejections.
- Reading `params`/`searchParams` or fetch results that can be undefined.
- Env vars used client-side without `NEXT_PUBLIC_` (undefined at runtime).

Performance:
- Unnecessary `force-dynamic` / `cache: "no-store"` disabling caching on hot pages.
- Fetching the same data in many components instead of hoisting/deduping.
- Large client bundles: heavy libs imported into client components; missing `next/dynamic` for heavy/optional UI.
- Not using `next/image` (unoptimized images) or `next/font`.
- N+1 data fetches in server components/loaders.
- Missing pagination on large data routes.

## Node.js / Sails.js

Crash-safety (a thrown error or rejected promise can take down the whole process):
- `async` controller actions without try/catch → unhandled rejection crashes the worker.
- Callbacks that ignore the `err` first argument.
- No global `process.on('unhandledRejection')` / `uncaughtException` safety net.
- Waterline queries assumed to return a record (`.findOne()` can resolve `undefined`).
- Unvalidated `req.param()` / `req.body` used directly (crashes and injection).
- Blocking the event loop: sync FS calls, heavy CPU work, huge JSON parse on the request path.
- Resource leaks: DB connections/streams not released; unbounded in-memory caches.

Performance:
- N+1 queries — querying inside a loop instead of `.populate()` / a single `WHERE IN` (very common with Waterline).
- Missing DB indexes on filtered/sorted columns.
- Loading whole tables then filtering in JS instead of in the query.
- No pagination (`.limit()`/`.skip()`) on list endpoints.
- Awaiting independent async calls sequentially instead of `Promise.all`.
- Missing rate limiting / connection pool tuning under load.
- Sending large payloads without streaming.

---

When you report findings, name the framework-specific issue clearly (e.g. "React
Native: long list uses ScrollView, not FlatList") so the fix is obvious.
