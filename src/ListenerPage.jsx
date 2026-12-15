import React, { useState, useEffect, useCallback, useContext, useRef } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { buildUrl } from "./utils/buildUrl";
import { apiCall } from "./components/axiosInstance";
import { useAuth } from "./context/AuthContext";
import { useFeedback, errorMessage } from "./context/FeedbackContext";
import { PlayerContext } from "./context/playercontext"; // requestPlay only; the Player counts plays
import useArtworkPalette from "./hooks/useArtworkPalette";
import { isVisitor, visitorPlace } from "./utils/visitor";
import { openShareSheet } from "./utils/shareCode";
import Layout from "./layout";
import ProfilePhotos from "./ProfilePhotos"; // photo grid + viewer; who sees them is decided server-side
import MessageButton from "./MessageButton";
import "./ListenerPage.scss";
import { nameOf } from './utils/displayName';

// ─────────────────────────────────────────────────────────────────────────────
// LISTENER PROFILE — Scout, Sketch, Ship (Dec 2026, canvas "Unis listener
// profile"). /user/:userId. Artists are sent to their artist page.
//
// Only real things, and a section with nothing in it is left out:
//   Hero        photo ringed in the level's colour, place, name, bio, counts;
//               Follow (reads whether you already follow), Message, Share, ⋯
//   Backing     the artist they back, with play
//   Top four    four songs they pin (from any song's ⋯ menu). They can hide
//               it here or in Settings › Privacy; hidden = only they see it.
//   Called it   songs they were a First fan on that went on to win
//   Playlists   their public playlists
//   Votes       only when "Show vote history" is on (always, to the owner)
//   Photos, About
// On your own profile a bar says this is how others see it, and short steps
// offer what's still missing.
//
// Data: GET /v1/users/profile/{id} (the person) and
//       GET /v1/users/{id}/listener-profile (everything else, one call).
// ─────────────────────────────────────────────────────────────────────────────

const TOP_FOUR = 4;
const VOTES_SHOWN = 5;

const LEVELS = ["silver", "gold", "platinum", "diamond"];

const INTERVAL_WORD = {
  daily: "day", weekly: "week", monthly: "month",
  quarterly: "quarter", midterm: "midterm", annual: "year",
};
const periodWord = (name) => INTERVAL_WORD[String(name || "").toLowerCase()] || null;

const fmtCount = (n) => {
  const v = Number(n) || 0;
  if (v >= 10000) return `${Math.round(v / 1000)}K`;
  if (v >= 1000) return `${(v / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return v.toLocaleString("en-US");
};

const plural = (n, one, many) => `${fmtCount(n)} ${n === 1 ? one : many}`;

const monthYear = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
};

// "2026-12-02" → "Today" / "Yesterday" / "Dec 2"
const shortDay = (ymd) => {
  if (!ymd || ymd === "null") return "";
  const [y, m, d] = String(ymd).split("-").map(Number);
  if (!y || !m || !d) return "";
  const day = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today - day) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return day.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(y !== today.getFullYear() ? { year: "numeric" } : {}) });
};

// ── icons ───────────────────────────────────────────────────────────────────

const Svg = ({ size = 18, children, fill = "none" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={fill === "none" ? "currentColor" : "none"}
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{children}</svg>
);
const PlayIcon = () => <Svg size={16} fill="currentColor"><path d="M8 5.5v13l11-6.5z" /></Svg>;
const ShareIcon = () => <Svg><path d="M12 3v12M7 8l5-5 5 5M5 14v5h14v-5" /></Svg>;
const MoreIcon = () => <Svg fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></Svg>;
const EyeIcon = () => <Svg size={16}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></Svg>;
const CrownIcon = () => <Svg size={11} fill="currentColor"><path d="M3 7l4 4 5-7 5 7 4-4-2 12H5L3 7z" /></Svg>;
const CloseIcon = () => <Svg size={14}><path d="M6 6l12 12M18 6L6 18" /></Svg>;
const LeftIcon = () => <Svg size={14}><path d="M15 6l-6 6 6 6" /></Svg>;
const RightIcon = () => <Svg size={14}><path d="M9 6l6 6-6 6" /></Svg>;
const PinIcon = () => <Svg size={18}><path d="M9 4h6l-1 5 3 3H7l3-3z" /><path d="M12 12v8" /></Svg>;
const Chevron = () => <Svg size={16}><path d="M9 6l6 6-6 6" /></Svg>;
const PersonIcon = () => <Svg size={24}><circle cx="12" cy="8" r="4" /><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" /></Svg>;

const SOCIAL_ICONS = {
  Instagram: <Svg><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /></Svg>,
  X: <Svg size={15} fill="currentColor"><path d="M18 2h3l-7 8 8 12h-6l-5-7-5 7H0l8-9L0 2h6l4 6 5-6z" /></Svg>,
  TikTok: <Svg><path d="M14 3v10.5a3.5 3.5 0 1 1-3-3.46M14 5.5A4.5 4.5 0 0 0 19 9" /></Svg>,
  YouTube: <Svg><rect x="2.5" y="5" width="19" height="14" rx="4" /><path d="M10 9.5v5l4.5-2.5z" fill="currentColor" stroke="none" /></Svg>,
};

// ── pieces ──────────────────────────────────────────────────────────────────

const Cover = ({ src, label, round = false, className = "" }) => {
  const [broken, setBroken] = useState(false);
  const url = buildUrl(src);
  if (!url || broken) {
    return <span className={`lp-cover lp-cover--none${round ? " is-round" : ""} ${className}`} aria-hidden="true">{(label || "?").trim().charAt(0).toUpperCase()}</span>;
  }
  return <img className={`lp-cover${round ? " is-round" : ""} ${className}`} src={url} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />;
};

const Mosaic = ({ playlist }) => {
  const cover = playlist.coverImageUrl;
  if (cover) return <Cover src={cover} label={playlist.name} />;
  const tiles = (playlist.firstFourArtworks || []).map(buildUrl).filter(Boolean);
  if (tiles.length < 2) return <Cover src={tiles[0]} label={playlist.name} />;
  return (
    <span className="lp-cover lp-mosaic" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (tiles[i] ? <img key={i} src={tiles[i]} alt="" loading="lazy" decoding="async" /> : <span key={i} />))}
    </span>
  );
};

const Section = ({ title, aside, className = "", children, id }) => (
  <section className={`lp-sec ${className}`} aria-labelledby={id}>
    <div className="lp-sec__head">
      <h2 className="lp-h2" id={id}>{title}</h2>
      {aside}
    </div>
    {children}
  </section>
);

// ── page ────────────────────────────────────────────────────────────────────

const ListenerPage = () => {
  const { userId } = useParams();
  const navigate = useNavigate();
  const feedback = useFeedback();
  const { user: authUser, isGuest } = useAuth();
  const { requestPlay } = useContext(PlayerContext) || {};

  const [user, setUser] = useState(null);
  const [data, setData] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready | missing | error
  const [following, setFollowing] = useState(false);
  const [followers, setFollowers] = useState(0);
  const [four, setFour] = useState([]);
  const [fourShown, setFourShown] = useState(true);
  const [editingFour, setEditingFour] = useState(false);
  const [savingFour, setSavingFour] = useState(false);
  const [allVotes, setAllVotes] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const moreRef = useRef(null);

  const isSelf = Boolean(authUser?.userId && String(authUser.userId) === String(userId));

  // ── Load ──────────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setEditingFour(false);
    setAllVotes(false);
    (async () => {
      try {
        const profRes = await apiCall({ url: `/v1/users/profile/${userId}`, useCache: false });
        if (cancelled) return;
        const u = profRes.data || {};
        if (u.role === "artist") { navigate(`/artist/${userId}`, { replace: true }); return; }
        const lpRes = await apiCall({ url: `/v1/users/${userId}/listener-profile`, useCache: false });
        if (cancelled) return;
        const d = lpRes.data || {};
        setUser(u);
        setData(d);
        setFollowing(Boolean(d.isFollowing));
        setFollowers(Number(d.followers) || 0);
        setFour(d.topFour?.songs || []);
        setFourShown(d.topFour ? d.topFour.shown !== false : false);
        setStatus("ready");
      } catch (err) {
        if (cancelled) return;
        console.error("[ListenerPage] load failed:", err?.message || err);
        setStatus(err?.response?.status === 404 ? "missing" : "error");
      }
    })();
    return () => { cancelled = true; };
  }, [userId, navigate, reload]);

  const photo = buildUrl(user?.photoUrl);
  const palette = useArtworkPalette(photo);

  // ⋯ menu: outside click and Escape close it.
  useEffect(() => {
    if (!moreOpen) return undefined;
    const onDown = (e) => { if (moreRef.current && !moreRef.current.contains(e.target)) setMoreOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setMoreOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);

  const name = user?.username || "this listener";

  // ── Actions ───────────────────────────────────────────────────────────
  const toggleFollow = useCallback(async () => {
    if (isGuest || !authUser) { navigate("/login"); return; }
    const next = !following;
    setFollowing(next);
    setFollowers((n) => Math.max(0, n + (next ? 1 : -1)));
    try {
      await apiCall({ method: next ? "post" : "delete", url: `/v1/users/${userId}/follow` });
      feedback.success(next ? `Following ${name}` : `Unfollowed ${name}`, { id: "listener-follow" });
    } catch (err) {
      setFollowing(!next);
      setFollowers((n) => Math.max(0, n + (next ? -1 : 1)));
      feedback.error(errorMessage(err, next ? `Couldn't follow ${name}. Try again.` : `Couldn't unfollow ${name}. Try again.`));
    }
  }, [isGuest, authUser, following, userId, name, feedback, navigate]);

  const share = () => {
    setMoreOpen(false);
    openShareSheet({
      kind: "user",
      id: userId,
      title: name,
      subtitle: user?.jurisdiction?.name || visitorPlace(user) || "Listener on Unis",
      artUrl: photo || null,
      round: true,
    });
  };

  const copyLink = async () => {
    setMoreOpen(false);
    const url = `${window.location.origin}/user/${userId}`;
    try {
      await navigator.clipboard.writeText(url);
      feedback.success("Link copied");
    } catch {
      feedback.info(`Copy this link: ${url}`);
    }
  };

  const block = async () => {
    setMoreOpen(false);
    if (isGuest || !authUser) { navigate("/login"); return; }
    const ok = await feedback.confirm({
      title: `Block ${name}?`,
      message: "They won't be able to message you. You can unblock them in your message settings.",
      confirmLabel: "Block",
      danger: true,
    });
    if (!ok) return;
    try {
      await apiCall({ method: "post", url: `/v1/users/${userId}/block` });
      feedback.success(`${name} is blocked — they can't message you`);
    } catch (err) {
      feedback.error(errorMessage(err, `Couldn't block ${name}. Try again.`));
    }
  };

  const playBacked = async () => {
    const a = data?.supporting;
    if (!a) return;
    try {
      const res = await apiCall({ method: "get", url: `/v1/users/${a.userId}/default-song` });
      const s = res.data || {};
      const url = buildUrl(s.fileUrl);
      if (!url) throw new Error("no song");
      const art = buildUrl(s.artworkUrl) || buildUrl(a.photoUrl);
      requestPlay?.({
        type: "song", id: s.songId, songId: s.songId, url, fileUrl: url,
        title: s.title, artist: nameOf(a), artistId: a.userId,
        artwork: art, artworkUrl: art, source: "listener-profile",
      });
    } catch (err) {
      console.error("[ListenerPage] backed artist play failed:", err?.message || err);
      feedback.error(`${nameOf(a)} has nothing to play right now.`);
    }
  };

  // Top four: the whole list is saved in order after each change.
  const saveFour = async (next, message) => {
    const prev = four;
    setFour(next);
    setSavingFour(true);
    try {
      const res = await apiCall({ method: "put", url: "/v1/users/me/top-four", data: { songIds: next.map((s) => s.songId) } });
      if (Array.isArray(res.data?.songs)) setFour(res.data.songs);
      if (message) feedback.success(message, { id: "top-four" });
    } catch (err) {
      setFour(prev);
      feedback.error(errorMessage(err, "Your top four didn't save. Try again."), { id: "top-four" });
    } finally {
      setSavingFour(false);
    }
  };

  const removeFromFour = (i) => {
    const song = four[i];
    saveFour(four.filter((_, k) => k !== i), `Removed “${song.title}” from your top four`);
  };

  const moveInFour = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= four.length) return;
    const next = [...four];
    [next[i], next[j]] = [next[j], next[i]];
    saveFour(next);
  };

  const toggleFourShown = async () => {
    const next = !fourShown;
    setFourShown(next);
    try {
      await apiCall({ method: "patch", url: `/v1/users/${userId}/preferences`, data: { showTopFour: next } });
      feedback.success(next ? "Your top four is on your profile" : "Your top four is hidden. Only you can see it", { id: "top-four-shown" });
    } catch (err) {
      setFourShown(!next);
      feedback.error(errorMessage(err, "That didn't save. Try again."), { id: "top-four-shown" });
    }
  };

  // ── States ────────────────────────────────────────────────────────────
  if (status === "loading") {
    return (
      <Layout>
        <div className="lp lp--loading" aria-busy="true">
          <span className="lp-sr" role="status">Loading profile</span>
          <div className="lp-skel">
            <span className="lp-skel__ava" />
            <span className="lp-skel__line lp-skel__line--short" />
            <span className="lp-skel__line lp-skel__line--name" />
            <span className="lp-skel__line lp-skel__line--btn" />
            <div className="lp-skel__row"><span /><span /><span /><span /></div>
          </div>
        </div>
      </Layout>
    );
  }

  if (status !== "ready" || !user || !data) {
    return (
      <Layout>
        <div className="lp">
          <div className="lp-gone">
            <span className="lp-gone__icon"><PersonIcon /></span>
            <p className="lp-gone__title">{status === "missing" ? "This profile isn't here" : "This profile didn't load"}</p>
            <p className="lp-gone__sub">
              {status === "missing" ? "The account may have been deleted, or the link is wrong." : "Check your connection and try again."}
            </p>
            {status === "missing"
              ? <button type="button" className="lp-btn" onClick={() => navigate("/discover")}>Go to Discover</button>
              : <button type="button" className="lp-btn" onClick={() => setReload((n) => n + 1)}>Try again</button>}
          </div>
        </div>
      </Layout>
    );
  }

  // ── Ready ─────────────────────────────────────────────────────────────
  const level = LEVELS.includes(String(user.level || "").toLowerCase()) ? String(user.level).toLowerCase() : "silver";
  const visitor = isVisitor(user);
  const place = user.jurisdiction?.name || visitorPlace(user);
  const votesCast = Number(user.totalVotes) || 0;
  const since = monthYear(user.createdAt);
  const supporting = data.supporting;
  const calledIt = data.calledIt || [];
  const playlists = data.playlists || [];
  const votes = data.votes?.items || [];
  const votesShared = Boolean(data.votes?.shared);
  const showFour = data.topFour != null && (four.length > 0 || isSelf);
  const shownVotes = allVotes ? votes : votes.slice(0, VOTES_SHOWN);

  const socials = [
    user.instagramUrl && { label: "Instagram", url: user.instagramUrl },
    user.twitterUrl && { label: "X", url: user.twitterUrl },
    user.tiktokUrl && { label: "TikTok", url: user.tiktokUrl },
    user.youtubeUrl && { label: "YouTube", url: user.youtubeUrl },
  ].filter(Boolean);

  const aboutBits = [
    place,
    since && `On Unis since ${since}`,
    Number(user.score) > 0 && `${fmtCount(user.score)} points`,
  ].filter(Boolean);

  const nothingYet = !supporting && four.length === 0 && !calledIt.length && !playlists.length && !votes.length;

  const todo = isSelf ? [
    !supporting && { key: "back", label: "Back an artist", to: "/profile" },
    four.length === 0 && { key: "four", label: "Pin your top four", hint: "From any song's ⋯ menu" },
    playlists.length === 0 && { key: "playlist", label: "Make a public playlist", to: "/playlists" },
    (!user.bio || !photo) && { key: "bio", label: "Add a photo and bio", to: "/profile" },
  ].filter(Boolean) : [];

  const heroStyle = {
    "--lp-glow": palette.ready ? palette.glow : "var(--unis-primary, #163387)",
    "--lp-deep": palette.ready ? palette.deep : "#0c1018",
  };

  return (
    <Layout>
      <div className="lp">
        {/* ══════════ HERO ══════════ */}
        <header className="lp-hero" style={heroStyle}>
          {isSelf && (
            <p className="lp-selfbar">
              <EyeIcon />
              <span>This is how other people see your profile.</span>
            </p>
          )}

          <div className="lp-hero__main">
            <div className={`lp-ring lp-ring--${level}`}>
              <Cover src={user.photoUrl} label={name} round className="lp-ring__photo" />
              <span className={`lp-level lp-level--${level}`}>{level.toUpperCase()}</span>
            </div>

            <div className="lp-hero__id">
              <p className="lp-eyebrow">
                Listener{place && <><span className="lp-dot"> · </span><em>{place}</em></>}
                {visitor && <span className="lp-chip">Visitor</span>}
              </p>
              <h1 className="lp-name">{name}</h1>
              {user.bio && <p className="lp-bio">{user.bio}</p>}
              <p className="lp-counts">
                <b>{fmtCount(followers)}</b> {followers === 1 ? "follower" : "followers"}
                {" · "}<b>{fmtCount(data.following)}</b> following
                {!visitor && <>{" · "}<b>{fmtCount(votesCast)}</b> {votesCast === 1 ? "vote" : "votes"}</>}
              </p>
            </div>
          </div>

          <div className="lp-actions">
            {isSelf ? (
              <button type="button" className="lp-btn lp-btn--grow" onClick={() => navigate("/profile")}>Edit profile</button>
            ) : (
              <>
                <button
                  type="button"
                  className={`lp-btn lp-btn--grow${following ? "" : " lp-btn--solid"}`}
                  aria-pressed={following}
                  onClick={toggleFollow}
                >
                  {following ? "Following" : "Follow"}
                </button>
                <MessageButton
                  recipientId={userId}
                  recipientName={name}
                  recipientPhotoUrl={photo}
                  className="lp-btn lp-btn--grow lp-msg"
                />
              </>
            )}
            <button type="button" className="lp-btn lp-btn--icon" onClick={share} aria-label="Share profile"><ShareIcon /></button>
            {!isSelf && (
              <div className="lp-more" ref={moreRef}>
                <button
                  type="button"
                  className="lp-btn lp-btn--icon"
                  aria-label="More"
                  aria-haspopup="menu"
                  aria-expanded={moreOpen}
                  onClick={() => setMoreOpen((o) => !o)}
                >
                  <MoreIcon />
                </button>
                {moreOpen && (
                  <div className="lp-menu" role="menu">
                    <button type="button" role="menuitem" onClick={copyLink}>Copy link</button>
                    <button type="button" role="menuitem" className="is-danger" onClick={block}>Block {name}</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {/* ══════════ BODY ══════════ */}
        <div className="lp-cols">
          <div className="lp-main">
            {todo.length > 0 && (
              <Section title="Make it yours" id="lp-todo" className="lp-o-todo">
                <ul className="lp-todo">
                  {todo.map((t) => (
                    <li key={t.key}>
                      {t.to ? (
                        <Link className="lp-todo__row" to={t.to}>{t.label}<span className="lp-todo__go"><Chevron /></span></Link>
                      ) : (
                        <span className="lp-todo__row is-static">{t.label}<span className="lp-todo__hint">{t.hint}</span></span>
                      )}
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {showFour && (
              <Section
                title="Top four"
                id="lp-four"
                className="lp-o-four"
                aside={isSelf && four.length > 0 && (
                  <button type="button" className="lp-link" onClick={() => setEditingFour((e) => !e)} disabled={savingFour}>
                    {editingFour ? "Done" : "Edit"}
                  </button>
                )}
              >
                {isSelf && (
                  <div className="lp-four-show">
                    <span className="lp-four-show__text">
                      {fourShown ? "Everyone can see your top four." : "Hidden. Only you can see your top four."}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={fourShown}
                      aria-label="Show my top four on my profile"
                      className={`lp-switch${fourShown ? " is-on" : ""}`}
                      onClick={toggleFourShown}
                    >
                      <span />
                    </button>
                  </div>
                )}
                <ol className={`lp-four${isSelf && !fourShown ? " is-hidden" : ""}`}>
                  {four.map((s, i) => (
                    <li key={s.songId} className="lp-four__item">
                      <Link to={`/song/${s.songId}`} className="lp-four__open" aria-label={`${s.title} by ${s.artistName || "unknown artist"}`}>
                        <Cover src={s.artworkUrl} label={s.title} />
                        <span className="lp-four__title">{s.title}</span>
                        <span className="lp-four__artist">{s.artistName}</span>
                      </Link>
                      {editingFour && (
                        <span className="lp-four__tools">
                          <button type="button" onClick={() => moveInFour(i, -1)} disabled={i === 0 || savingFour} aria-label={`Move ${s.title} left`}><LeftIcon /></button>
                          <button type="button" onClick={() => removeFromFour(i)} disabled={savingFour} aria-label={`Remove ${s.title}`}><CloseIcon /></button>
                          <button type="button" onClick={() => moveInFour(i, 1)} disabled={i === four.length - 1 || savingFour} aria-label={`Move ${s.title} right`}><RightIcon /></button>
                        </span>
                      )}
                    </li>
                  ))}
                  {isSelf && Array.from({ length: TOP_FOUR - four.length }).map((_, i) => (
                    <li key={`empty-${i}`} className="lp-four__item">
                      <span className="lp-four__empty"><PinIcon /></span>
                      {i === 0 && <span className="lp-four__hint">Pin from any song's ⋯ menu</span>}
                    </li>
                  ))}
                </ol>
              </Section>
            )}

            {calledIt.length > 0 && (
              <Section
                title="Called it"
                id="lp-called"
                className="lp-o-called"
                aside={<span className="lp-meta">{plural(calledIt.length, "winner", "winners")}</span>}
              >
                <p className="lp-sub">Songs {isSelf ? "you were" : "they were"} a First fan on, before they won.</p>
                <div className="lp-shelf">
                  {calledIt.map((c) => {
                    const period = periodWord(c.win?.interval);
                    const note = [period ? `Won the ${period}` : "Won", c.win?.place].filter(Boolean).join(" · ");
                    return (
                      <Link key={c.songId} to={`/song/${c.songId}`} className="lp-card">
                        <span className="lp-card__art">
                          <Cover src={c.artworkUrl} label={c.title} />
                          <span className="lp-stamp"><CrownIcon />Called it</span>
                        </span>
                        <span className="lp-card__title">{c.title}</span>
                        <span className="lp-card__sub">{note}</span>
                      </Link>
                    );
                  })}
                </div>
              </Section>
            )}

            {playlists.length > 0 && (
              <Section title="Playlists" id="lp-playlists" className="lp-o-playlists">
                <div className="lp-shelf">
                  {playlists.map((p) => (
                    <Link key={p.playlistId} to={`/playlist/${p.playlistId}`} className="lp-card">
                      <span className="lp-card__art"><Mosaic playlist={p} /></span>
                      <span className="lp-card__title">{p.name}</span>
                      <span className="lp-card__sub">{plural(p.songCount || 0, "song", "songs")}</span>
                    </Link>
                  ))}
                </div>
              </Section>
            )}

            {votes.length > 0 && (
              <Section
                title="Votes"
                id="lp-votes"
                className="lp-o-votes"
                aside={votes.length > VOTES_SHOWN && (
                  <button type="button" className="lp-link" onClick={() => setAllVotes((a) => !a)}>{allVotes ? "Show less" : "Show all"}</button>
                )}
              >
                {isSelf && (
                  <p className="lp-sub">
                    {votesShared
                      ? "Everyone can see these. Change it in "
                      : "Only you can see these. Turn on Show vote history in "}
                    <Link to="/profile" className="lp-inline">Settings</Link>.
                  </p>
                )}
                <ul className="lp-votes">
                  {shownVotes.map((v) => {
                    const period = periodWord(v.interval);
                    const what = v.targetType === "artist" ? "Artist" : "Song";
                    const race = [period ? `${what} of the ${period}` : what, v.place].filter(Boolean).join(" · ");
                    return (
                      <li key={v.voteId}>
                        <Link to={`/${v.targetType === "artist" ? "artist" : "song"}/${v.targetId}`} className="lp-vote">
                          <Cover src={v.image} label={v.name} round={v.targetType === "artist"} className="lp-vote__art" />
                          <span className="lp-vote__text">
                            <span className="lp-vote__name">{v.name}</span>
                            <span className="lp-vote__race">{race}</span>
                          </span>
                          <span className="lp-vote__when">{shortDay(v.date)}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </Section>
            )}

            {!isSelf && nothingYet && (
              <p className="lp-quiet lp-o-empty">{name} is just getting started. Their playlists and the artist they back will show here.</p>
            )}
          </div>

          <aside className="lp-aside">
            {supporting && (
              <section className="lp-backing lp-o-backing" aria-label={`Backing ${nameOf(supporting)}`}>
                <Link to={`/artist/${supporting.userId}`} className="lp-backing__open">
                  <Cover src={supporting.photoUrl} label={nameOf(supporting)} round className="lp-backing__art" />
                  <span className="lp-backing__text">
                    <span className="lp-backing__eyebrow">Backing</span>
                    <span className="lp-backing__name">{nameOf(supporting)}</span>
                    {supporting.place && <span className="lp-backing__place">{supporting.place}</span>}
                  </span>
                </Link>
                <button type="button" className="lp-play" onClick={playBacked} aria-label={`Play ${nameOf(supporting)}`}><PlayIcon /></button>
              </section>
            )}

            <div className="lp-o-photos">
              <ProfilePhotos ownerId={userId} ownerName={name} ownerAvatar={photo} isSelf={isSelf} hideWhenEmpty />
            </div>

            {(aboutBits.length > 0 || socials.length > 0) && (
              <section className="lp-about lp-o-about" aria-labelledby="lp-about-h">
                <h2 className="lp-h2" id="lp-about-h">About</h2>
                {aboutBits.length > 0 && <p className="lp-about__line">{aboutBits.join(" · ")}</p>}
                {socials.length > 0 && (
                  <div className="lp-socials">
                    {socials.map((s) => (
                      <a key={s.label} className="lp-social" href={s.url} target="_blank" rel="noopener noreferrer" aria-label={s.label}>
                        {SOCIAL_ICONS[s.label]}
                      </a>
                    ))}
                  </div>
                )}
              </section>
            )}
          </aside>
        </div>
      </div>
    </Layout>
  );
};

export default ListenerPage;
