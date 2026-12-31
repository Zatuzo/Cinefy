# Cinefy Architecture Audit

**Scope:** End-to-end source audit of routes/views, shared components, styling, state and persistence, API/data flow, and cross-cutting UI concerns. The audit did not inspect `src/data/*.json` or package manifests. No application code is changed by this report.

## Executive Assessment

Cinefy is a local-first film journal and discovery app. A single React root owns the active tab and most library state; views receive collections and callbacks as props. Local collections are initialized from local storage/demo data, hydrated asynchronously from IndexedDB, and optionally synchronized with Supabase. TMDb supplies film metadata and discovery through a shared request client, while Letterboxd imports now use streaming decode/parser modules.

The main architectural risks are:

- A failed IndexedDB migration can still remove its local-storage source.
- Replace imports are not applied as complete snapshots when a collection is empty.
- The root component coordinates persistence, cloud sync, enrichment, CRUD, imports, and navigation.
- TMDb transport is now centralized, but service-level cache and error behavior still varies by endpoint.
- A semantic-search view and service exist but are not connected to the active navigation.
- Large views and the film dossier mix data orchestration, state, presentation, and extensive inline styling.

Vitest and seven focused test files are now present for core UI, CSV parsing, and TMDb request behavior; the Vitest config explicitly excludes `letterboxdCsv.test.js` from the default run. The README still describes Jest and a presentation-only component architecture, so its testing and architecture sections have drifted.

## 1. Routes, Components, Styling, and State

### Application shell and active views

There is no client-side router. `App` stores a `currentTab` value, the navbar changes it, and conditional rendering selects one of seven active views. The active tab also updates the document title. The Discover view synchronizes filters with query parameters and handles `popstate`; the tab itself is not represented in the URL. Quick Log has a separate `?movie=<tmdbId>` deep-link integration. See [App.jsx](./src/App.jsx#L206), [App.jsx](./src/App.jsx#L1216), [DiscoveryView.jsx](./src/views/DiscoveryView.jsx#L34), and [CinefyNavbar.jsx](./src/components/CinefyNavbar.jsx#L267).

| Tab | View | Responsibility |
|---|---|---|
| `home` | [HomeView.jsx](./src/views/HomeView.jsx#L286) | Dashboard, spotlight, recent/continue-watching rails, monthly ribbon, entry points to other features |
| `diary` | [DiaryView.jsx](./src/views/DiaryView.jsx#L67) | Logged screenings, filtering, calendar/grid/table presentation |
| `watchlist` | [WatchlistView.jsx](./src/views/WatchlistView.jsx#L105) | Queue, filters, Tonight’s Pick, and the embedded Rotation Board |
| `discover` | [DiscoveryView.jsx](./src/views/DiscoveryView.jsx#L34) | URL-synchronized TMDb search/discovery filters, request states, and movie results |
| `mixes` | [MixesView.jsx](./src/views/MixesView.jsx#L160) | Genre-based mixes, TMDb discovery, double-feature selection |
| `analytics` | [AnalyticsView.jsx](./src/views/AnalyticsView.jsx#L135) | Derived metrics/charts and film drill-downs |
| `rewind` | [RewindView.jsx](./src/views/RewindView.jsx#L1253) | Period summaries and shareable story cards |

[SemanticView.jsx](./src/views/SemanticView.jsx#L21) implements Vibe Search, but it is not imported or rendered by `App`; repository search found no other caller. It is therefore not currently reachable from the tab navigation despite its UI and service integration. Discover is a separate active view backed by `fetchDiscoveryMovies`.

`main.jsx` mounts `App` under `StrictMode` and provides an `ErrorBoundary` with a reload action. It catches render errors, not rejected fetches or data-sync failures. See [main.jsx](./src/main.jsx#L5) and [ErrorBoundary.jsx](./src/components/ErrorBoundary.jsx#L3).

### Shared component inventory

| Component | Current role |
|---|---|
| [CinefyNavbar.jsx](./src/components/CinefyNavbar.jsx#L40) | Desktop rail/mobile tabs, global search, profile/auth controls, backup/import entry points, region selection, and sync status |
| [QuickLogModal.jsx](./src/components/QuickLogModal.jsx#L515) | Film dossier, metadata and related-film browsing, screening create/edit, rating/review/watchlist actions |
| [UploadModal.jsx](./src/components/UploadModal.jsx#L8) | Letterboxd ZIP/CSV selection, parsing progress, preview, merge/replace confirmation, status feedback |
| [RotationBoard.jsx](./src/components/RotationBoard.jsx#L35) | Rotation cycle loading/generation, rerolls, completion state, and movie selection |
| [MovieCard.jsx](./src/components/MovieCard.jsx#L6) | Shared poster/card selection surface used by several views |
| [PosterImage.jsx](./src/components/PosterImage.jsx#L11) | Poster fallback and optional metadata lookup when image data is missing |
| [CardPrimitives.jsx](./src/components/CardPrimitives.jsx#L4) | Shared poster frame, metadata/action wrappers, and accessible skeleton/card-action primitives |
| [VirtualizedMovieGrid.jsx](./src/components/VirtualizedMovieGrid.jsx#L6) | Responsive windowed grid used by Diary and Watchlist for larger collections |
| [ErrorBoundary.jsx](./src/components/ErrorBoundary.jsx#L3) | Root render-error fallback with a reload action |

The views also contain many feature-local controls and modal implementations. The component folder is not a strict “pure presentation only” layer: navbar, poster, modal, and view code own state and initiate service calls.

### Styling layers

Styles are plain global CSS, not CSS modules. [index.css](./src/index.css#L3) imports the layers in this order:

1. [variables.css](./src/styles/variables.css#L1) — design tokens, reset, body defaults, scrollbar and focus baseline.
2. [navbar.css](./src/styles/navbar.css#L1) — desktop rail, mobile navigation, profile and global search surfaces.
3. [banner.css](./src/styles/banner.css#L1) — banners/notifications.
4. [components.css](./src/styles/components.css#L1) — shared cards, buttons, inputs, posters, modals, badges.
5. [views.css](./src/styles/views.css#L1) — application content shell, view-specific layouts, and responsive rules.

This shared CSS is supplemented by substantial JSX inline styling: search found 195 `style={{...}}` occurrences in Analytics, 165 in Quick Log, 144 in Rewind, 80 in Watchlist, and 73 in Diary. Many literal color values also appear in view code. This makes the token layer useful but not authoritative. The mobile nav rail is horizontally scrollable with 52px fixed-width tabs and a 44px minimum; desktop/mobile tabs use `tablist`/`tab` semantics, `aria-selected`, roving tabindex, and keyboard navigation.

### State and persistence ownership

- [App.jsx](./src/App.jsx#L119) owns `libraryMode`, diary, watched catalog, watchlist, active tab, modal selection, auth/sync metadata, import/backup metadata, and enrichment progress. It also keeps refs for current collections/user mode to bridge async callbacks.
- Views and components own their own transient filters, menus, search text, modal sub-navigation, and loading flags. Props/callbacks connect them to root-owned collections.
- [storage.js](./src/utils/storage.js#L18) provides a key/value IndexedDB store and local-storage fallback. Large collections are loaded/migrated through `loadCollection`; `App` gates writes with `collectionsHydrated` and persists each collection in separate effects at [App.jsx](./src/App.jsx#L735).
- Tiny preferences and feature-specific caches remain in local storage/session storage. Continue Watching uses a local-storage event to notify the root, which mirrors progress to Supabase when signed in.
- [supabaseClient.js](./src/services/supabaseClient.js#L4) makes Supabase optional based on Vite environment configuration. Auth and library synchronization are coordinated in `App`, while rotation and semantic search also query Supabase directly.
- There is no shared context/store abstraction or declared movie/screening model. Data is passed through props and is normalized at multiple boundaries.

## 2. Data Flow and Movie Fetchers

### Primary data flow

```text
Letterboxd ZIP/CSV ──> UploadModal ──> csvParser ──> preview ──> App collection setters
TMDb search/details ──> tmdb service ──> Navbar / QuickLog / Home / Mixes / PosterImage
App collections ──> views ──> callbacks ──> App CRUD ──> IndexedDB + localStorage
App auth/library ──> Supabase user_library + diary_entries; continue-watching progress
Watchlist/diary ──> RotationBoard ──> rotationService ──> local cycle + Supabase
Watchlist query ──> SemanticView ──> Gemini embedding + pgvector RPC, or local matcher
```

### Collection import, hydration, and sync

`processLetterboxdFiles` in [csvParser.js](./src/services/csvParser.js#L27) reads individual files or ZIP entries, passes byte streams through [csvStream.js](./src/services/csvStream.js#L21), and delegates parsing/schema validation to [letterboxdCsv.js](./src/services/letterboxdCsv.js#L59). It reports per-file parse/read/encoding issues and continues processing other files, then normalizes/deduplicates library rows and enriches selected records through TMDb. ZIP loading still uses `JSZip.loadAsync`, and validated rows are materialized in memory. [UploadModal.jsx](./src/components/UploadModal.jsx#L118) owns progress, issue/status feedback, preview, merge/replace selection, and confirmation.

`App` initializes collection state from local storage or bundled demo state, then asynchronously loads IndexedDB collections at [App.jsx](./src/App.jsx#L251). After hydration it persists each collection separately. Optional Supabase sync reads `user_library` and `diary_entries`, merges remote rows into local state, and upserts local state back; explicit CRUD handlers also write/delete rows. Continue-watching progress is a separate local-storage/event flow.

Two data-contract risks are verified:

- [storage.js](./src/utils/storage.js#L97) removes the local-storage source after calling `setItem`, but does not check `setItem`’s boolean result. If IndexedDB is unavailable or the write fails, a crash before the later App persistence effect can lose the migrated durable copy.
- [App.jsx](./src/App.jsx#L1053) only replaces a collection when its filtered result has at least one item. Replace import sends complete arrays, but an empty incoming diary/watchlist/watched collection therefore leaves the previous collection intact. The root callback does not receive import mode, so “empty” and “not supplied” are conflated.

Cloud reconciliation is spread across `App` callbacks and `syncWithCloud` at [App.jsx](./src/App.jsx#L367). It has no explicit sync journal/tombstone contract; most failures are logged, with no durable retry queue. Deletions that fail remotely can be reintroduced by a later merge.

### Fetcher and cache inventory

| Layer | Responsibility and current behavior |
|---|---|
| [tmdb.js](./src/services/tmdb.js#L111) | Search, name/ID details, rich details/providers, region list, genre/year discovery, person filmography, and similar/recommendation movies |
| [tmdbRequest.js](./src/services/tmdbRequest.js#L1) | Shared TMDb transport: four-request concurrency limit, 429 retries, abort handling, in-flight deduplication, and TTL response cache |
| [csvParser.js](./src/services/csvParser.js#L27) | Letterboxd ingestion, streamed decoding/parsing, validation diagnostics, and initial metadata enrichment |
| [mixEngine.js](./src/services/mixEngine.js#L19) | Builds mixes from local diary/watchlist data, then requests genre discoveries |
| [rotationService.js](./src/services/rotationService.js#L401) | Loads/generates/rerolls a three-slot rotation; prefers Supabase and falls back to local cycle storage |
| [semanticSearch.js](./src/services/semanticSearch.js#L89) | Gemini embedding generation, pgvector indexing/search, then local token/synonym matching |
| [storyCard.js](./src/services/storyCard.js#L21) | Builds rewind/story-card data and canvas output; consumes supplied film data rather than acting as the main movie API |

All `tmdb.js` network fetchers now call [requestTmdbJson](./src/services/tmdbRequest.js#L156), which applies a maximum of four concurrent requests, retries rate limits, honors aborts, deduplicates identical in-flight URLs, and caches raw responses with endpoint-provided TTLs. Separately, `tmdb.js` retains a local-storage-backed 24-hour cache with a debounced write ([tmdb.js](./src/services/tmdb.js#L6), [tmdb.js](./src/services/tmdb.js#L35)); some details and filmographies also have dedicated maps. These overlapping layers lack a shared size/cardinality bound and invalidation policy. The request-level map can retain expired entries until their URL is requested again.

Failure behavior is inconsistent and often success-shaped:

- The shared request client throws typed `TmdbError`s, and `fetchDiscoveryMovies` allows errors to reach Discovery's retry/error state. Other service methods still catch failures and return `[]`, `null`, or fallback metadata; callers cannot consistently distinguish “no result” from “request failed.”
- Global search displays an empty-result state when search returns an empty array, including failures swallowed by `searchTMDbMovies` ([tmdb.js](./src/services/tmdb.js#L117), [CinefyNavbar.jsx](./src/components/CinefyNavbar.jsx#L953)).
- Some feature discovery paths catch and keep their original data; metadata enrichment catches and ignores per-film failures.
- [semanticSearch.js](./src/services/semanticSearch.js#L222) intentionally falls back from vector search to local matching, but its embedding credential is read from a `VITE_*` variable and the browser calls Google directly.

Discovery now has URL-synchronized filters, abortable requests, and explicit loading/empty/error/retry states ([DiscoveryView.jsx](./src/views/DiscoveryView.jsx#L75), [discoveryState.js](./src/utils/discoveryState.js#L1)). Upload has progress, validation issues, preview, and inline status messages; global search still lacks a distinct request-error state, Quick Log has per-pane loading/empty behavior, and views implement their own empty states. There is no shared request-state contract.

## 3. Duplicated Patterns and Gaps Beyond the Recent Polish Pass

1. **Movie identity/shape normalization is duplicated.** `getTmdbId`/`isSameFilm` and name/title/year fallbacks appear in [App.jsx](./src/App.jsx#L31), [QuickLogModal.jsx](./src/components/QuickLogModal.jsx#L59), [WatchlistView.jsx](./src/views/WatchlistView.jsx#L90), [rotationService.js](./src/services/rotationService.js#L129), and [semanticSearch.js](./src/services/semanticSearch.js#L56). Rating normalization and aliases such as `name`/`title`/`Name`, `tmdbId`/`tmdb_id`/`id` are repeated at import/cloud/view boundaries.
2. **Modal behavior is inconsistent.** Upload, Quick Log, and global search now expose dialog roles/names, and Upload/Quick Log have focus handling. Analytics drill-down still uses a generic backdrop/content pair without dialog semantics or focus management ([AnalyticsView.jsx](./src/views/AnalyticsView.jsx#L1830)); custom overlays do not share a common lifecycle.
3. **Mouse-only interactions remain outside the polished card components.** Analytics charts, labels, and rows use click handlers without native button semantics; Mixes double-feature tiles use `role="button"` and `onDoubleClick` without equivalent Enter/Space activation ([MixesView.jsx](./src/views/MixesView.jsx#L551)). The shared `CardAction` provides native button semantics for MovieCard/RotationBoard; extend this pattern to remaining interactive surfaces.
4. **Inline styling competes with the token system.** Repeated cards, filters, modals, and chart surfaces hard-code colors/spacing inside views. This produces divergent focus/hover/touch behavior and makes a future theme change expensive.
5. **Async status does not have a common contract.** Search, metadata hydration, import enrichment, semantic search, and Supabase sync each interpret failure differently; several hide errors or display them as empty results.
6. **A view and supporting data path are unreachable.** `SemanticView` owns the semantic-search UI, but is not wired into `App`; its embedding sync and vector-search flows do not run through normal app navigation.
7. **Virtualization is selective and assumes uniform cards.** [VirtualizedMovieGrid.jsx](./src/components/VirtualizedMovieGrid.jsx#L3) virtualizes above 36 items and estimates row height from poster ratio plus fixed metadata height. It is used in Diary and Watchlist, but not other large grids; card content or styling changes can invalidate the estimate.
8. **Documentation and test instructions have drifted.** [README.md](./README.md#L84) calls components pure UI and [README.md](./README.md#L120) says Jest, while current modules initiate service calls and [vite.config.js](./vite.config.js#L17) configures Vitest. The Vitest config excludes `letterboxdCsv.test.js`, so those parser tests are not part of the default run. `main.jsx` mounts the boundary, and `index.css` imports the styling layers.

## 4. Top 15 Refactors, Ranked and Grouped into PR Slices

Impact/risk are relative to user data, reliability, and breadth of change. Each slice should be separately reviewable and include focused tests for its contracts.

### PR slice 1 — Protect local data and imports

1. **Make local-storage-to-IndexedDB migration conditional on durable success.** **Impact: High · Risk: Low.** In [storage.js](./src/utils/storage.js#L97), retain the source until `setItem` confirms success; test unavailable IndexedDB, failed writes, and successful migration.
2. **Make import mode part of the collection update contract.** **Impact: High · Risk: Low–Medium.** Pass an explicit complete snapshot or merge operation from [UploadModal.jsx](./src/components/UploadModal.jsx#L193) to [App.jsx](./src/App.jsx#L1053); ensure replace can intentionally clear a collection while merge preserves existing data.
3. **Introduce an explicit collection hydration lifecycle.** **Impact: High · Risk: Medium.** Move initialization, migration, normalization, hydration gating, and persistence out of the root into a library-store hook/repository. Expose `hydrating/ready/error` so views do not need to infer readiness from demo/local state.

### PR slice 2 — Stabilize external data access

4. **Move Gemini embedding requests behind a server/Edge Function boundary.** **Impact: High · Risk: High.** `VITE_*` values are client-side build inputs; avoid bundling a private provider credential in [semanticSearch.js](./src/services/semanticSearch.js#L6) and calling the provider directly at [semanticSearch.js](./src/services/semanticSearch.js#L97). Keep Supabase authorization and provider quota policy server-side.
5. **Bound and unify TMDb cache policy.** **Impact: Medium–High · Risk: Medium.** The request client now deduplicates in-flight URLs and caches responses, while `tmdb.js` separately persists normalized data. Set cardinality/eviction limits, align TTL/invalidation rules, and clarify which layer owns each cache.
6. **Represent loading, empty, and failure as distinct outcomes.** **Impact: High · Risk: Medium.** Preserve `TmdbError` through service boundaries and map it to retryable UI states. Prevent failed search/genre requests from being presented as “no films found”; preserve intentional semantic fallback as an explicit mode.

### PR slice 3 — Consolidate domain and cloud state

7. **Define a canonical Film and Screening model with shared normalizers.** **Impact: High · Risk: Medium.** Centralize title/year/ID/rating normalization and identity matching currently repeated across App, views, and services. Keep screenings distinct from a unique watched-film catalog so diary entries are not silently collapsed.
8. **Extract Supabase synchronization into a repository with explicit reconciliation rules.** **Impact: High · Risk: High.** Move table mapping, merge/upsert/delete, retries, and conflict policy out of [App.jsx](./src/App.jsx#L369). Add durable pending mutations/tombstones so offline deletes are not resurrected; test sign-in, sign-out, multi-device updates, and retry behavior.
9. **Unify continue-watching persistence and synchronization.** **Impact: Medium · Risk: Medium.** Replace the custom local-storage event bridge in [App.jsx](./src/App.jsx#L652) with a typed repository/event contract shared by UI and cloud sync; define ordering and ownership for progress updates.

### PR slice 4 — Clarify navigation and feature boundaries

10. **Add a route registry and settle the SemanticView lifecycle.** **Impact: Medium · Risk: Medium.** Represent tab metadata and view rendering from one registry, decide whether Vibe Search is a supported destination, and either expose it or remove its unreachable view/service code. Preserve the Quick Log movie deep link and Discover filter parameters while making tab/back-forward behavior intentional.
11. **Reduce root orchestration in `App`.** **Impact: High · Risk: High.** `App.jsx` owns CRUD, import coordination, hydration, cloud sync, enrichment, navigation, and modal state. Extract the library controller and feature callbacks before changing view behavior.
12. **Split oversized feature modules along state/data boundaries.** **Impact: Medium–High · Risk: High.** Quick Log, Rewind, Analytics, Diary, and Watchlist combine large render trees with local data/UI orchestration. Extract cohesive sections/hooks with stable props and preserve behavior through focused tests rather than a broad rewrite.

### PR slice 5 — Standardize interaction and presentation primitives

13. **Use a shared accessible dialog primitive for every overlay.** **Impact: High · Risk: Medium.** Standardize role/name, Escape/backdrop behavior, initial focus, focus containment/restoration, scroll lock, and portal layering across Upload, Quick Log, search, Analytics, and Mixes.
14. **Extend semantic controls beyond the polished card components.** **Impact: High · Risk: Medium.** Replace remaining clickable div/span/SVG patterns with native controls or keyboard-equivalent controls, including Analytics drill-downs and Mixes double-feature actions.
15. **Adopt shared card, token, and virtualization patterns consistently.** **Impact: Medium · Risk: Medium.** Expand the existing `CardPrimitives`/`VirtualizedMovieGrid` patterns where they fit, move repeated inline surface/spacing/focus styles into token-backed CSS, and verify row-height assumptions before virtualizing variable-content grids.

## Validation and Sequencing Notes

- Add tests to each slice, beginning with storage migration, import replace/merge, normalization, request error outcomes, and cloud reconciliation. Existing Vitest coverage focuses on TMDb request/service behavior, CSV parsing, MovieCard, UploadModal, ErrorBoundary, and Watchlist; `letterboxdCsv.test.js` is excluded from the default Vitest selection.
- Keep behavior changes explicit: import empty-state semantics, conflict resolution, and URL routing affect user-visible workflows and should have focused acceptance tests.
- Do not bulk-convert all inline styles or split every large file in one PR. Start with shared primitives and seams, then migrate feature-by-feature.
- Update the README architecture/testing sections after the actual route registry, data contracts, and test setup are settled.
