# UNIS — Web Frontend Architecture Documentation

**Project:** Unis (React Web)
**Stack:** React 18, React Router DOM v6, Axios, Framer Motion, Leaflet, Recharts, jsPDF, Lucide React
**Base API URL:** Configured via `VITE_API_BASE_URL` (default `http://localhost:8080`)
**Auth:** JWT (Bearer Token, stored in localStorage)
**Deployment:** Netlify (frontend), Cloudflare R2 (media CDN)
**Last Updated:** April 2026

> **How to use this file:** Attach it at the start of any new AI thread working on this project. It replaces the need to paste individual component files for context.

---

## Table of Contents

1. [Project Entry Points](#1-project-entry-points)
2. [Global Contexts](#2-global-contexts)
3. [Navigation & Layout Shell](#3-navigation--layout-shell)
4. [Core Pages & Views](#4-core-pages--views)
5. [The Player System](#5-the-player-system)
6. [Queue System](#6-queue-system)
7. [Wizards & Modals](#7-wizards--modals)
8. [Playlist System](#8-playlist-system)
9. [Search System](#9-search-system)
10. [Comment System](#10-comment-system)
11. [Notifications](#11-notifications)
12. [Admin System](#12-admin-system)
13. [Earnings & Monetization](#13-earnings--monetization)
14. [Theming](#14-theming)
15. [Auth Gate (Guest Access)](#15-auth-gate-guest-access)
16. [Account Management](#16-account-management)
17. [Utility, Services & Infrastructure Files](#17-utility-services--infrastructure-files)
18. [Static Data Files](#18-static-data-files)
19. [API Endpoint Reference](#19-api-endpoint-reference)
20. [Known Issues & Refactor Flags](#20-known-issues--refactor-flags)
21. [Dead / Deprecated Files](#21-dead--deprecated-files)

---

## 1. Project Entry Points

### `main.jsx`

Mounts `<App />` into `document.getElementById('root')`. Wraps in React `StrictMode`. Imports `index.css` for global styles. Clean — no dead imports.

### `App.jsx`

Application root. Sets up global context providers, router, route map, and persistent UI elements.

**Provider hierarchy (order is critical):**

1. `AuthProvider` — outermost, initializes session and theme
2. `PlayerProvider` — inside Auth, listens for `unis:login` / `unis:logout` custom events
3. `BrowserRouter` — inside providers, enables navigation

**Inline Components:**

- `AuthRequiredRoute` — hard gate for pages that genuinely need a logged-in user. If `authLoaded` is false, renders null (prevents flash). If no user, redirects to `/login`. Used for: profile, earnings, artistDashboard, voteawards.
- `AppLayout` — uses `useLocation()` to detect auth pages (`/login`, `/register`, `/reset-password`). Hides Sidebar, Player, and notifications on auth pages. Wrapped in `MorphRouter` (inside `<Router>`), which runs page changes as view transitions — see §6 `Morph`. Invokes `useActivityTracker()` for page view analytics.

**Route Map:**

| Path | Component | Access |
|------|-----------|--------|
| `/login` | Login | Public |
| `/reset-password` | ResetPassword | Public |
| `/privacy` | PrivacyPolicy | Public |
| `/terms` | TermsOfService | Public |
| `/cookie` | CookiePolicy | Public |
| `/report` | ReportInfringement | Public |
| `/waitlist` | WaitlistPage | Public |
| `/` | Feed | Browsable (guests OK) |
| `/artist/:artistId` | ArtistPage | Browsable |
| `/song/:songId` | SongPage | Browsable |
| `/playlist/:playlistId` | PlaylistPage | Browsable (private playlists show "not available" to anyone but the owner) |
| `/jurisdiction/:jurisdiction` | JurisdictionPage | Browsable |
| `/milestones` | MilestonesPage | Browsable |
| `/leaderboards` | Leaderboards | Browsable |
| `/findpage` | FindPage | Browsable |
| `/search` | SearchResultsPage | Browsable |
| `/voteawards` | VoteAwards | Auth Required |
| `/profile` | Profile | Auth Required |
| `/earnings` | Earnings | Auth Required |
| `/artistDashboard` | ArtistDashboard | Auth Required |
| `/admin` | AdminDashboard | Admin (moderator+) |
| `/admin/moderation` | ModerationQueue | Admin (moderator+) |
| `/admin/analytics` | AnalyticsPage | Admin (moderator+) |
| `/admin/playlists` | AdminPlaylistPage | Admin (moderator+) |
| `/admin/users` | UserManagement | Admin (admin+) |
| `/admin/users/:userId` | UserDetail | Admin (admin+) |
| `/admin/moderation/dmca/:claimId` | DmcaClaimDetail | Admin (admin+) |
| `/admin/audit` | AuditLog | Admin (super_admin) |
| `/admin/roles` | RoleManagement | Admin (super_admin) |

**Persistent UI (rendered outside Routes, hidden on auth pages):**

- `Sidebar` — primary navigation
- `Player` — global audio player
- `WinnersNotification` — daily login notification (logged-in users only)
- `SongNotification` — toast on track change

**Global import:** `theme.scss` — CSS variable-based theme system.

---

## 2. Global Contexts

### `AuthContext.jsx` (`/src/context/`)

**Role:** Global session manager, theme manager, guest-mode controller.

**Exports:** `AuthProvider`, `useAuth()`

**State:**

- `user` (Object | null) — full profile of logged-in user; null = guest
- `loading` (Boolean) — true while checking for existing session on app mount
- `authLoaded` (Boolean) — true once the auth check is complete (regardless of outcome)
- `isGuest` (derived) — true when `authLoaded === true && user === null`
- `theme` (String) — current theme ID (default: `'blue'`)

**Theme System:**

- `VALID_THEMES`: `['blue', 'orange', 'red', 'green', 'purple', 'yellow', 'dianna']`
- `applyTheme(name)` — validates theme → sets `data-theme` attribute on root element → persists to localStorage
- `setTheme(name, userId)` — calls `applyTheme` locally then PUTs `{ themePreference }` to backend
- On mount, applies cached theme from localStorage immediately (prevents blue flash before profile loads)

**Key Functions:**

| Function | Logic |
|----------|-------|
| `init (useEffect)` | Reads JWT from localStorage → decodes `userId` via `atob()` → fetches `/v1/users/profile/{userId}` → applies theme from profile → checks admin role via `/v1/admin/roles` → sets `authLoaded`. On missing/invalid token → enters guest mode (no redirect). |
| `login(credentials)` | POST `/auth/login` → saves token → decodes userId → fetches profile → applies theme → checks admin role → dispatches `CustomEvent('unis:login')` for cross-context communication |
| `logout()` | Removes token → sets user to null → dispatches `CustomEvent('unis:logout')` → hard redirects to `/login` |

**Cross-Context Events:** `AuthContext` dispatches `unis:login` and `unis:logout` on `window`. `PlayerContext` listens for these to load/clear playlists without prop drilling.

---

### `PlayerContext.jsx` (`/src/context/playercontext.jsx`)

**Role:** Global media engine, queue manager, shuffle controller, playlist library manager.

**Exports:** `PlayerProvider`, `PlayerContext`

**State Groups:**

*Player state:*
- `currentMedia` — active song object
- `isPlaying` — Boolean
- `isExpanded` — mini vs full-screen player mode

*Queue state (persisted per user — see `utils/queuePersistence.js`):*
- `queue` — current playback queue (array of queue entries, see below)
- `currentIndex` — position in queue
- `queueSource` — legacy label; no longer set by any caller. Per-entry `origin` replaced it.
- `isShuffled` — Boolean
- `originalQueue` — the order to return to when shuffle is turned off. Mirrors `queue` while shuffle is off; while it's on, additions are appended to it and removals are dropped from it.
- `autoplay` — Boolean

*Queue entries:* every entry is the song object plus two fields.
- `qid` — unique per queue entry. The same song can sit in the queue twice (queued alone and inside a playlist), so **position lookups always use `qid`, never the song id.** `id`/`songId` stay the song id because play counting and rewards read `currentMedia.id`.
- `origin` — `null` if queued on its own, or `{ type: 'playlist', playlistId, name, coverUrl, batchId }` if it arrived from a playlist. `batchId` is unique per "add this playlist" action; QueuePanel groups contiguous entries sharing one.
- Queues persisted before `qid` existed are upgraded once at startup (`migrateRestoredQueue`): every entry gets a `qid` and shuffle is reset, so nobody loses their queue on deploy.

*Play Choice Modal:*
- `playChoiceModal` — `{ open, pendingSong, pendingCollection }`. `pendingSong` is a single song; `pendingCollection` is a playlist (or the rest of one) waiting on the same Play now / Add to queue choice: `{ tracks, origin, title, artwork, startTitle, shuffled }`.

*Playlist Library:*
- `playlists` — user's own playlists
- `followedPlaylists` — playlists user is following
- `loading` — Boolean
- `showPlaylistManager` — toggles playlist modal

**Key Functions:**

| Function | Logic |
|----------|-------|
| `requestPlay(song)` | Single song. Queue empty → plays immediately. Already the current song → resumes if paused. Otherwise it plays now, slotted in right after the current song; the rest of the queue picks up after it (toast when there were songs waiting). No prompt (retired Nov 30 2026). **The only play entry point pages should use** — nothing replaces the user's queue. |
| `requestPlayCollection({ tracks, playlist, startIndex, shuffle })` | A whole playlist, or the rest of one from `startIndex`. Same rule as `requestPlay`: plays now, slotted in after the current song; the queue picks up after it. `shuffle: true` randomizes only the playlist's songs; the queue's own shuffle setting is untouched. |
| `queueCollection({ tracks, playlist })` | "Add to queue" for a whole playlist or release (playlist ⋯ menu, release action row): appends after everything queued; with an empty queue it plays. |
| `confirmPlayNow()` | Song or collection: inserts right after the current entry, jumps to it, plays. The rest of the queue continues after it. |
| `confirmAddToQueue()` | Song or collection: appends after everything already queued. |
| `playQueueIndex(index)` | Jump to an exact queue position (QueuePanel rows). Never re-resolves by song id. |
| `playMedia(media, queue?, source?)` | Legacy. With a queue argument it still replaces the queue, but **no caller passes one any more**; don't add one. Without it, jumps to the matching entry (`qid` first, song id as fallback). |
| `loadPlaylist(playlist)` | Legacy wrapper — now routes through `requestPlayCollection`, so it pours rather than replaces. |
| `next()` / `prev()` | Increments/decrements currentIndex, skipping blocked songs. Stops at queue end unless repeat-all. |
| `toggleShuffle()` | Fisher-Yates on everything except the current entry, which moves to index 0. On: snapshots the order into `originalQueue`. Off: restores it and re-finds the current entry by `qid`. |
| `playNext(song, origin?)` / `playLater(song, origin?)` | Insert after current / append to end. Optional `origin` tags the entry as coming from a playlist. |
| `removeQueueItems(qids)` | Removes entries by `qid`, from both `queue` and `originalQueue`. The currently playing entry is always kept. |
| `removeFromQueue(index)` | Index wrapper around `removeQueueItems`. |
| `moveQueueItem(from, to)` / `reorderQueue(newQueue)` | Reorder; the current entry is re-found by `qid`. While shuffled, `originalQueue` is left alone. |
| `clearQueue()` | Resets all queue state, pauses audio |
| `saveQueueAsPlaylist(name)` | Creates playlist → adds all queue tracks → refreshes library |
| `loadUserPlaylists()` | GET `/v1/playlists/mine` → normalizes → updates state |
| `loadFollowedPlaylists()` | GET `/v1/playlists/following` → normalizes → updates state |
| `loadPlaylistDetails(id)` | GET `/v1/playlists/{id}` → returns normalized playlist with tracks |
| `createPlaylist` / `addToPlaylist` / `removeFromPlaylist` / `reorderPlaylist` / `deletePlaylist` / `updatePlaylist` | Standard CRUD via API → reload |
| `followPlaylist` / `unfollowPlaylist` | POST/DELETE → reload followed list |
| `suggestSong` / `voteOnSuggestion` | Community playlist features |
| `blockSong` / `unblockSong` | Song blocking |
| `openPlaylistManager()` | Sets `showPlaylistManager` true. Self-healing: if token exists but playlists are empty, triggers a fetch (third line of defense after mount + login event). |

**Init & Event Listeners:** Three-strategy playlist loading to handle race conditions:
1. On mount: checks for existing token (handles page refresh while logged in)
2. Listens for `unis:login` custom event (handles fresh login)
3. Self-healing fetch in `openPlaylistManager()` (fallback if both miss)

On `unis:logout`: clears all playlist, queue, and media state.

**Audio Engine:** Uses `useRef` on an HTML5 `<audio>` element. Syncs play/pause/ended events to React state. On `ended`, auto-calls `next()`.

---

## 3. Navigation & Layout Shell

### `Sidebar.jsx`

**Role:** Primary navigation controller with mobile drawer support and guest gating.

**State:** `isOpen` (Boolean) — mobile drawer open/closed.

**Key Behavior:**

- Uses `useAuthGate()` to gate features for guests: Settings → triggers `triggerGate('profile')`, Earnings → triggers `triggerGate('earnings')`
- Profile navigation: Artist role → `/artistDashboard`, Listener → `/profile`
- Playlists: calls `openPlaylistManager()` from PlayerContext (no navigation)
- Admin link: only visible when `user.adminRole` is truthy
- Sidebar width is tracked via CSS variable `--sidebar-width` for layout calculations
- Renders `<AuthGateSheet>` for guest prompts

**Nav Items:** Home, Vote, Find, Leaderboards, Settings, Earnings, Playlists, Admin (conditional)

**Dependencies:** `AuthContext`, `PlayerContext`, `AuthGateSheet`, `lucide-react`, `react-router-dom`

---

### `Header.jsx`

**Role:** Top navigation bar (desktop/tablet).

**Logic:** If `user` exists → renders `username` + Logout button. If `user` is null → renders only Logout button.

**Dependencies:** `AuthContext`, `react-router-dom`, `unisLogoThree.svg`

---

### `Layout.jsx`

**Role:** Structural page wrapper. Provides consistent footer and dynamic background.

**Props:** `children` — page content, `backgroundImage` (String URL) — injected as CSS variable `--background-image`.

---

### `Footer.jsx`

**Role:** Persistent bottom navigation bar rendered on all pages via `Layout.jsx`. Contains legal page links and copyright notice.

**Links:** Privacy Policy (`/privacy`), Terms of Use (`/terms`), Cookie Policy (`/cookie`), Report Infringement (`/report`). All routes confirmed present in `App.jsx`.

---

## 4. Core Pages & Views

### `Feed.jsx`

**Role:** Landing page for both authenticated users and guests. Aggregates jurisdiction-scoped media.

**Data Sections:** Trending Today (plays/24h), Top Rated (score), New Releases (chronological), Popular Artists.

**Init Flow:**
1. Decodes JWT from localStorage → gets `userId` (or operates as guest)
2. GET `/v1/users/profile/{uid}` → gets `jurisdictionId`
3. Fires parallel API calls for trending, new, top-rated, leaderboards, popular artists
4. Fallback: defaults to hardcoded UUID if profile fetch fails

**Key Logic:**

| Function | Logic |
|----------|-------|
| `normalizeMedia` | Maps inconsistent backend responses → flat structure (`id`, `title`, `artist`, `mediaUrl`, `artworkUrl`). Handles relative vs absolute image URLs via `buildUrl`. |
| `handlePlayMedia` | Songs: plays directly via `requestPlay()`. Artists: fetches `default-song` first. Schedules play tracking via `playTracker`. Creates mini-queue. |
| Popular Artists fallback | If dedicated API returns nothing, scrapes unique artists from `trendingToday` and `newMedia` arrays. |

---

### `VoteAwards.jsx`

**Role:** Leaderboard and voting ballot. Users filter nominees and cast votes.

**Filters:** `selectedGenre`, `selectedType` (artist/song), `selectedInterval` (daily/weekly/etc.), `selectedJurisdiction`

**Key Logic:**

| Function | Logic |
|----------|-------|
| `fetchNominees` | Fires on any filter change. GET `/v1/vote/nominees` with mapped query params from `idMappings.js`. |
| Vote Flow | Sets `selectedNominee` → opens `VotingWizard` pre-filled with nominee + current filters |

---

### `MilestonesPage.jsx`

**Role:** Historical archive of past award winners. Query by date range, genre, jurisdiction.

**State Split:** `input state` updates live as user changes dropdowns. `displayedContext` is a frozen copy that only updates on "View" click (ensures page title matches results shown).

**Key Logic:**

| Function | Logic |
|----------|-------|
| `getDateRangeForInterval` | Converts single date → start/end range. Daily=same day. Weekly=Mon-Sun. Quarterly=3-month block. Midterm=H1 or H2. Annual=full year. |
| `handleView` | Validates IDs → GET `/v1/awards/past` with date range, jurisdiction, genre, interval |
| `getDeterminationBadge` | Renders win-method badge: `WEIGHTED_VOTES`, `PLAYS`, `LIKES`, or `SENIORITY` |
| Max date restriction | Blocks future dates. Annual interval: restricts to previous year. |

---

### `SongPage.jsx`

**Role:** Detailed track view with social features, comments, and ambient visual mode.

**Route Param:** `songId` (via `useParams`)

**Key Logic:**

| Function | Logic |
|----------|-------|
| `extractColor` (Ambient Mode) | Draws artwork onto 1x1 HTML5 Canvas → averages all pixels → sets `dominantColor` as RGBA → applied to CSS `--ambient-glow` |
| `fetchSongData` | GET `/v1/media/song/{id}` (no cache). Normalizes backend fields. |
| `handlePlay` | Queues song via `requestPlay()`. Schedules play tracking via `playTracker`. |
| Owner check | Compares `userId` with `song.artistId`. If match → shows "Edit Lyrics" button → opens `LyricsWizard` |

**Child Components:** `CommentSection`, `LyricsWizard`, `VotingWizard`

**Social Features:** Like (optimistic toggle), Comments (threaded), Follow artist button.

---

### `ArtistPage.jsx`

**Role:** Public artist portfolio page.

**Route Param:** `artistId` (via `useParams`)

**Key Logic:**

| Function | Logic |
|----------|-------|
| `fetchArtistData` | Parallel fetch: profile, follower count, songs, videos |
| `checkFollowStatus` | GET `/v1/users/{id}/is-following` (only if viewer ≠ artist) |
| `handleFollow` | Optimistic UI toggle + increment/decrement count. Rolls back on API failure. |
| "Fans Pick" | Client-side: finds highest-scoring song from `songs` array → highlights at top |
| Owner check | Hides Follow/Vote/Play buttons if `userId === artistId` |

---

### `JurisdictionPage.jsx`

**Role:** Hyper-local feed for a geographic area (e.g., "Uptown Harlem").

**Route Param:** `jurisdiction` (name string)

**Init Flow:**
1. GET `/v1/jurisdictions/byName/{name}` → resolves name to UUID
2. GET `/v1/jurisdictions/{id}/tops` → ranked lists
3. Normalizes response → `artistOfMonth`, `songOfWeek`, `topArtists`, `topSongs`

**Visuals:** Uses jurisdiction-specific GIFs (e.g., `downtownHarlem.gif`) for hero background.

---

### `ArtistDashboard.jsx`

**Role:** Full management interface for artist-role users. Since the Oct 2026 redesign it is six tabs plus Settings instead of one long scroll.

**Tabs** (the open tab lives in the URL hash, e.g. `/artistDashboard#earnings`; Home has no hash):

| Tab | What's on it | Components |
|-----|--------------|------------|
| Home | Setup card (7 steps, hidden when done) · this week vs last week · where you stand · featured song · share balance · supporters | `ArtistHomeTab.jsx` (+ `utils/artistSetupSteps.js`) |
| Music | Songs (stats, sales, edit, lyrics, delete) · videos | inline + `SongStatsModal`, `SongSalesModal` |
| Fans | Fan funnel · supporters · demographics | `fanbaseFunnle`, `SupporterSection`, `dempgraphicsSection` |
| Races | Score / votes received / wins / level · rank in every place · trophy case | `TerritoryRankSection` + inline awards |
| Earnings | Phone-verification banner · revenue · refer & earn | `revenueSection`, `ReferralCodeCard` in `VerificationGate` |
| Profile | Your page (edit profile, featured song) · links (one Save) · photos · agreement PDF | `EditProfileWizard`, `artistPhotosManager` |
| Settings (gear) | Color theme · who you support · your votes · change password / delete account | `ThemePicker`, `SupportedArtistPicker`, `VoteHistorySection` |

**Init:** parallel uncached calls on mount: profile summary, songs, default song, supporter/follower/plays/votes counts, earnings summary, Stripe status and payouts, artist awards, song awards. Each tab's child sections fetch their own data when the tab opens. Home adds three reads of its own (fanbase `period=week`, territory rank, supporters), each failing quietly to its own card. Music adds GET `/v1/media/videos/artist/{id}`.

**Key Logic:**

| Function | Logic |
|----------|-------|
| `goToTab` | `navigate({ hash })`, so Back returns to the previous tab; tab bar is ARIA tabs with Arrow/Home/End keys |
| `buildSetupSteps` | Pure function (`utils/artistSetupSteps.js`): profile photo+bio, featured song, 2+ songs, a social link, phone verified, Stripe ready (artists only), `referralCount` ≥ 1 |
| `handleSetupAction` | Each open step starts its flow: edit profile, featured-song wizard, upload, Profile tab, `PhoneVerificationModal`, Earnings tab, copy code |
| `handleSaveLinks` | One PUT `/v1/users/profile/{id}` with all five fields; adds `https://` to bare links (backend requires http/https); server errors show in a toast |
| `showToast` | Inline toast (`.ad-toast`, `role="status"`) replaces every `alert()` |
| `downloadOwnershipContract` | Uses `jsPDF` to generate the agreement PDF client-side |
| `loadMoreAwards` / `loadMoreSongAwards` | Offset pagination, 10 per page |
| Delete song validation | Blocks deleting the only song or the featured song (with a toast) |

**Removed in the redesign:** the every-visit "Thank You!" pop-up, the 14-button jump grid (its "Fanbase" button pointed at a missing id), collapsible sections, the unused vote-history fetch/modal and the dead inline lyrics modal.

**Child Components:** `ArtistHomeTab`, `LyricsWizard`, `UploadWizard`, `EditProfileWizard`, `EditSongWizard`, `DeleteAccountWizard`, `ChangeDefaultSongWizard`, `DeleteSongModal`, `PhoneVerificationModal`, `ThemePicker`, `ReferralCodeCard`, `ChangePasswordWizard`, `SupportedArtistPicker`, `SongStatsModal`, `SongSalesModal`

---

### `Profile.jsx`

**Role:** The listener-facing profile page. Allows non-artist users to view stats, manage supported artist, browse vote history, edit profile, view referral code, change theme, change password, and delete account.

**Init flow (3 parallel calls):**
1. GET `/v1/users/profile/{userId}` → sets `userProfile`
2. GET `/v1/users/profile/{supportedArtistId}` → sets `supportedArtist` (if exists)
3. GET `/v1/vote/history?limit=50` → sets `voteHistory`

**UI Sections:** Profile header (photo, bio, edit button), Supported Artist card with playback, Stats grid, Vote History with "View All", Referral Code card, Theme Picker, Change Password, Danger Zone (delete account).

**Child Components:** `EditProfileWizard`, `DeleteAccountWizard`, `VoteHistoryModal`, `ThemePicker`, `ReferralCodeCard`, `ChangePasswordWizard`

---

### `LeaderboardsPage.jsx`

**Role:** A filterable leaderboard showing top artists or songs by votes, scoped to jurisdiction, genre, and time interval.

**Filters:** `location` (jurisdiction), `genre`, `category` (artist/song), `interval` (daily/weekly/etc.)

**API:** GET `/v1/vote/leaderboards?jurisdictionId=&genreId=&targetType=&intervalId=&limit=50`

---

### `FindPage.jsx`

**Role:** Geographic discovery page using Leaflet maps. Allows users to explore jurisdictions visually and navigate to jurisdiction-specific feeds.

---

### `WaitlistPage.jsx`

**Role:** National pre-registration / waitlist signup form for users outside Harlem.

**Form Fields:** email, username, password, confirmPassword, displayName, userType (LISTENER/ARTIST), stateCode, metroRegion, cityFreetext, referredByCode.

**Key Logic:**
- Cascading dropdowns: state selection populates metro options from `Usstatesandmetros.js`
- "Other" metro option reveals freetext city input
- Referral code validation on blur
- Submit → POST to waitlist API → success confirmation with referral code display

**Dependencies:** `Usstatesandmetros.js`, `Layout`, `axiosInstance`

---

## 5. The Player System

### `Player.jsx`

**Role:** Persistent global media player. Follows user across all pages.

**Modes:** Mini Player (bottom bar) | Expanded View (full-screen overlay)

**State:** Playback (`isPlaying`, `currentTime`, `duration`), Interactions (`isLiked`, `likeCount`, `showMobileActions`), Wizards (`showVoteWizard`, `showPlaylistWizard`, `showDownloadModal`, `specificVoteData`)

**Key Logic:**

| Function | Logic |
|----------|-------|
| Track Change (`useEffect`) | Resets `currentTime` to 0 → sets `audioRef.src` → plays on `canplay` event → updates Media Session metadata |
| Event Sync | Binds `timeupdate`, `ended`, `play`, `pause` HTML5 events to React state for progress bar |
| `handleVoteClick` | Fetches `/v1/media/song/{id}` to get exact jurisdiction → constructs `nominee` object → opens `VotingWizard` |
| Like System | On mount/track change: GET `.../is-liked`. Toggle: optimistic UI update → POST or DELETE `.../like`. |
| Download | Opens `DownloadModal` with song data |
| Mobile Tray | `mobile-actions-tray` slides up revealing Vote/Add/Like/Download |

---

### `DownloadModal.jsx`

**Role:** Handles song download with three policies: free, paid, and unavailable.

**Props:** `isOpen`, `onClose`, `song`, `onPurchase`

**State:** `status` — `idle | downloading | purchased | complete | error`

**Key Logic:**
- Free downloads: fetches blob → creates download link → auto-closes on completion
- Paid downloads: shows price → calls `onPurchase` callback (Stripe integration ready)
- Unavailable: shows lock icon with explanation
- Animated modal with CSS transitions

---

## 6. Queue System

### `QueuePanel.jsx`

**Role:** Slide-in panel showing the playback queue, with the Now Playing cockpit (scrubber + transport) at the top.

**Props:** `open`, `onClose`

**Capabilities:**
- Rows keyed by `qid`. Tapping a row calls `playQueueIndex` (exact position, never song id).
- **Playlist groups:** contiguous entries sharing an `origin.batchId` get a colored rail and a "From [playlist]" label linking to `/playlist/:id`, with a **Remove all** action for the group.
- **"Playing from"** link in Now Playing when the current entry came from a playlist.
- **Drag to reorder** with `@dnd-kit` (`DndContext` + `SortableContext`), started from the grip handle only, so tapping still plays and a phone can still scroll. Mouse starts after 4px, touch after a 120ms hold, keyboard via Space + arrows. The queue changes once, on drop (`moveQueueItem`). The lifted copy (`DragOverlay`) is portaled into `#root` so it keeps the user's colour theme. The current entry can't be dragged.
- **Inline confirmations** — removing a song, removing a group, and clearing the queue each ask in place (`confirming` state); Escape cancels.
- Remove buttons and grips stay visible on touch devices (`@media (hover: none)`).
- Shuffle, repeat, save queue as a playlist.

**Dependencies:** `PlayerContext`, `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/modifiers`, `@dnd-kit/utilities`, `lucide-react`, `react-router-dom` (`useNavigate`)

---

### Song taps (one grammar, Nov 30 2026)

`PlayChoiceModal` (the "Play now / Add to queue" sheet) was removed. Everywhere in the app:

- **Cover or title of a song card** → the song page (the cover flies there — see `Morph`).
- **▶** → `requestPlay` (plays now; the queue picks up after it).
- **Rows inside a list** (artist page, playlist, release, Liked, Recently played) → tap plays from that row.
- **⋮ / long-press / right-click** → `SongMenu` (Play next · Add to queue · Save to playlist · Download · Share · Go to song). Pages can pass `queueOrigin` (tag queued songs as from a playlist), `showArtist` ("Go to artist") and `extraActions` (e.g. the owner's "Remove from playlist", "Remove from recently played").

### `Morph` — `utils/morph.js`, `components/MorphRouter.jsx`, `morph.scss`

**Role:** Page changes as view transitions. A cover marked `data-morph="song:<id>"` (also `playlist:`, `release:`, `artist:`) flies to the element marked `data-morph-hero` with the same key on the page it opens; every other push gets a 180 ms cross-fade. In-app Back (`navigate(-1)`) plays the move in reverse when the card is on screen.

**How it hooks in:** `MorphRouter` re-provides React Router's navigator (`UNSAFE_NavigationContext`) with a wrapper, so every `navigate()` / `<Link>` goes through it — no call-site changes. Only pushes to a new pathname animate; `replace`, same-page query changes and `state.preserveScroll` stay instant. The screen is held at most 450 ms while the next page renders; if the landing spot isn't ready, it's a plain cross-fade.

**Song page:** `peekMorphSeed('song:<id>')` gives the tapped cover so the poster shows it straight away while the song loads (same element tree as the loaded poster, so the picture never swaps).

**Stays put:** while `html[data-vt]` is set, the sidebar, tab bar, player and header get their own transition names (no movement; player stays live).

**Fallbacks:** Reduce Motion → cross-fade only. No View Transitions support → instant, as before. Phone swipe-back is not intercepted.

### Foil — `components/FoilCard.jsx`, `components/foilCard.scss`, `utils/foil.js` (Dec 2026)

**What:** awards are cards that catch the light. The award page (`/award/:id`) shows the award as a live card; the artist page's awards shelf is now a **Trophy case** of small cards (one per award won, a stack when it was won more than once, newest win shown, tap to open `/award/{latestAwardId}`), plus a dimmed **Artist of the Year** card linking to `/voteawards` when the artist hasn't won it.

**Foils** (`tierForInterval`): Chrome = Day, Prism = Week, Gold = Month / Quarter / Half-Year, Cosmos = Year.

**Motion** (`attachFoil(root, { touch, tilt, idle })`): writes only CSS variables on `.foil__card` (`--mx`, `--my`, `--rx`, `--ry`, `--fa`), one update per frame, no React re-renders. Award page: drag, mouse and phone tilt, with an idle sway (registered custom properties animated by `@keyframes foilIdle`). Trophy case: mouse hover only, so swipes still scroll on phones. iPhones ask for tilt once, from the **Tilt to shine** button (`requestTilt`; "denied" is remembered in `localStorage['unis-foil-tilt']`). Reduce Motion: one still shine, nothing moves.

**Rules:** words never sit on moving foil (shine on the art, text on solid panels); frames and glows use the theme colour, dark text on yellow; narrow trophy cards show the foil as its gem only (container query from 205px shows its name).

**Share image** (`utils/awardCard.js`): the picture wears its foil at its best angle, with a foil edge and a badge (`Prism · № 048`).

**Backend:** `GET /v1/users/{id}/awards` rows also carry `latestAwardId`, `latestAwardDate`, `periodLabel`, and for songs `songId`, `songTitle`, `artworkUrl`. `GET /v1/awards/{id}/card` adds `edition` (this award's number in its race: same place, genre, category and interval, up to its date).

### Motion covers — `components/MotionCover.jsx`, `components/MotionCoverPicker.jsx` (Dec 2026)

**What:** an artist can add a short muted loop (3–8 s) to a song; it plays in place of the cover while that song plays (Spotify Canvas / Apple motion art). Design: canvas "Unis — Motion Covers".

**Where it plays:** Now Playing (phones: full screen behind the controls; computers: a tall 9:16 card in the cover's place, the cover's height) and the song page poster while that song is the one playing. Never in the mini player, lists, the feed or the lock screen. A motion button beside ⋯ in Now Playing turns it off; so does **Settings → Playback → Motion covers** (`playbackSettings.motionCovers`).

**Rules (`MotionCover.jsx`):** plays only while `active` (that song is playing) and freezes on pause; off when the device asks to reduce motion or save data; the still cover stays until the loop is really playing (`onShow`), and for good if the browser refuses to autoplay (iPhone Low Power Mode); pauses while the tab is hidden; **keeps time** — `beatLockedRate(loopMs, bpm)` nudges the speed (±10% at most) so one pass lasts whole bars at the song's tempo.

**Data:** the loop's `motionUrl` and `motionDurationMs` ride on the song measurements the player already loads (`utils/songAnalysis.js` → `getMotion`); after an upload or removal, `patchAnalysis` updates them at once. The Song JSON also carries them (Edit song).

**Artist side (`MotionCoverPicker.jsx`):** pick a clip (MP4/MOV/WEBM, ≤30 MB, ≥3 s, checked in the browser first), choose the 8 seconds, smooth the seam, preview on a phone with the covered areas marked. The upload wizard sends it right after the song saves (`uploadMotionCover`); if only the loop fails, the song is still up. Edit song adds, replaces or removes it straight away. The server does the editing (backend `MotionCoverService`): trim, vertical crop to 720×1280, no sound, flash check (refuses more than 3 flashes a second), seam smoothing, ~1–2 MB MP4.

### Full videos are off (Dec 2026)

Video uploads are off until ads pay for video storage: the upload wizard is songs only, the dashboard's Videos section, the artist page's Featured video, the song page's Videos card and Discover's Videos tab are gone, and `/video/:id` redirects home. `videoPage.jsx` and the player's video support stay in the repo for when they return. The server refuses `POST /v1/media/video` unless `unis.uploads.videos-enabled=true`.

### Drums only + Pulse — `utils/bassReactor.js`, `utils/logoMotion.js`, `utils/lightPulse.js`, `components/LightPulse.jsx` (Dec 2026)

**Why:** the header logo popped on every kick, snare and hi-hat the detector heard, so a piano intro made it jitter and hats made a drop look out of control. A first fix (a "beat lock" that waited for a steady groove) kept it still on real songs. It was replaced by drum checks measured on real recordings.

**What counts** (`DETECTOR_CONFIG`, every `subscribeBeat` frame carries `drumKick`, `drumSnare`, `drumsIn`):
- **Snare** — the 1.8–5 kHz crack must be noise-like (`snareFlat`), have noise-like sizzle at 6–14 kHz (`snareSizzle`), and either body at 180–400 Hz or, for claps and thin snares, a jump at 400–1800 Hz (`snareBody.clapMid`).
- **Kick** — counts while the drums are in (a real snare within `drumsInMs`, 4 s) and only if the hit also thumps 130–400 Hz (`kickThump`), or when it's unmistakably strong on its own (`kickSolo`).
- **Hats** are still reported (`hatHit`); nothing moves to them.
- The live loop detects at most every 14 ms, so 90/120 Hz screens see the same ~60 Hz spectra the thresholds were measured on.

**Tested offline** (real piano, real kits, recorded breaks, speech, vocals, strings): 0 logo pops during 20 s piano intros on all 12 test songs (before: 2–2.5 a second); in the drums, 75–100% of kicks and 95–100% of snares pop, 1.6–3.2 pops a second, never still longer than ~1.8 s; speech, strings and celesta: 0 pops.

**Logo** (`utils/logoMotion.js`): every counted kick = +14% pop (snare 80% of that), instant on the hit, eases back in ~0.3 s; hits under 100 ms apart make one pop.

**Pulse:** `LightPulse` (mounted beside the Player) starts `startLightPulse(audio)` while playing, unless the Playback setting **Light pulse** (`playbackSettings.lightPulse`, default on) is off or Reduce Motion is on. Same drums as the logo (snare 60% of a kick), ≥ 340 ms apart (≤ 3/s, WCAG 2.3.1); rise 35 ms, fall 0.35 s. It sets `--pulse` (0–1) only on elements marked `data-pulse` (never on `<html>`): the app glow (`.unis-pulse-glow`, ~a quarter of the theme colour in two corners at peak), Now Playing's blob, halo (`.unp-np__halo`), art and seek bar, and the song page glow (`.sp-poster__glow.is-live` while that song plays). Styles use opacity / `scale` only.

---

## 7. Wizards & Modals

### `VotingWizard.jsx`

**Steps:** 1 → Selection | 2 → Confirmation | 3 → Security Check (type name forwards + backwards)

**Props:** `show`, `onClose`, `onVoteSuccess`, `nominee`, `userId`, `filters`

**Init:** Fetches `/v1/jurisdictions/{id}/breadcrumb` to validate eligible jurisdictions.

**Submit payload to `POST /v1/vote/submit`:** `userId`, `targetType`, `targetId`, `genreId`, `jurisdictionId`, `intervalId`, `voteDate`

**Success:** `canvas-confetti` + vote receipt. **Error:** HTTP 409 = duplicate, 403 = ineligible.

---

### `UploadWizard.jsx`

**Steps:** 1 → Type Selection | 2 → File + Details | 3 → Confirmation/Preview

**File Validation:** Audio: `audio/mpeg` only, max 50MB. Video: `mp4/quicktime/avi`, max 50MB. Artwork: `jpeg/png`, max 1MB.

**Submission:** Uses `FormData`. Metadata is `JSON.stringify()`'d into a single form field. Blob URLs revoked on unmount.

---

### `CreateAccountWizard.jsx`

**Steps (Listener):** Welcome (referral) → Basic Info → Location → Role → Photo → Bio → Support Artist → Review

**Steps (Artist):** Welcome (referral) → Basic Info → Location → Role → Artist Profile → Song Upload → Support Artist → Review

**Key Logic:**

| Function | Logic |
|----------|-------|
| `validateReferralCode` | GET `/v1/users/validate-referral/{code}` (`useCache:false`). Fallback: `UNIS-LAUNCH-2024` → "Welcome early adopter!" on endpoint failure. |
| `validateUsername` / `validateEmail` | Debounced (500ms) availability checks, `useCache:false`. Fail-open on outage; register 409 is the backstop. |
| Geolocation (Nominatim) | Address → OpenStreetMap API → checks lat/lon against Harlem bounds → assigns jurisdictionId. `DIVIDING_LINE` lat `40.8095` (~130th St) splits Uptown vs Downtown. Off-bounds → national-waitlist prompt. |
| `handleSubmit` | Phased: 1) PATCH `/v1/users/profile/photo` (FormData) → `photoUrl`. 2) POST `/v1/users/register` → `{ userId, role, signupToken, emailVerificationSent }`. 3) (Artist + song only) POST `/v1/media/signup-song?signupToken=…` (token-authorized, **no login**). Missing token or song failure → **partial success** (account created, song deferred to dashboard). Success → verify-email screen; **no auto-login/navigate**. |

**Media URLs:** all server URLs go through `buildUrl` (R2→CDN rewrite + safe-encode). Blob previews use `createObjectURL` and must not.

**Accessibility:** `useModalA11y` (Escape/focus-trap/focus-restore) + `role="dialog"`/`aria-modal`/`aria-labelledby`; `role="progressbar"` step indicator; `role="alert"` errors; all labels associated (`htmlFor`/`id`); `aria-invalid`/`aria-describedby` on validated fields; role cards, terms checkboxes, artist cards, and waitlist prompt are keyboard-operable.

**Logging:** every async path logs (`[wizard]` prefix); submit phases include HTTP status; one `console.info` on account-created success.

**Known issues:** see `QA_FINDINGS.md` Finding 10 — `GENRE_IDS` duplicate ids (10a, HIGH), latent audio-effect listeners (10c), dead `onSuccess` prop (10b), missing status-color tokens (10d). The support-artist preview intentionally does **not** use `playChoiceModal` or count plays (10e — pre-signup preview, by design).

**Tests:** `createAccountWizard.test.jsx` — 58 pass + 1 todo; ~96% line coverage (dead illustration code removed, not excluded).

---

### `EditProfileWizard.jsx`

**Tabs:** Photo | Bio

**Photo:** PATCH `/v1/users/profile` via `FormData`. Calls `cacheService.invalidate('user', id)` after save.

**Bio:** PUT `/v1/users/profile/{id}/bio`. Sends `{ bio: string }` wrapped in FormData.

---

### `EditSongWizard.jsx`

**Purpose:** Update song artwork or description.

**Submit:** PATCH `/v1/media/song/{id}` via `FormData`. Conditionally appends artwork and/or description only if changed.

---

### `LyricsWizard.jsx`

**Purpose:** Add/edit/remove lyrics for a track.

**Submit:** PATCH `/v1/media/song/{id}` — wraps lyrics string in `FormData`.

---

### `ChangeDefaultSongWizard.jsx`

**Purpose:** Set which song plays when someone clicks Play on the artist's profile.

**Submit:** PATCH `/v1/users/default-song` with `{ defaultSongId: uuid }`.

---

### `PlaylistWizard.jsx`

**Purpose:** Add a track to an existing playlist or create a new one.

**Props:** `open`, `onClose`, `selectedTrack`

**Delegates all API logic to PlayerContext** — this component is UI only.

---

### `DeleteAccountWizard.jsx`

**Steps:** 1 → Warning | 2 → Verification (checkbox + type username forwards + backwards)

**Delete:** DELETE `/v1/users/me` → `logout()` → redirect to `/login`.

---

### `DeleteSongModal.jsx`

**Purpose:** Simple "Are you sure?" confirmation before deleting a track.

No internal state or API logic — fully controlled by parent (`ArtistDashboard`).

---

## 8. Playlist System

### `PlaylistManager.jsx`

**Role:** Full-screen modal directory of the user's playlists, followed playlists, community and official playlists, plus search and creation. Clicking a playlist **closes the manager and navigates to `/playlist/:id`**.

**Key features:**
- Tabs for mine / following / community / official, with search
- Playlist covers: `coverImageUrl`, else `firstFourArtworks` mosaic, else generic icon
- Create personal (Private / Unlisted / Public) and community playlists inline

---

### `PlaylistPage.jsx` (`/playlist/:playlistId`)

**Role:** The playlist page.

**Playback:** Play, Shuffle and tapping a row all go through `requestPlayCollection`, so a playlist is **poured into** the queue and never replaces it. Once this playlist is the one playing (`currentMedia.origin.playlistId` matches), Play becomes pause/resume and tapping a row jumps to that song's existing entry in the queue (matched by `batchId` + `playlistItemId`) instead of adding the playlist again. A row's "Add to queue" appends just that song, tagged with the playlist as its origin.

**Owner tools:** edit name / description / visibility (labels match the manager: Private, Unlisted, Public), change cover (`POST /v1/playlists/{id}/cover`), delete, drag-to-reorder (`@dnd-kit`, optimistic then `reorderPlaylist`, reverts on failure), remove a song with an inline confirmation.

**Community playlists:** Songs / Suggestions / Activity tabs. The playlist response carries only active tracks, so pending suggestions are loaded separately from `GET /v1/playlists/{id}/pending` (which also returns the viewer's `myVote`). Voting goes through `voteOnSuggestion`; a suggestion joins at net +5 and is dropped at net −3. The backend refuses votes on your own suggestion (the page shows "Your suggestion" instead of buttons) and on tracks that aren't pending, and pays the +1 voting point on a first vote only.

**Delete:** `ownerPointsEarned` (owner only) is shown in the delete confirmation — deleting takes back the community-start +5 and the 10-follower +10 if they were paid.

**States:** loading skeleton, empty playlist, unavailable (private or deleted — the backend returns the same "not found" for both on purpose).

**Note:** editing the playlist never touches the queue, and editing the queue never touches the playlist. Queue entries are copies.

---

## 9. Search System

### `SearchBar.jsx` (`/src/components/`)

**Role:** Global search input with typeahead suggestions, trending queries, and recent search history.

**Features:**
- Debounced search (250ms) via custom `useDebounce` hook
- Fetches suggestions from `/v1/search/suggestions` as user types
- Shows trending searches on focus (from `/v1/search/trending`)
- Stores recent searches in localStorage (`unis_recent_searches`, capped at 5)
- Keyboard navigation (up/down arrows, Enter to select, Escape to close)
- Categorized suggestion groups (artists, songs, jurisdictions)
- Navigates to `/search?q=...` on submit or `/artist/:id`, `/song/:id` on direct selection

**Dependencies:** `buildUrl`, `react-router-dom`

---

### `SearchResultsPage.jsx` (`/src/pages/`)

**Role:** Full search results page with tab-based filtering.

**Tabs:** All, Artists, Songs, Jurisdictions

**Key Logic:**
- Reads query from `?q=` search param
- Primary search: GET `/v1/search?q={query}&type={tab}&limit=30`
- Fallback: GET `/v1/search/suggestions?q={query}&limit=30` if primary returns no results
- Client-side tab filtering on the result set
- Click handlers navigate to artist/song/jurisdiction detail pages

---

## 10. Comment System

### `CommentSection.jsx`

**Role:** Threaded comment system embedded in SongPage.

**Props:** `songId`, `userId`, `songArtistId`

**Features:**
- Top-level comments and nested replies
- Rate limiting: tracks user's comment count vs limit (3 per song per day)
- Expand/collapse reply threads
- Delete own comments (or any comment if `userId === songArtistId`)
- Auto-resize textarea
- Fetches comment count separately for header display

**API Endpoints:** GET `/v1/comments/song/{songId}`, POST `/v1/comments`, DELETE `/v1/comments/{id}`, GET `/v1/comments/song/{songId}/count`, GET `/v1/comments/song/{songId}/user-count`

---

## 11. Notifications

### `WinnersNotification.jsx`

**Role:** "Daily login" style notification that fires once per day. Fetches current leaderboard and displays one of three randomly selected notification types.

**Types:** `leading` (shows #1 artist), `trending` (top 3 competing), `community` (total votes today).

**Dedup:** Checks `localStorage('winnersNotificationShown')` against today's date. Shows for 5 seconds.

**Fallback:** Generic "Welcome to UNIS" if API fails.

---

### `LastWonNotification.jsx`

**Role:** Animated award notification celebrating recent award winners. Displays Song of Day/Week and Artist of Day with rich animations.

**Display Duration:** 12 seconds.

**Categories:** Song of the Day, Song of the Week, Artist of the Day — each with distinct badge, color scheme, and icon.

**Logic:** Fetches recent awards from `/v1/awards/past` for each category. Cycles through results with entrance animations.

---

### `SongNotification.jsx`

**Role:** Transient toast that appears when a new track starts playing. Auto-dismisses after 3 seconds.

**Watches:** `currentMedia` from PlayerContext. On change: shows track artwork, title, and artist.

---

## 12. Admin System

### `AdminRoute.jsx`

**Role:** Route guard for admin pages. Three-tier role hierarchy: `moderator < admin < super_admin`.

**Props:** `requiredLevel` (default: `'moderator'`)

**Logic:** Checks `user.adminRole` from AuthContext. If role is below required level → redirects to `/admin` (not `/login`). If no admin role at all → redirects to `/`.

---

### `admin/AdminDashboard.jsx`

**Role:** Admin home page. Shows platform overview stats, DAU chart (Recharts line chart), waitlist analytics, cron job status.

**Init (3 parallel calls):** `/v1/admin/analytics/overview`, `/v1/admin/analytics/dau`, `/v1/admin/analytics/waitlist`

**Child Component:** `CronStatusPanel`

---

### `admin/AdminPlaylistPage.jsx`

**Role:** Official/editorial playlist management. Create, edit, and populate platform playlists.

**Views:** `list` | `create` | `edit`

**Song Picker:** Two modes — `leaderboard` (top songs) and `search` (free-text search). Supports cover image upload, description, track add/remove/reorder.

**API:** `/v1/admin/playlists`, `/v1/admin/playlists/{id}/tracks`, `/v1/admin/playlists/{id}/cover`

---

### `admin/AnalyticsPage.jsx`

**Role:** Full analytics dashboard with platform metrics, charts, and trends.

---

### `admin/AuditLog.jsx`

**Role:** Admin audit log viewer. Shows admin actions with timestamps. Super_admin only.

**API:** GET `/v1/admin/audit`

---

### `admin/CronStatusPanel.jsx`

**Role:** Cron job monitoring panel embedded in AdminDashboard. Shows job statuses with expandable history.

**API:** GET `/v1/admin/cron/status`, GET `/v1/admin/cron/history/{jobName}`

---

### `admin/DmcaClaimDetail.jsx`

**Role:** DMCA claim lifecycle detail view. View claim details, update status, take action.

---

### `admin/ModerationQueue.jsx`

**Role:** Content moderation queue for flagged content.

---

### `admin/RoleManagement.jsx`

**Role:** Admin role assignment interface. Super_admin only. Assign/revoke moderator, admin, super_admin roles.

**API:** GET/POST/DELETE `/v1/admin/roles`

---

### `admin/UserManagement.jsx`

**Role:** User listing and management. Search, filter, view user details.

---

### `admin/UserDetail.jsx`

**Role:** Individual user detail/management view. View profile, activity, take moderation actions.

---

### Launch marketing: codes, street team, winner announcements

Sign-up requires a referral code, so every campaign hands one out, and every code has a link.

| File | Route | What it does |
|------|-------|--------------|
| `JoinPage.jsx` | `/join`, `/join/:code` (open before launch) | Stores the code (`utils/referralLink`) and opens sign-up with it filled in: the Coming soon page with the form open before launch (`ComingSoon autoSignup`), `/login?signup=1` after. |
| `utils/referralLink.js` | — | `?ref=CODE` on any page (captured in `main.jsx`) or `/join/CODE` is kept 30 days; `CreateAccountWizard` fills it in when it opens (`initialReferralCode` prop or the stored code). `joinLink(code)` builds the printable link. |
| `admin/CodesAdmin.jsx` | `/admin/codes` (admin) | Short codes (HARLEM) tied to an owner account; link and QR for any code; sign-ups per code. |
| `TeamLanding.jsx`, `TeamJoin.jsx`, `TeamHome.jsx` | `/team`, `/team/join`, `/team/me?t=TOKEN` (open before launch, no app chrome) | The street team: pitch page, join form (always answers "check your email"), and the member page reached from email links (confirm, I'm in / Can't make it, code + QR, emails on/off). No login; the token in the link identifies the member. 18+, no shifts or quotas. Styles: `sponsorLanding.scss` + `teamPages.scss`. |
| `admin/TeamAdmin.jsx` | `/admin/team` (admin) | Post, edit and cancel meetups (Harlem time), invite matching or all members by email, see who's coming with phone numbers, mark who came, sign-ups during each meetup, member list. |
| `AwardPage.jsx` | `/award/:awardId` (guests can view) | A winner's share page: the card, Share (phone share sheet with the image), Save image, Copy link. The link in every winner email. |
| `utils/awardCard.js` | — | Draws the 1080×1350 share card on a canvas (wordmark and text only; photos stay off the canvas so it can be downloaded). |
| `admin/AnnouncementsAdmin.jsx` | `/admin/announcements` (admin) | Every winner whose race ended on a chosen day, as card images and captions ready to post. |

**Photo visibility (`ProfilePhotos.jsx`):** galleries are public to everyone, signed in or not, unless the owner is under 17 or turned **Public profile** off in Account Settings; then only mutual follows see them. The owner's note uses `visibility`: `private` or `minor`.

---

## 13. Earnings & Monetization

### `Earnings.jsx`

**Role:** Full earnings dashboard for both listeners and artists.

**Tabs:** `overview` | `referrals` | `payouts` | `how`

**Key Features:**
- Summary cards: current balance, referral earnings, supporter earnings (artists only), payout progress
- Referral tracking: downline list with avatars, ad-view counts, per-referral earnings
- 30-day earnings sparkline and per-level referral breakdown (L1 10% / L2 5% / L3 2%)
- Stripe Connect integration: onboarding, payout requests, Express dashboard link
- Payout history with status badges
- "How It Works" — revenue-split visuals and payout rules
- Artist-specific vs listener-specific earnings views

**Stripe Connect flow:**
- Checks URL params for `?stripe=complete` (post-onboarding redirect) or `?stripe=refresh` (incomplete onboarding), then cleans the query string with `history.replaceState`
- Connect Stripe button → POST to get an Account Link → redirect
- Request Payout → POST with **no client-supplied amount**; the server determines the payable balance. The client only gates the button on `summary.payoutThreshold`.
- Every Stripe-supplied URL is validated (https + a stripe.com host) before navigation. `window.open` uses `noopener,noreferrer`.

**Init (parallel calls):** earnings summary, referrals, history, Stripe status, payouts — via `Promise.allSettled`, each result logged individually under `[Earnings]`. A successful payout refreshes only summary / Stripe status / payouts.

**Caching:** all requests set `useCache: false` deliberately — `cacheService` persists to `localStorage` and balances must not outlive the session.

**Thresholds:** the payout minimum is read from `summary.payoutThreshold` (fallback `$50`), never hardcoded in copy or gating logic.

**requestPlay:** not applicable — the page has no play surface.

---

### `CashoutPanel.jsx`

**Role:** Stripe Connect payout UI component.

**Props:** `balance` (cents), `pendingBalance` (cents), `minimumPayout` (cents), `stripeConnected`, `onRequestPayout`, `onConnectStripe`, `payoutHistory`

**Features:**
- Balance display with available/pending split
- Minimum payout enforcement ($50.00)
- Custom amount input with validation
- Payout history table with status badges
- Stripe Connect onboarding prompt for unconnected users

**Contains inline backend implementation guide** documenting the required Spring Boot endpoints.

---

### `ReferralCodeCard.jsx`

**Role:** Displays user's referral code with copy-to-clipboard functionality.

**Props:** `userId`, `isArtist` (controls copy text: artists see +5/+2 points, listeners see +5 points)

**API:** GET `/v1/users/referral-code/{userId}`

**Used in:** Profile.jsx (listeners) and ArtistDashboard.jsx (artists)

---

## 14. Theming

### `ThemePicker.jsx`

**Role:** Color theme selector with 7 theme options.

**Themes:** Unis Blue (`#163387`), Orange (`#C44B0A`), Red (`#B51C24`), Green (`#0F7A3E`), Purple (`#4A1A8C`), Gold (`#C49A0A`), Dianna (cheetah-print pattern — uses CSS radial gradients, not a hex color).

**Behavior:** Selecting a theme calls `setTheme(themeId, userId)` from AuthContext, which applies locally immediately and persists to backend.

**Props:** `userId`

**Used in:** Profile.jsx, ArtistDashboard.jsx

---

### `theme.scss`

**Role:** CSS variable definitions for the theme system. Each theme ID maps to a set of CSS variables (`--unis-primary`, `--unis-primary-hover`, `--unis-primary-subtle`, etc.) applied via `[data-theme="..."]` attribute selectors on the root element.

**Selectors:** `[data-theme="blue"]`, `[data-theme="orange"]`, `[data-theme="red"]`, `[data-theme="green"]`, `[data-theme="purple"]`, `[data-theme="yellow"]`, `[data-theme="dianna"]`

---

## 15. Auth Gate (Guest Access)

### `AuthGateSheet.jsx`

**Role:** Context-aware bottom sheet that prompts guests to sign up when they try to access gated features. Replaces hard redirects — guests can browse the feed, artist pages, and song pages freely.

**Exports:** `AuthGateSheet` (default), `useAuthGate` (hook), `incrementGateSongCount`, `getGateSongCount`

**Gate Contexts:** `vote`, `earnings`, `wallet`, `profile`, `generic` — each with unique icon, headline, subtext, and accent text.

**Value Props (shown on every gate):** Earn passively, Vote on winners, Refer & earn more.

**Usage Pattern:**
```jsx
const { triggerGate, gateProps } = useAuthGate();
// In handler:
if (!user) { triggerGate('vote'); return; }
// In JSX:
<AuthGateSheet {...gateProps} />
```

**Song Count Tracking:** `incrementGateSongCount()` is called during guest playback. If `songCount > 0`, the gate shows "X songs listened to — sign up to start earning from every play".

**Actions:** "Create Free Account" → `/createaccount`, "Already have an account? Sign in" → `/login`, "Continue browsing" → closes sheet.

---

### `PrivateRoute.jsx` (`/src/components/`)

**Role:** Route guard for browsable routes. **No longer redirects to login.** Waits for `authLoaded` (prevents flash of wrong state), then always renders child routes. Guests browse freely. Individual features gate themselves via `useAuthGate()`.

---

### `ArtistCard.jsx`

**Role:** Animated artist card component used in Feed and other list views. Features a sinusoidal pulse animation effect and staggered slide-in entrance.

**Props:** `artist`, `onPress`, `onViewPress`, `index`

---

## 16. Account Management

### `ForgotPasswordWizard.jsx`

**Role:** Forgot password flow triggered from Login page.

**Steps:** 1 → Email input | 2 → Success confirmation

**Anti-enumeration:** Always shows success message regardless of whether email exists (backend always returns 200).

**API:** POST `/auth/forgot-password` with `{ email }`

---

### `ResetPassword.jsx` (`/src/pages/`)

**Role:** Token-based password reset page. Public route at `/reset-password`.

**Logic:** Reads `token` from URL search params (`?token=...`). Validates password length (8+) and match. Submits to API. Shows success with "Go to Login" link.

**API:** POST `/auth/reset-password` with `{ token, newPassword }`

---

### `ChangePasswordWizard.jsx`

**Role:** Change password from within an authenticated session (from Profile or ArtistDashboard).

**Props:** `show`, `onClose`, `userId`

**Fields:** Current password, new password, confirm new password.

**API:** PUT `/v1/users/change-password` with `{ currentPassword, newPassword }`

---

### `ResetPassword.jsx` (`/src/` root — legacy)

**Note:** There is a separate `ResetPassword.jsx` in the src root. This appears to be an older version. The active one used by the router is in `/src/pages/ResetPassword.jsx`.

---

## 17. Utility, Services & Infrastructure Files

### `axiosInstance.jsx` (`/src/components/`)

**Role:** Primary authenticated HTTP client for the entire app. Wraps Axios with token injection, automatic caching, and cache invalidation on mutations.

**Environment Config:**

| Variable | Purpose |
|----------|---------|
| `VITE_API_BASE_URL` | Production API base URL |
| `VITE_USE_REAL_API` | `'true'` = hit real backend, else use mock |
| `import.meta.env.DEV` | If true + USE_REAL_API, uses `localhost:8080/api` |

**Request Interceptor:** Injects Bearer token. Sets Content-Type (deletes for FormData). Checks cache for GET requests.

**Response Interceptor:** Caches successful GET responses. On mutation: invalidates related cache entries. On 401: clears token + cache → redirects to `/login`.

**Exports:** `default axiosInstance`, `apiCall(config)` (cache-aware wrapper), `invalidateCache(type, id)`, `invalidateCacheType(type)`, `logoutUser()`

---

### `buildUrl.js` (`/src/utils/`)

**Role:** Centralized URL builder handling Cloudflare R2 private-to-public URL rewriting and safe encoding.

**Public CDN Base:** `https://pub-fdce5bcbb7b14f3ead9299d58be5fbe6.r2.dev`

**Logic:**
1. Private R2 URLs (`r2.cloudflarestorage.com`) → rewritten to public CDN path
2. Full URLs (`http...`) → safe-encoded and passed through
3. Relative paths → prepended with API base URL

**Safe encoding:** Decodes first (prevents double-encoding `%20` → `%2520`), then re-encodes.

**Exports:** `buildUrl` (named + default)

---

### `playTracker.js` (`/src/utils/`)

**Role:** Centralized play-tracking utility with 30-second delay (Spotify-standard).

**Exports:**
- `schedulePlayTracking(songId, userId)` — starts a 30-second timer. If called again before it fires (user skips), the previous timer is cancelled.
- `cancelPlayTracking()` — cancels any pending timer (call on skip/unmount)
- `getCurrentTrackingId()` — returns songId being tracked (debug)

**API call:** POST `/v1/media/song/{songId}/play?userId={userId}` after 30 seconds. Silent failure — never interrupts UX.

---

### `idMappings.js` (`/src/utils/`)

**Role:** Single source of truth mapping human-readable string keys to backend UUIDs.

**Exports:** `GENRE_IDS`, `JURISDICTION_IDS`, `INTERVAL_IDS` (string→UUID), `GENRE_NAMES`, `JURISDICTION_NAMES`, `INTERVAL_NAMES` (UUID→string reverse), `getGenreId()`, `getJurisdictionId()`, `getIntervalId()` (safe lookup with console.warn on miss).

**Current mappings:** rap/hip-hop → `...0101`, rock → `...0102`, pop → `...0103`, uptown-harlem → `52740de0-...`, downtown-harlem → `4b09eaa2-...`, harlem → `1cf6ceb1-...`, daily through midterm → `...0201` through `...0206`.

**Note:** `Hip-Hip` key (capital H, typo) maps to the same rap UUID as `hip-hop`. Should be cleaned up.

---

### `useActivityTracker.js` (`/src/hooks/`)

**Role:** Custom hook that fires a page view tracking event on every route change.

**Logic:** Watches `location.pathname` via `useLocation()`. On change, if token exists, fires POST `/v1/activity/track` with `{ activityType: 'page_view', page: pathname }`. Fire-and-forget (errors silently caught).

**Used by:** `AppLayout` in `App.jsx`.

---

### `cacheService.jsx` (`/src/services/`)

**Role:** Two-layer (memory + localStorage) caching service with TTL expiry. Used exclusively by `axiosInstance`.

**TTL by type:** `song` 30min, `artist` 10min, `user` 5min, `trending` 3min, `playlists` 2min, `feed` 1min.

**Public API:** `get()`, `set()`, `invalidate()`, `invalidateType()`, `clearAll()`, `getStats()`

---

### `api.js` (`/src/services/`)

**Role:** Legacy Axios instance. Predates `axiosInstance`. Only used by `Register.jsx`.

**Refactor Flag:** Delete alongside `Register.jsx`.

---

### `IntervalDatePicker.jsx`

**Role:** Reusable custom date picker that adapts UI based on interval prop. Handles 6 modes: daily (native input), weekly (calendar grid), monthly (month grid), quarterly (Q1-Q4 buttons), midterm (H1/H2), annual (year grid).

**Used by:** `MilestonesPage.jsx`

---

## 18. Static Data Files

### `Usstatesandmetros.js` (`/src/data/`)

**Role:** Static dataset of all 50 US states plus DC with their metro areas. Used by `WaitlistPage.jsx` for cascading state→metro dropdowns.

**Format:** `{ stateCode: { name: 'State Name', metros: ['Metro1', 'Metro2', ...] } }`

---

## 19. API Endpoint Reference

### Auth
| Method | Endpoint | Used By |
|--------|----------|---------|
| POST | `/auth/login` | AuthContext |
| POST | `/auth/forgot-password` | ForgotPasswordWizard |
| POST | `/auth/reset-password` | ResetPassword (pages) |
| DELETE | `/v1/users/me` | DeleteAccountWizard |

### Users & Profiles
| Method | Endpoint | Used By |
|--------|----------|---------|
| GET | `/v1/users/profile/{id}` | AuthContext, Feed, ArtistDashboard, Profile |
| PUT | `/v1/users/profile/{id}` | ArtistDashboard (all links in one save), theme |
| PUT | `/v1/users/profile/{id}/bio` | EditProfileWizard |
| PATCH | `/v1/users/profile` | EditProfileWizard (photo) |
| PUT | `/v1/users/change-password` | ChangePasswordWizard |
| GET | `/v1/users/artists/active` | CreateAccountWizard |
| GET | `/v1/users/{id}/default-song` | ArtistPage, VoteAwards, JurisdictionPage |
| PATCH | `/v1/users/default-song` | ChangeDefaultSongWizard |
| GET | `/v1/users/validate-referral/{code}` | CreateAccountWizard, WaitlistPage |
| GET | `/v1/users/referral-code/{userId}` | ReferralCodeCard |
| POST | `/v1/users/register` | CreateAccountWizard |
| POST/DELETE | `/v1/users/{id}/follow` | ArtistPage |
| GET | `/v1/users/{id}/is-following` | ArtistPage |
| GET | `/v1/users/artist/top` | Feed |

### Media
| Method | Endpoint | Used By |
|--------|----------|---------|
| GET | `/v1/media/song/{id}` | SongPage, Player |
| POST | `/v1/media/song` | UploadWizard |
| PATCH | `/v1/media/song/{id}` | EditSongWizard, LyricsWizard |
| DELETE | `/v1/media/song/{id}` | ArtistDashboard |
| POST | `/v1/media/song/{id}/play` | playTracker.js |
| GET | `/v1/media/song/{id}/is-liked` | Player |
| POST/DELETE | `/v1/media/song/{id}/like` | Player |
| POST/DELETE | `/v1/media/song/{id}/motion` | UploadWizard, EditSongWizard (motion cover) |
| GET | `/v1/media/songs/analysis?ids=` | songAnalysis.js (also carries `motionUrl`) |
| GET | `/v1/media/songs/artist/{id}` | ArtistDashboard, ArtistPage |
| GET | `/v1/media/trending/today` | Feed |
| GET | `/v1/media/trending` | Feed |
| GET | `/v1/media/new` | Feed |

### Search
| Method | Endpoint | Used By |
|--------|----------|---------|
| GET | `/v1/search?q=&type=&limit=&offset=` | SearchResultsPage |
| GET | `/v1/search/suggestions?q=&limit=` | SearchBar, SearchResultsPage (fallback) |
| GET | `/v1/search/trending?limit=` | SearchBar |

### Comments
| Method | Endpoint | Used By |
|--------|----------|---------|
| GET | `/v1/comments/song/{songId}` | CommentSection |
| POST | `/v1/comments` | CommentSection |
| DELETE | `/v1/comments/{id}` | CommentSection |
| GET | `/v1/comments/song/{songId}/count` | CommentSection |
| GET | `/v1/comments/song/{songId}/user-count` | CommentSection |

### Voting & Awards
| Method | Endpoint | Used By |
|--------|----------|---------|
| POST | `/v1/vote/submit` | VotingWizard |
| GET | `/v1/vote/nominees` | VoteAwards |
| GET | `/v1/vote/leaderboards` | LeaderboardsPage, WinnersNotification, LastWonNotification |
| GET | `/v1/vote/history` | VoteHistorySection (dashboard Settings), Profile |
| GET | `/v1/awards/leaderboards` | Feed |
| GET | `/v1/awards/past` | MilestonesPage, LastWonNotification |
| GET | `/v1/awards/artist/{id}` | ArtistDashboard |

### Jurisdictions
| Method | Endpoint | Used By |
|--------|----------|---------|
| GET | `/v1/jurisdictions/{id}/breadcrumb` | VotingWizard |
| GET | `/v1/jurisdictions/byName/{name}` | JurisdictionPage |
| GET | `/v1/jurisdictions/{id}/tops` | JurisdictionPage |

### Playlists
| Method | Endpoint | Used By |
|--------|----------|---------|
| GET | `/v1/playlists/mine` | PlayerContext |
| GET | `/v1/playlists/following` | PlayerContext |
| GET | `/v1/playlists/{id}` | PlayerContext (loadPlaylistDetails) → PlaylistPage |
| POST | `/v1/playlists/{id}/cover` | PlaylistPage |
| GET | `/v1/playlists/{id}/activity` | PlaylistPage (community Activity tab) |
| GET | `/v1/playlists/{id}/pending` | PlaylistPage (community Suggestions tab) |
| POST | `/v1/playlists` | PlayerContext (createPlaylist) |
| PUT | `/v1/playlists/{id}` | PlayerContext (updatePlaylist) |
| DELETE | `/v1/playlists/{id}` | PlayerContext (deletePlaylist) |
| POST | `/v1/playlists/{id}/tracks` | PlayerContext (addToPlaylist) |
| DELETE | `/v1/playlists/{id}/tracks/{itemId}` | PlayerContext (removeFromPlaylist) |
| PUT | `/v1/playlists/{id}/reorder` | PlayerContext (reorderPlaylist) |
| POST | `/v1/playlists/{id}/follow` | PlayerContext (followPlaylist) |
| DELETE | `/v1/playlists/{id}/follow` | PlayerContext (unfollowPlaylist) |
| POST | `/v1/playlists/{id}/suggestions` | PlayerContext (suggestSong) |
| POST | `/v1/playlists/{id}/suggestions/{suggId}/vote` | PlayerContext (voteOnSuggestion) |
| POST | `/v1/playlists/{id}/block` | PlayerContext (blockSong) |
| DELETE | `/v1/playlists/{id}/block/{songId}` | PlayerContext (unblockSong) |

### Earnings
Identity is derived from the JWT server-side — these endpoints take no `userId`
path parameter, so a client cannot request another user's financials.

| Method | Endpoint | Used By |
|--------|----------|---------|
| GET | `/v1/earnings/my-summary` | Earnings |
| GET | `/v1/earnings/my-referrals` | Earnings |
| GET | `/v1/earnings/my-history?days=30` | Earnings |
| GET | `/v1/stripe/status` | Earnings |
| POST | `/v1/stripe/onboard` | Earnings |
| GET | `/v1/stripe/payouts` | Earnings |
| POST | `/v1/stripe/payout` | Earnings, CashoutPanel |
| GET | `/v1/stripe/dashboard-link` | Earnings |

### Supporters & Followers
| Method | Endpoint | Used By |
|--------|----------|---------|
| GET | `/v1/supporters/count` | ArtistDashboard |
| GET | `/v1/followers/count` | ArtistDashboard |

### Activity Tracking
| Method | Endpoint | Used By |
|--------|----------|---------|
| POST | `/v1/activity/track` | useActivityTracker |

### Admin
| Method | Endpoint | Used By |
|--------|----------|---------|
| GET | `/v1/admin/analytics/overview` | AdminDashboard |
| GET | `/v1/admin/analytics/dau` | AdminDashboard |
| GET | `/v1/admin/analytics/waitlist` | AdminDashboard |
| GET | `/v1/admin/cron/status` | CronStatusPanel |
| GET | `/v1/admin/cron/history/{jobName}` | CronStatusPanel |
| GET | `/v1/admin/roles` | AuthContext, RoleManagement |
| POST/DELETE | `/v1/admin/roles` | RoleManagement |
| GET | `/v1/admin/audit` | AuditLog |
| GET/POST/PUT/DELETE | `/v1/admin/playlists` | AdminPlaylistPage |
| POST | `/v1/admin/playlists/{id}/tracks` | AdminPlaylistPage |
| POST | `/v1/admin/playlists/{id}/cover` | AdminPlaylistPage |
| GET/POST | `/v1/admin/referral-codes` | CodesAdmin |
| PATCH | `/v1/admin/referral-codes/{code}` | CodesAdmin |
| GET | `/v1/admin/referral-codes/report` | CodesAdmin |
| GET | `/v1/admin/team/members`, PATCH `/v1/admin/team/members/{userId}` | TeamAdmin |
| GET/POST | `/v1/admin/team/meetups` | TeamAdmin |
| GET/PATCH | `/v1/admin/team/meetups/{id}` | TeamAdmin |
| POST | `/v1/admin/team/meetups/{id}/invite` | TeamAdmin |
| PATCH | `/v1/admin/team/meetups/{id}/attendance` | TeamAdmin |
| GET | `/v1/admin/announcements?date=` | AnnouncementsAdmin |

### Street team and winner cards (public)
| Method | Endpoint | Used By |
|--------|----------|---------|
| GET | `/v1/team/info` | TeamJoin |
| POST | `/v1/team/join` | TeamJoin |
| POST | `/v1/team/confirm` | TeamHome |
| GET | `/v1/team/me?t=` | TeamHome |
| POST | `/v1/team/reply` | TeamHome |
| POST | `/v1/team/emails` | TeamHome |
| GET | `/v1/awards/{awardId}/card` | AwardPage |

---

## 20. Known Issues & Refactor Flags

### Resolved from Previous Documentation

| Previous Issue | Status |
|----------------|--------|
| Missing routes for `/privacy`, `/terms`, `/cookie`, `/report` | ✅ Resolved — all routes present in App.jsx |
| Guest login state: Header shows only "Logout" when user is null | ✅ Resolved — guest mode now uses AuthGateSheet instead of hard redirects |
| Hardcoded referral bypass `UNIS-LAUNCH-2024` | ✅ Confirmed present — intentional launch fallback in `validateReferralCode` catch (endpoint-down path). Remove post-launch. |
| `PrivateRoute` only checks token existence, not validity | ✅ Resolved — now uses `authLoaded` from AuthContext, no longer checks token directly |
| Play tracking fires immediately on click | ✅ Resolved — `playTracker.js` implements 30-second delay |
| `buildUrl` was inline in multiple files | ✅ Resolved — extracted to `/src/utils/buildUrl.js` |

### Remaining Issues

| Flag | Component | Issue |
|------|-----------|-------|
| Hardcoded UUIDs | `UploadWizard`, `Feed` | Fallback genre/jurisdiction UUIDs are hardcoded. Brittle if DB IDs change. |
| Hardcoded geofence | `CreateAccountWizard` | Harlem boundary coordinates in frontend. Needs backend handling for scale. |
| Nominatim rate limits | `CreateAccountWizard` | Public OSM API will get blocked at scale. Needs paid geocoding service. |
| `Hip-Hip` typo | `idMappings.js` | Uppercase typo key maps to rap UUID. Should clean up. |
| Unicode reversal | `DeleteAccountWizard` | Username reversal breaks on emoji. Restrict usernames to alphanumeric on sign-up. |
| Logout inconsistency | `AuthContext` vs `DeleteAccountWizard` | Auth uses hard redirect (`window.location.href`), Delete may use client routing. Standardize. |
| Dashboard API load | `ArtistDashboard` | 6+ requests on load. Consider a single `/dashboard-summary` endpoint. |
| Legacy `ResetPassword.jsx` | `/src/` root | Duplicate of `/src/pages/ResetPassword.jsx`. Verify which is active and delete the other. |
| DMCA backend | `ReportInfringement.jsx` | Frontend complete but submission only logs to console. Needs backend POST endpoint. |

---

## 21. Dead / Deprecated Files

| File | Status | Notes |
|------|--------|-------|
| `explorefind.jsx` + `.scss` | Deprecated prototype | Hardcoded dummy data, no API. Superseded by `FindPage.jsx`. |
| `onboarding.jsx` + `.scss` | Deprecated prototype | Placeholder step UI. Superseded by `CreateAccountWizard.jsx`. |
| `mapDemo.jsx` + `.scss` | Deprecated prototype | `react-simple-maps` with dummy data. Superseded by `FindPage.jsx`. |
| `Register.jsx` (`/src/pages/`) | Deprecated stub | Plain form, no styling. Superseded by `CreateAccountWizard.jsx`. |
| `api.js` (`/src/services/`) | Legacy stub | Only used by `Register.jsx`. Delete together. |
| `ResetPassword.jsx` (`/src/` root) | Likely superseded | `/src/pages/ResetPassword.jsx` is the one wired to the router. Verify and delete. |

---

## 22. Complete File Index

### Source Root (`/src/`)

| File | Size | Purpose |
|------|------|---------|
| `App.jsx` | 6.0K | Application root, routing, providers |
| `App.scss` | 1.0K | App-level styles |
| `AdminRoute.jsx` | 1.0K | Three-tier admin route guard |
| `AuthGateSheet.jsx` | 6.0K | Guest feature-gating bottom sheet |
| `CashoutPanel.jsx` | 23K | Stripe Connect payout UI |
| `DownloadModal.jsx` | 15K | Song download flow (free/paid) |
| `LastWonNotification.jsx` | 15K | Animated award notification |
| `QueuePanel.jsx` | 28K | Queue panel: drag reorder, playlist groups, inline confirms |
| `ReferralCodeCard.jsx` | 4.0K | Referral code display + copy |
| `ResetPassword.jsx` | 5.5K | Legacy reset password (verify if active) |
| `ThemePicker.jsx` | 4.5K | 7-theme color selector |
| `UnisPauseButton.jsx` | 1.5K | Custom SVG pause icon |
| `UnisPlayButton.jsx` | 1.0K | Custom SVG play icon |
| `WaitlistPage.jsx` | 20K | National pre-registration form |
| `artistCard.jsx` | 7.5K | Animated artist card component |
| `artistDashboard.jsx` | 38K | Artist management interface |
| `artistpage.jsx` | 18K | Public artist portfolio |
| `changeDefaultSongWizard.jsx` | 5.0K | Set featured song |
| `changePasswordWizard.jsx` | 6.5K | Change password wizard |
| `commentSection.jsx` | 15K | Threaded comment system |
| `cookiePolicy.jsx` | 10K | Cookie policy legal page |
| `createAccountWizard.jsx` | 84K | Multi-step registration wizard (dead illustration code removed) |
| `deleteAccountWizard.jsx` | 5.5K | Account deletion wizard |
| `deleteSongModal.jsx` | 1.5K | Song deletion confirmation |
| `earnings.jsx` | 25K | Full earnings dashboard |
| `editProfileWizard.jsx` | 6.0K | Profile edit wizard |
| `editSongWizard.jsx` | 10K | Song edit wizard |
| `feed.jsx` | 23K | Main feed / landing page |
| `findpage.jsx` | 31K | Geographic discovery (Leaflet) |
| `footer.jsx` | 1.0K | Footer with legal links |
| `forgotPasswordWizard.jsx` | 4.5K | Forgot password flow |
| `header.jsx` | 7.5K | Top navigation bar |
| `intervalDatePicker.jsx` | 14K | Multi-mode date picker |
| `jurisdictionPage.jsx` | 17K | Jurisdiction-specific feed |
| `layout.jsx` | 512B | Page wrapper |
| `leaderboardsPage.jsx` | 12K | Filterable leaderboard |
| `lyricsWizard.jsx` | 2.5K | Lyrics editor |
| `main.jsx` | 512B | Entry point |
| `milestonesPage.jsx` | 17K | Historical award archive |
| `player.jsx` | 21K | Global media player |
| `playlistManager.jsx` | 23K | Playlist library modal (opens /playlist/:id) |
| `playlistPage.jsx` | 43K | Playlist page — /playlist/:playlistId |
| `playlistWizard.jsx` | 13K | Add-to-playlist / suggest-to-community from the player |
| `privacyPolicy.jsx` | 19K | Privacy policy legal page |
| `profile.jsx` | 13K | Listener profile page |
| `reportInfringement.jsx` | 14K | DMCA takedown form |
| `sidebar.jsx` | 4.5K | Primary navigation |
| `songNotification.jsx` | 1.5K | Track change toast |
| `songPage.jsx` | 19K | Song detail page |
| `termsOfService.jsx` | 40K | Terms of Service legal page |
| `theme.scss` | 4.0K | CSS variable theme definitions |
| `uploadWizard.jsx` | 22K | Song/video upload wizard |
| `voteHistoryModal.jsx` | 6.0K | Vote history modal |
| `voteawards.jsx` | 16K | Voting ballot page |
| `votingWizard.jsx` | 21K | Multi-step voting wizard |
| `winnersNotification.jsx` | 7.0K | Daily login notification |

### Subdirectories

| Directory | Files | Purpose |
|-----------|-------|---------|
| `admin/` | 10 files | Admin dashboard, moderation, analytics, roles, audit, playlists |
| `assets/` | Media | Images, videos, audio samples, logos |
| `components/` | 3 files | `PrivateRoute.jsx`, `SearchBar.jsx`, `axiosInstance.jsx` |
| `context/` | 2 files | `AuthContext.jsx`, `playercontext.jsx` |
| `data/` | 1 file | `Usstatesandmetros.js` |
| `hooks/` | 1 file | `useActivityTracker.js` |
| `pages/` | 4 files | `Login.jsx`, `Register.jsx` (deprecated), `ResetPassword.jsx`, `SearchResultsPage.jsx` |
| `services/` | 2 files | `api.js` (deprecated), `cacheService.jsx` |
| `utils/` | 3 files | `buildUrl.js`, `idMappings.js`, `playTracker.js` |