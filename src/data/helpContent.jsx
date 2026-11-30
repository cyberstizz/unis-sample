import React from 'react';
import {
  MIN_SONG_PRICE_CENTS, artistReceivesCents, formatCents,
} from '../utils/platformFee';

// ════════════════════════════════════════════════════════════════════════════
// HELP CENTER CONTENT
//
// One entry per Unis system. Sections are filled in as each system is audited
// against the live implementation, so a section marked `status: 'draft'` is
// deliberately not shown to users yet — it renders as "Coming soon" instead.
//
// Rules for editing this file:
//   1. Nothing here describes intended behaviour. Every sentence must be true
//      of the code that is actually deployed. If the code changes, this file
//      changes in the same PR.
//   2. Numbers that appear in more than one place (points, weights) live in
//      the exported constants below, never inline in prose, so the help page
//      and the app can never quote different figures.
//   3. Write from the listener's side of the screen. No entity names, no
//      endpoint names, no internal vocabulary.
// ════════════════════════════════════════════════════════════════════════════

// ── Shared figures ──────────────────────────────────────────────────────────
// These must match the backend. Cross-references are noted so a future change
// has one obvious checklist.
//
//   VOTE_POINTS                 → ScoreUpdateService.onVote (voter increment)
//   INTERVAL_WEIGHTS            → AwardService.VOTE_WEIGHTS
//   AWARD_PRIZE                 → AwardService.AWARD_POINTS
//   MESSAGE_REQUEST_DAILY_LIMIT → MessagingService.MAX_NEW_REQUESTS_PER_DAY
//   COMMENTS_PER_TRACK          → CommentService.MAX_COMMENTS_PER_USER_PER_SONG
//   COMMENT_MAX_LENGTH          → CommentService.MAX_COMMENT_LENGTH

export const VOTE_POINTS = 2;

// Engagement weights — AwardService.PLAY_WEIGHT / LIKE_WEIGHT.
// Plays and likes score directly toward an award now; they are not a
// no-votes fallback. Keep these in step with the backend constants.
export const ENGAGEMENT_WEIGHTS = { play: 1, like: 5 };

export const MESSAGE_REQUEST_DAILY_LIMIT = 15;

export const COMMENTS_PER_TRACK = 3;

export const COMMENT_MAX_LENGTH = 2000;

export const INTERVAL_WEIGHTS = [
  { key: 'daily', label: 'Daily', weight: 10, prize: 50, cadence: 'Every day', window: 'Midnight to midnight' },
  { key: 'weekly', label: 'Weekly', weight: 20, prize: 100, cadence: 'Every week', window: 'Monday through Sunday' },
  { key: 'monthly', label: 'Monthly', weight: 25, prize: 250, cadence: 'Every month', window: 'The 1st to the last day' },
  { key: 'quarterly', label: 'Quarterly', weight: 60, prize: 500, cadence: 'Every three months', window: 'Jan–Mar, Apr–Jun, Jul–Sep, Oct–Dec' },
  { key: 'midterm', label: 'Midterm', weight: 200, prize: 2500, cadence: 'Every six months', window: 'Jan–Jun, Jul–Dec' },
  { key: 'annual', label: 'Annual', weight: 250, prize: 5000, cadence: 'Every year', window: 'Jan 1 to Dec 31' },
];

// ── The interval ladder ─────────────────────────────────────────────────────
// Signature element of the voting section. It is not decoration: the bar
// length is the real award weight, so a reader can see at a glance why an
// annual vote is worth chasing and a daily vote is worth casting often.

const IntervalLadder = () => {
  const max = Math.max(...INTERVAL_WEIGHTS.map((i) => i.weight));
  return (
    <div className="help-ladder" role="table" aria-label="Vote weight by interval">
      <div className="help-ladder__head" role="row">
        <span role="columnheader">Interval</span>
        <span role="columnheader">You can vote</span>
        <span role="columnheader">Weight</span>
      </div>
      {INTERVAL_WEIGHTS.map((i) => (
        <div className="help-ladder__row" role="row" key={i.key}>
          <span className="help-ladder__name" role="cell">{i.label}</span>
          <span className="help-ladder__cadence" role="cell">{i.cadence}</span>
          <span className="help-ladder__bar" role="cell">
            <span
              className="help-ladder__fill"
              style={{ width: `${(i.weight / max) * 100}%` }}
            />
            <b>{i.weight}</b>
          </span>
        </div>
      ))}
    </div>
  );
};

// ── The jurisdiction ladder ─────────────────────────────────────────────────

const JurisdictionLadder = () => (
  <div className="help-juris">
    <div className="help-juris__row help-juris__row--site">
      <span className="help-juris__tier">Unis</span>
      <span className="help-juris__note">Everyone can vote here</span>
    </div>
    <div className="help-juris__row">
      <span className="help-juris__tier">State</span>
      <span className="help-juris__note">If your home is inside it</span>
    </div>
    <div className="help-juris__row">
      <span className="help-juris__tier">City / metro</span>
      <span className="help-juris__note">If your home is inside it</span>
    </div>
    <div className="help-juris__row help-juris__row--home">
      <span className="help-juris__tier">Your neighborhood</span>
      <span className="help-juris__note">Your home jurisdiction</span>
    </div>
  </div>
);

// ── The message lanes ───────────────────────────────────────────────────────
// Signature element of the messaging section, and the same trick as the
// interval ladder: it is not an illustration of the rule, it IS the rule. A
// reader should be able to place themselves in one of these five rows without
// reading the prose around it.
//
// Requires the .help-lanes block appended to helpPage.scss.

const LANE_ROWS = [
  { who: 'People you follow', lane: 'inbox', note: 'Straight to your messages' },
  { who: 'People who support you', lane: 'inbox', note: 'If you left that switch on' },
  { who: 'Anyone you messaged first', lane: 'inbox', note: 'Always, from then on' },
  { who: 'Everyone else', lane: 'requests', note: 'One message, waiting for you' },
  { who: 'People you blocked', lane: 'none', note: 'Cannot reach you at all' },
];

const MessageLanes = () => (
  <div className="help-lanes" role="table" aria-label="Where a message lands">
    <div className="help-lanes__head" role="row">
      <span role="columnheader">Who is writing</span>
      <span role="columnheader">Where it lands</span>
    </div>
    {LANE_ROWS.map((r) => (
      <div className={`help-lanes__row help-lanes__row--${r.lane}`} role="row" key={r.who}>
        <span className="help-lanes__who" role="cell">{r.who}</span>
        <span className="help-lanes__where" role="cell">
          <b>
            {r.lane === 'inbox' && 'Your inbox'}
            {r.lane === 'requests' && 'Requests'}
            {r.lane === 'none' && 'Nowhere'}
          </b>
          <span>{r.note}</span>
        </span>
      </div>
    ))}
  </div>
);

// ── The tiebreaker cascade ──────────────────────────────────────────────────
// Numbered deliberately: this genuinely is an ordered sequence, and the order
// is the whole rule. Each step is only reached if the one above it is tied.
// Step 1 is now the COMBINED total; step 2 is what keeps votes primary when
// two nominees arrive at the same number by different routes.

const CASCADE = [
  {
    n: 1,
    title: 'Total points',
    body: 'Vote points plus engagement points, added together. This is the number an award is decided on.',
  },
  {
    n: 2,
    title: 'Vote points',
    body: 'If two nominees finish level on total, the one who earned more of it from votes takes the award.',
  },
  {
    n: 3,
    title: 'Plays',
    body: 'How many times the song was played during the period. For an artist, every play across all of their songs.',
  },
  {
    n: 4,
    title: 'Likes',
    body: 'Likes received during the period.',
  },
  {
    n: 5,
    title: 'Score',
    body: 'Lifetime points on Unis — the number that sets your level.',
  },
  {
    n: 6,
    title: 'Seniority',
    body: 'Whoever has been on Unis longest wins. This step can never tie, so every award always has exactly one winner.',
  },
];

const TiebreakerCascade = () => (
  <ol className="help-cascade">
    {CASCADE.map((s) => (
      <li className="help-cascade__step" key={s.n}>
        <span className="help-cascade__n">{s.n}</span>
        <span className="help-cascade__body">
          <b>{s.title}</b>
          <span>{s.body}</span>
        </span>
      </li>
    ))}
  </ol>
);

const PrizeTable = () => (
  <div className="help-ladder" role="table" aria-label="Award periods and prizes">
    <div className="help-ladder__head help-ladder__head--wide" role="row">
      <span role="columnheader">Award</span>
      <span role="columnheader">Period</span>
      <span role="columnheader">Points</span>
    </div>
    {INTERVAL_WEIGHTS.map((i) => (
      <div className="help-ladder__row help-ladder__row--wide" role="row" key={i.key}>
        <span className="help-ladder__name" role="cell">{i.label}</span>
        <span className="help-ladder__cadence" role="cell">{i.window}</span>
        <span className="help-ladder__prize" role="cell">
          +{i.prize.toLocaleString()}
        </span>
      </div>
    ))}
  </div>
);

// ── Points and levels ───────────────────────────────────────────────────────
// POINT_ACTIONS mirrors ScoreUpdateService one method at a time. The `you`
// column is the increment to the acting user; `they` is what the song, video,
// or artist gains from the same action. LEVELS mirrors
// ScoreUpdateService.calculateLevel — thresholds, not ranges, so the bands
// below are derived rather than typed twice.

export const POINT_ACTIONS = [
  { key: 'play', label: 'Play a track', you: '+1', they: 'Track +1, artist +1' },
  { key: 'like', label: 'Like a track (once per track)', you: '+1', they: 'Track +2, artist +1' },
  { key: 'vote', label: 'Cast a vote', you: `+${2}`, they: 'Nominee +3, artist +3' },
  { key: 'refer', label: 'Refer someone', you: '+5', they: '—' },
  { key: 'playlist', label: 'Start a community playlist', you: '+5', they: '—' },
  { key: 'suggest', label: 'Get a suggestion approved (once per song)', you: '+2', they: '—' },
  { key: 'plvote', label: 'Vote on someone else\u2019s suggestion (once per song)', you: '+1', they: '—' },
  { key: 'milestone', label: 'Your playlist reaches 10 followers (once)', you: '+10', they: '—' },
  { key: 'supported', label: 'Someone picks you to support (once per fan)', you: '+5', they: '—' },
  { key: 'award', label: 'Win an award', you: '+50 to +5,000', they: '—' },
  { key: 'month', label: 'Every month on Unis', you: '+1', they: '—' },
];

export const LEVELS = [
  { key: 'silver', label: 'Silver', from: 0, note: 'Where everyone starts' },
  { key: 'gold', label: 'Gold', from: 100, note: 'A few weeks of listening' },
  { key: 'platinum', label: 'Platinum', from: 500, note: 'Regulars and working artists' },
  { key: 'diamond', label: 'Diamond', from: 1000, note: 'The top of the board' },
];

const PointTable = () => (
  <div className="help-ladder" role="table" aria-label="What earns points">
    <div className="help-ladder__head help-ladder__head--wide" role="row">
      <span role="columnheader">You</span>
      <span role="columnheader">Action</span>
      <span role="columnheader">Points</span>
    </div>
    {POINT_ACTIONS.map((a) => (
      <div className="help-ladder__row help-ladder__row--wide" role="row" key={a.key}>
        <span className="help-ladder__name" role="cell">{a.you}</span>
        <span className="help-ladder__cadence" role="cell">{a.label}</span>
        <span className="help-ladder__prize" role="cell">{a.they}</span>
      </div>
    ))}
  </div>
);

const LevelLadder = () => (
  <div className="help-ladder" role="table" aria-label="Levels and their thresholds">
    <div className="help-ladder__head help-ladder__head--wide" role="row">
      <span role="columnheader">Level</span>
      <span role="columnheader">Who is here</span>
      <span role="columnheader">Points</span>
    </div>
    {LEVELS.map((l, i) => {
      const next = LEVELS[i + 1];
      return (
        <div className="help-ladder__row help-ladder__row--wide" role="row" key={l.key}>
          <span className="help-ladder__name" role="cell">{l.label}</span>
          <span className="help-ladder__cadence" role="cell">{l.note}</span>
          <span className="help-ladder__prize" role="cell">
            {next ? `${l.from}–${next.from - 1}` : `${l.from.toLocaleString()}+`}
          </span>
        </div>
      );
    })}
  </div>
);

// ── Waitlist activation thresholds ──────────────────────────────────────────
// Mirrors PreRegistrationService.getThresholdForRegion. The service keeps two
// explicit sets (MAJOR_METROS, MID_MARKETS) and falls through to the smallest
// threshold for everywhere else, so this is a tier table, not a lookup.

export const WAITLIST_TIERS = [
  { key: 'major', label: 'Major metros', threshold: 1000, note: 'LA, Chicago, Atlanta, Houston, and 11 more' },
  { key: 'mid', label: 'Mid-size markets', threshold: 500, note: 'Nashville, Austin, Charlotte, and 17 more' },
  { key: 'rest', label: 'Everywhere else', threshold: 250, note: 'Every other city and town' },
];

const WaitlistTiers = () => {
  const max = Math.max(...WAITLIST_TIERS.map((t) => t.threshold));
  return (
    <div className="help-ladder" role="table" aria-label="Signups needed to unlock a region">
      <div className="help-ladder__head" role="row">
        <span role="columnheader">Region</span>
        <span role="columnheader">Examples</span>
        <span role="columnheader">Needed</span>
      </div>
      {WAITLIST_TIERS.map((t) => (
        <div className="help-ladder__row" role="row" key={t.key}>
          <span className="help-ladder__name" role="cell">{t.label}</span>
          <span className="help-ladder__cadence" role="cell">{t.note}</span>
          <span className="help-ladder__bar" role="cell">
            <span
              className="help-ladder__fill"
              style={{ width: `${(t.threshold / max) * 100}%` }}
            />
            <b>{t.threshold.toLocaleString()}</b>
          </span>
        </div>
      ))}
    </div>
  );
};

// ── Song sale / support fee examples ────────────────────────────────────────
// Worked out by utils/platformFee.js (the same rule as the backend's
// PlatformFees), so the help center can't quote a different number.
const FEE_EXAMPLE_CENTS = [MIN_SONG_PRICE_CENTS, 100, 199, 500, 1000];

const FeeExamples = () => (
  <ul>
    {FEE_EXAMPLE_CENTS.map((c) => (
      <li key={c}>
        {formatCents(c)} paid &rarr; the artist gets <b>{formatCents(artistReceivesCents(c))}</b>
      </li>
    ))}
  </ul>
);

// ── Community Share split ───────────────────────────────────────────────────
// How each listener's part of a month's Community Share is divided. Mirrors
// CommunityShareService.SUPPORTER_RATE / LEVEL_RATES on the server and the
// COMMUNITY_SPLIT array in earnings.jsx. Three copies of these numbers exist;
// they must be changed together.

export const COMMUNITY_SPLIT = [
  { key: 'unis', label: 'Unis', pct: 68, note: 'Runs the platform, plus any empty share' },
  { key: 'artist', label: 'Your artist', pct: 15, note: 'The artist you support' },
  { key: 'level1', label: 'Who invited you', pct: 10, note: 'Your referrer' },
  { key: 'level2', label: 'Who invited them', pct: 5, note: 'One step further back' },
  { key: 'level3', label: 'One more back', pct: 2, note: 'Three steps from you' },
];

const RevenueSplit = () => (
  <div className="help-ladder" role="table" aria-label="How each listener's share is divided">
    <div className="help-ladder__head" role="row">
      <span role="columnheader">Goes to</span>
      <span role="columnheader">Who that is</span>
      <span role="columnheader">Share</span>
    </div>
    {COMMUNITY_SPLIT.map((s) => (
      <div className="help-ladder__row" role="row" key={s.key}>
        <span className="help-ladder__name" role="cell">{s.label}</span>
        <span className="help-ladder__cadence" role="cell">{s.note}</span>
        <span className="help-ladder__bar" role="cell">
          <span className="help-ladder__fill" style={{ width: `${s.pct}%` }} />
          <b>{s.pct}%</b>
        </span>
      </div>
    ))}
  </div>
);

// ════════════════════════════════════════════════════════════════════════════

export const HELP_SECTIONS = [
  {
    id: 'voting',
    title: 'Voting',
    blurb: 'How votes work, where you can cast them, and what each one counts for.',
    status: 'published',
    articles: [
      {
        id: 'voting-basics',
        q: 'How often can I vote?',
        a: (
          <>
            <p>
              Once per interval, in each place you can vote, for each category.
              A category is a genre paired with what you are voting for — a song
              or an artist.
            </p>
            <p>
              The six intervals run on their own clocks. Voting in the daily
              race does not use up your weekly vote, and voting for a rap song
              does not use up your vote for a rap artist.
            </p>
            <IntervalLadder />
            <p className="help-note">
              Longer intervals carry more weight when a winner is decided. An
              annual vote counts for 250 toward that year&rsquo;s award; a daily
              vote counts for 10 toward that day&rsquo;s.
            </p>
          </>
        ),
      },
      {
        id: 'voting-where',
        q: 'Where can I vote?',
        a: (
          <>
            <p>
              In your home jurisdiction, and in every jurisdiction that contains
              it — your city, your state, and Unis itself. You cannot vote in a
              neighborhood you are not part of.
            </p>
            <JurisdictionLadder />
            <p>
              Unis is the sitewide jurisdiction and sits above everything, so it
              is always open to you. If a local race is closed or has no
              nominees, you can always back an artist at the Unis level instead.
            </p>
            <p className="help-note">
              Your home jurisdiction is set from your location when you create
              your account. Some jurisdictions do not have voting turned on
              yet — those will not appear as an option.
            </p>
          </>
        ),
      },
      {
        id: 'voting-final',
        q: 'Can I change or take back a vote?',
        a: (
          <>
            <p>
              No. A vote is final for the interval you cast it in. Once you back
              a song for the day, the daily slot for that genre in that
              jurisdiction is spent — you cannot switch to a different song, and
              you cannot undo it.
            </p>
            <p>
              This is deliberate. If votes could be moved, a race could be
              swung in the last minute by people watching the standings, and
              the leaderboard would stop meaning anything until the moment it
              closed.
            </p>
          </>
        ),
      },
      {
        id: 'voting-points',
        q: 'Do I earn points for voting?',
        a: (
          <>
            <p>
              Yes. Casting a vote adds <b>{VOTE_POINTS} points</b> to your
              score. The artist or song you back gains points too, which is
              separate from the vote itself and counts toward their standing.
            </p>
            <p>
              Points are not the same thing as votes. Points build your own
              level on Unis over time; votes decide who wins an award. A vote
              does both at once.
            </p>
          </>
        ),
      },
      {
        id: 'voting-requirements',
        q: 'Why is my vote being refused?',
        a: (
          <>
            <p>There are five reasons a vote will not go through:</p>
            <ul>
              <li>
                <b>Your phone is not verified.</b> Voting requires a verified
                phone number. You can add one in Settings.
              </li>
              <li>
                <b>You already voted in this category.</b> One vote per
                interval, per genre, per song-or-artist, per jurisdiction.
              </li>
              <li>
                <b>You are not part of that jurisdiction.</b> You can only vote
                in your home jurisdiction and the ones above it.
              </li>
              <li>
                <b>Voting is not enabled there yet.</b> Some jurisdictions are
                still opening up.
              </li>
              <li>
                <b>You are browsing as a guest.</b> Sign in to vote.
              </li>
            </ul>
            <p className="help-note">
              Every refusal tells you which of these it was. If a vote fails
              with anything else, it was not counted and you can try again.
            </p>
          </>
        ),
      },
      {
        id: 'voting-day',
        q: 'When does the day roll over?',
        a: (
          <>
            <p>
              Midnight Eastern time, everywhere. Unis stamps every vote in New
              York time regardless of where you are, so the daily race opens and
              closes at the same instant for every listener.
            </p>
            <p>
              If you are on the west coast, that means the day rolls over at
              9:00 PM your time. If you are outside the US, it rolls over on
              your clock at whatever 12:00 AM in New York works out to.
            </p>
          </>
        ),
      },
    ],
  },

  // ── Awaiting audit ────────────────────────────────────────────────────────
  // Each of these becomes `status: 'published'` with real articles once its
  // system has been walked end to end.
  {
    id: 'awards',
    title: 'Awards',
    blurb: 'How a winner is decided, when results post, and what winning is worth.',
    status: 'published',
    articles: [
      {
        id: 'awards-what',
        q: 'What counts as one award?',
        a: (
          <>
            <p>
              An award is one genre, one kind of nominee, one jurisdiction, one
              period. <b>Rap Song of the Day in Harlem</b> is a different award
              from Rap Artist of the Day in Harlem, from Rock Song of the Day in
              Harlem, and from Rap Song of the Day in New York.
            </p>
            <p>
              Every one of those has exactly one winner. Not a top three, not a
              tie — one.
            </p>
          </>
        ),
      },
      {
        id: 'awards-winner',
        q: 'How is the winner decided?',
        a: (
          <>
            <p>
              On points. Everything you do in a period earns them, and the
              nominee with the most at the close takes the award.
            </p>
            <p>
              A vote is worth between 10 and 250 points depending on which
              award it was cast for. A play is worth 1. A like is worth 5. Those
              are added together — votes are not checked first and engagement
              second, it is one number.
            </p>
            <p>
              So a vote still counts for far more than a play, by a wide margin.
              But an artist a neighborhood is genuinely listening to can win
              without a single vote being cast, and that is deliberate. Nobody
              opening the voting wizard on a given day should not hand the award
              to whoever talked one friend into a tap.
            </p>
            <TiebreakerCascade />
            <p className="help-note">
              Every award records which step decided it, and whether votes or
              engagement made up the larger half of the winning total. That is
              part of the permanent record of the win.
            </p>
          </>
        ),
      },
      {
        id: 'awards-weight',
        q: 'Why is one vote worth more than another?',
        a: (
          <>
            <p>
              Because of what it costs you. A daily vote is one of many you will
              cast this year. An annual vote is the only one you get — so it
              carries far more weight when a winner is decided.
            </p>
            <IntervalLadder />
            <p>
              Every vote cast during a period counts toward that period&rsquo;s
              award, at the weight of the interval it was cast for. So a single
              annual vote is worth 25 daily votes, and an artist who wins one
              committed supporter has gained more than one who picked up a
              handful of casual taps.
            </p>
          </>
        ),
      },
      {
        id: 'awards-where',
        q: 'Can an artist win in more than one place?',
        a: (
          <>
            <p>
              Yes — upward. An artist based in a neighborhood competes for that
              neighborhood&rsquo;s award, and for the award of every jurisdiction
              above it, all the way to Unis.
            </p>
            <p>
              It does not work sideways or downward. An artist can only win in
              their own jurisdiction and the ones that contain it, so a Harlem
              artist is never in the running for a Brooklyn award.
            </p>
            <p className="help-note">
              This is why local wins matter. A neighborhood award is a much
              smaller field than a sitewide one, and it is the field you are
              actually from.
            </p>
          </>
        ),
      },
      {
        id: 'awards-when',
        q: 'When are winners announced?',
        a: (
          <>
            <p>
              At <b>12:01 AM Eastern</b>, one minute after the period closes.
              Daily awards post every night, weekly awards early Monday, monthly
              awards on the 1st, and so on.
            </p>
            <PrizeTable />
            <p>
              A period is only settled once it has fully elapsed. While a period
              is still running you can watch the standings, but nothing is final
              and the leader can change until the moment it closes.
            </p>
          </>
        ),
      },
      {
        id: 'awards-noone',
        q: 'What if nobody voted?',
        a: (
          <>
            <p>
              Nothing special happens — the award is decided the same way it
              always is. With no votes cast, every nominee&rsquo;s total is
              simply their engagement points, and whoever was played and liked
              most that period wins it outright.
            </p>
            <p>
              If a category saw no votes, no plays and no likes at all, someone
              is still crowned: the nominee with the highest lifetime score,
              then the longest-standing account. A new jurisdiction gets a real
              winner from its first day instead of an empty page.
            </p>
          </>
        ),
      },
      {
        id: 'awards-worth',
        q: 'What does winning get me?',
        a: (
          <>
            <p>
              Points, permanently. An award adds to your score the moment it is
              decided — <b>50</b> for a daily win up to <b>5,000</b> for an
              annual one. Those points count toward your level like any others,
              and they never expire.
            </p>
            <p>
              The win itself is permanent too. It goes on your profile and into
              your jurisdiction&rsquo;s record of past winners, and it stays
              there.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'ranking',
    title: 'Rankings',
    blurb: 'What your rank means and how often it moves.',
    status: 'published',
    articles: [
      {
        id: 'ranking-what',
        q: 'What is my rank?',
        a: (
          <>
            <p>
              Where you stand against every other artist in your jurisdiction
              right now, for a given period. It is worked out the same way an
              award winner is — weighted votes first, then plays, likes, score,
              and seniority — so your rank is a live preview of who would win if
              the period closed today.
            </p>
            <p>
              You get two ranks in each place: one against every artist there,
              and one against only the artists in your genre.
            </p>
          </>
        ),
      },
      {
        id: 'ranking-when',
        q: 'How often does my rank update?',
        a: (
          <>
            <p>
              Once a night. Unis recalculates every rank after midnight Eastern
              and swaps the new standings in all at once, so you never catch the
              board mid-calculation.
            </p>
            <p>
              Each rank is measured against the last <b>complete</b> day. That
              is why today&rsquo;s activity does not move your rank until
              tomorrow — a half-finished day would make the number jump around
              for reasons nobody could act on.
            </p>
          </>
        ),
      },
      {
        id: 'ranking-periods',
        q: 'Why do I have more than one rank?',
        a: (
          <>
            <p>
              Because different periods tell you different things. Unis keeps a
              rank for the day, the week, the month, the quarter, the year, and
              for all time.
            </p>
            <p>
              A strong week and a weak year usually means you are climbing. The
              reverse usually means an older release is carrying you. Both are
              worth knowing, so neither one is hidden.
            </p>
          </>
        ),
      },
      {
        id: 'ranking-vs-award',
        q: 'Is my rank the same as an award?',
        a: (
          <>
            <p>
              No. A rank is where you stand while a period is still running. An
              award is what gets recorded when it closes. Ranks move every
              night; awards are permanent.
            </p>
            <p>
              Being ranked first for the week does not guarantee the weekly
              award. Nothing is settled until the period ends.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'points',
    title: 'Points and levels',
    blurb: 'What earns points, what levels mean, and why your score only goes up.',
    status: 'published',
    articles: [
      {
        id: 'points-what',
        q: 'What are points?',
        a: (
          <>
            <p>
              Your record of showing up. Every meaningful thing you do on
              Unis — playing, liking, voting, referring, curating — adds to a
              single running score, and that score sets your level.
            </p>
            <p>
              Artists and listeners share the same scale. An artist just has
              more ways onto it: their tracks earn on every play, like, and vote
              they receive, on top of whatever they earn listening themselves.
            </p>
          </>
        ),
      },
      {
        id: 'points-earn',
        q: 'What earns points?',
        a: (
          <>
            <p>
              Most of it is what you were doing anyway. The left column is what
              you earn; the right is what the track and its artist earn from the
              same action.
            </p>
            <PointTable />
            <p className="help-note">
              A play or a like pays you and the artist at the same time. You are
              never choosing between building your own score and backing
              somebody else&rsquo;s — one action does both.
            </p>
          </>
        ),
      },
      {
        id: 'points-levels',
        q: 'What are levels for?',
        a: (
          <>
            <p>
              Four bands, set by your score, shown on your profile.
            </p>
            <LevelLadder />
            <p>
              Levels are how Unis will decide access to live events and
              giveaways as those roll out. They are also the plainest signal of
              who has actually been here — a Diamond listener has put in a lot
              of listening, and that is visible to everyone.
            </p>
          </>
        ),
      },
      {
        id: 'points-down',
        q: 'Can my score go down?',
        a: (
          <>
            <p>
              Only in two cases. Deleting a playlist you made takes back the
              points the playlist itself earned you — the 5 for starting a
              community playlist, and the 10 if it reached 10 followers. Unis
              shows you the amount before you confirm.
            </p>
            <p>
              And if someone you referred, or someone who picked you to
              support, deletes their account within 30 days of joining, the
              points their sign-up gave you come off. Otherwise joining and
              deleting over and over would pay without limit.
            </p>
            <p>
              Either can lower your level if it takes you below that
              level&rsquo;s threshold.
            </p>
            <p>
              Nothing else lowers your score. Unfollowing, unliking, switching
              the artist you support, or people unfollowing your playlist —
              none of it takes anything back.
            </p>
            <p>
              Points record what you did, not what you currently have. Something
              you did last year still happened, so the score keeps it.
            </p>
          </>
        ),
      },
      {
        id: 'points-vs-votes',
        q: 'Are points the same as votes?',
        a: (
          <>
            <p>
              No, and this is the one thing worth getting straight. <b>Votes
              decide who wins awards. Points decide your level.</b> They are
              separate systems that happen to touch at one point: casting a vote
              earns you points, the same way a play does.
            </p>
            <p>
              So a listener with a huge score has no more say in an award than
              anyone else — one vote each, whoever you are. Score buys standing,
              not influence.
            </p>
            <p className="help-note">
              The one exception is a tie. If two nominees are dead level on
              votes, plays, and likes, score is the next tiebreaker — but only
              after all three of those have failed to separate them.
            </p>
          </>
        ),
      },
      {
        id: 'points-limits',
        q: 'Can I just play the same song all day?',
        a: (
          <>
            <p>
              It will not do anything after the first play. The 30-minute rule
              in Play counts means the same track only pays once per half hour,
              for you and for the artist.
            </p>
            <p>
              Listening widely is what accumulates. That is the whole point of
              the limit — a score should mean somebody was actually here, not
              that a tab was left open overnight.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'plays',
    title: 'Play counts',
    blurb: 'What counts as a play and why the same song stops counting.',
    status: 'published',
    articles: [
      {
        id: 'plays-what',
        q: 'What happens when I play a song?',
        a: (
          <>
            <p>
              Three things at once. You earn a point, the song earns a point,
              and the artist earns a point. One play, three ledgers.
            </p>
            <p>
              A play counts once you have listened for <b>30 seconds</b>, the
              same rule Spotify and Apple Music use. Songs shorter than a
              minute count at the halfway mark. Skipping ahead doesn&rsquo;t
              add listening time, and the point appears the moment the play
              counts.
            </p>
            <p>
              This is why listening is not a passive act on Unis. Every play you
              choose is a small amount of standing you are handing to an artist,
              and a small amount you are building for yourself.
            </p>
          </>
        ),
      },
      {
        id: 'plays-repeat',
        q: 'Why did playing that song again not count?',
        a: (
          <>
            <p>
              The same song only counts once every <b>30 minutes</b> for the
              same listener. Play it on repeat and the second play through does
              nothing — no point for you, none for the song, none for the
              artist.
            </p>
            <p>
              There is no limit on how many <em>different</em> songs you play.
              Listening widely keeps earning; looping one track does not. That
              is the point of the rule — a play should mean somebody chose to
              listen, not that a tab was left open.
            </p>
          </>
        ),
      },
      {
        id: 'plays-queue',
        q: 'Do plays from a playlist or my queue count?',
        a: (
          <>
            <p>
              Yes. A play is a play wherever it comes from — a playlist, your
              queue, an artist page, or search. The 30-minute rule still applies
              to each song individually, so a playlist with the same track twice
              only counts it once.
            </p>
          </>
        ),
      },
      {
        id: 'plays-points',
        q: 'What are the points actually for?',
        a: (
          <>
            <p>
              They set your level, and your level is how Unis will decide access
              to live events and giveaways as those roll out. Points are the
              record of showing up.
            </p>
            <p>
              Artists and listeners both earn them, but artists have far more
              ways to — their songs earn on every play, every like, and every
              vote, on top of whatever they earn as listeners themselves.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'queue',
    title: 'Queue',
    blurb: 'What plays next, rearranging, shuffling, repeating, and saving a queue.',
    status: 'published',
    articles: [
      {
        id: 'queue-add',
        q: 'What happens when I tap a song?',
        a: (
          <>
            <p>
              Tapping a song’s cover or title opens its page. Tapping its
              play button plays it right away. If you already have songs lined
              up, it slots in right after the song that’s playing and the rest
              of your queue picks up after it, so playing something never wipes
              out a queue you spent time building.
            </p>
            <p>
              To line a song up instead, open its three-dot menu (or press and
              hold it, or right-click it): <b>Play next</b> puts it right after
              the current song, and <b>Add to queue</b> puts it at the end,
              after everything already lined up. Whole playlists work the same
              way.
            </p>
          </>
        ),
      },
      {
        id: 'queue-playlists',
        q: 'Why are some songs in my queue grouped together?',
        a: (
          <>
            <p>
              Those songs came from a playlist. When you play or queue a
              playlist, its songs arrive together, joined by a colored line down
              the left side, with the playlist&rsquo;s name above the first one.
              Tap the name to open the playlist. While one of those songs is
              playing, Now playing shows which playlist it came from.
            </p>
            <p>
              Once they arrive they are ordinary queue songs. Move them, remove
              them one at a time, or use <b>Remove all</b> on the group. None of
              that changes the playlist itself.
            </p>
          </>
        ),
      },
      {
        id: 'queue-shuffle',
        q: 'How does shuffle work?',
        a: (
          <>
            <p>
              It genuinely randomizes. Unis uses a true shuffle — every ordering
              of your queue is equally likely, with no weighting toward
              particular artists or songs.
            </p>
            <p>
              The song playing now moves to the top and keeps playing; everything
              else in your queue is reordered behind it, including songs you have
              already heard. Turning shuffle off puts your queue back in its
              original order and keeps your place. Songs you added while shuffle
              was on stay at the end, songs you removed stay removed, and songs
              you moved while shuffled go back where they were.
            </p>
          </>
        ),
      },
      {
        id: 'queue-repeat',
        q: 'Can I repeat a song or the whole queue?',
        a: (
          <>
            <p>
              Both. The repeat control cycles through three states: off, repeat
              the whole queue when it reaches the end, and repeat the current
              track.
            </p>
            <p className="help-note">
              Repeating one track will not keep earning points for it. The
              30-minute rule in Play counts still applies.
            </p>
          </>
        ),
      },
      {
        id: 'queue-manage',
        q: 'Can I rearrange, remove, or keep my queue?',
        a: (
          <>
            <p>
              Drag any song by its handle to move it. To remove a song, tap its
              trash icon — Unis asks you to confirm right there in the row, so a
              stray tap never costs you a track. The song that is playing now
              can&rsquo;t be removed; skip it instead.
            </p>
            <p>
              <b>Clear queue</b>, in the queue&rsquo;s three-dot menu, empties
              everything and stops playback, also after you confirm. The same
              menu saves your whole queue as a playlist in one step, so a good
              listening session does not have to be rebuilt from memory later.
            </p>
          </>
        ),
      },
      {
        id: 'queue-video',
        q: 'What happens to my queue when I watch a video?',
        a: (
          <>
            <p>
              Nothing. Starting a video pauses the music so the two are not
              playing over each other, but your queue is held exactly as it
              was — same tracks, same order, same position. Close the video and
              press play, and you pick up where you left off.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'playlists',
    title: 'Playlists',
    blurb: 'Making them, playing them, sharing them, and how they differ from your queue.',
    status: 'published',
    articles: [
      {
        id: 'playlists-vs-queue',
        q: 'What is the difference between a playlist and my queue?',
        a: (
          <>
            <p>
              A playlist is something you keep. Your queue is what you are
              listening to right now. A playlist survives the session; a queue
              is the session.
            </p>
            <p>
              Playing a playlist never replaces your queue. <b>Play</b> starts
              the playlist right away and your queue picks up after it. To line
              the whole playlist up instead, choose <b>Add to queue</b> from the
              playlist’s three-dot menu and it goes after everything already
              there.
            </p>
            <p>
              Once they are in, those songs belong to your queue. Rearranging or
              removing them does not touch the playlist, and editing the
              playlist does not change a queue you already built. You can also
              send a single song from a playlist into your queue from its
              three-dot menu, or turn your whole queue into a playlist in one
              step.
            </p>
          </>
        ),
      },
      {
        id: 'playlists-play',
        q: 'What happens when I tap a song inside a playlist?',
        a: (
          <>
            <p>
              Unis plays the playlist from that song onward — the songs above it
              are left out, the same as starting an album partway through.
              Anything already in your queue picks up after it.
            </p>
            <p>
              If that playlist is the one playing right now, tapping a song just
              jumps to it; nothing is added twice. The <b>Shuffle</b> button next
              to Play adds the whole playlist in a random order without
              reshuffling the rest of your queue.
            </p>
          </>
        ),
      },
      {
        id: 'playlists-create',
        q: 'How do I make or edit a playlist?',
        a: (
          <>
            <p>
              Two ways to make one. Create it from Playlists in the sidebar, then add
              songs as you find them: while a song is playing, tap the playlist
              button in the player and choose where it goes. Or save your current
              queue as a playlist once you have a run of tracks you want to keep.
            </p>
            <p>
              To edit a playlist you own, open it and use the three-dot menu next
              to Play to change its name, description, cover, or who can see it.
              Drag songs by their handle to reorder them, and remove a song from
              its own three-dot menu — Unis asks before removing anything.
            </p>
          </>
        ),
      },
      {
        id: 'playlists-privacy',
        q: 'Who can see my playlist?',
        a: (
          <>
            <p>
              You choose when you create it, and you can change it later.
            </p>
            <ul>
              <li>
                <b>Private</b> — only you. Nobody can find it, open it, or see
                that it exists. This is the default.
              </li>
              <li>
                <b>Unlisted</b> — anyone you send the link to can open it, but it
                does not appear in search or on the Discover page.
              </li>
              <li>
                <b>Public</b> — anyone on Unis can open it. It shows up in
                search and under Playlists on the Discover page.
              </li>
            </ul>
            <p>Community playlists are always public.</p>
          </>
        ),
      },
      {
        id: 'playlists-community',
        q: 'What are community playlists?',
        a: (
          <>
            <p>
              Playlists that belong to a jurisdiction rather than to one person.
              Anyone can suggest a song for one — while it is playing, tap the
              playlist button in the player and pick the community playlist —
              and the community decides whether it stays.
            </p>
            <p>
              A suggestion joins the playlist once it has 5 more up votes than
              down votes, and is dropped once it has 3 more down votes than up.
              Open the playlist&rsquo;s Suggestions tab to vote. You get one
              vote per suggestion and can change your mind; the vote you cast
              stays highlighted. You can&rsquo;t vote on a song you suggested
              yourself, and songs already in the playlist aren&rsquo;t voted on.
            </p>
          </>
        ),
      },
      {
        id: 'playlists-unis',
        q: 'What are Unis playlists?',
        a: (
          <>
            <p>
              Playlists put together by the platform rather than by a listener.
              They are added regularly and every user can play them.
            </p>
            <p>
              Some are curated by hand and some are built from award winners, so
              they are a fast way to hear what a jurisdiction has actually been
              voting for.
            </p>
          </>
        ),
      },
      {
        id: 'playlists-points',
        q: 'Do plays from a playlist count?',
        a: (
          <>
            <p>
              Yes, exactly the same as anywhere else. Points go to you, the song,
              and the artist, and the 30-minute rule still applies to each song
              individually — so a playlist with the same track twice only counts
              it once.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'sounds',
    title: 'Genres, subgenres and moods',
    blurb: 'How songs are tagged, how that helps people find them, and why it never changes the awards.',
    status: 'published',
    articles: [
      {
        id: 'sounds-what',
        q: 'What is the difference between a genre, a subgenre and a mood?',
        a: (
          <>
            <p>
              Unis has three <b>genres</b>: Rap, Rock and Pop. Those are the
              awards races. Every song competes in exactly one of them, and
              voting, rankings and awards only ever look at the genre.
            </p>
            <p>
              A <b>subgenre</b> is a closer description of the sound, such as
              Drill, Conscious, Punk / Emo or Afrobeats. A <b>mood</b> describes
              how the song feels, such as Hype, Chill or Heartbreak. Subgenres
              and moods exist only to help listeners find music. They never move
              a song into a different awards race, and they never add or take
              away points or votes.
            </p>
          </>
        ),
      },
      {
        id: 'sounds-tagging',
        q: 'How do I tag my song?',
        a: (
          <>
            <p>
              When you upload a song, the <b>Sound &amp; discovery</b> section asks
              for four things:
            </p>
            <ul>
              <li>
                <b>Subgenre</b> (required). Pick the one that fits best from your
                own genre. Each choice shows a few artists it sounds like. If
                none fits, choose <b>None of these fit</b> and describe the sound
                in a few words.
              </li>
              <li>
                <b>Second subgenre</b> (optional). Use it if the song also leans
                another way. It can come from any genre, so a rap song can also
                be tagged R&amp;B / Soul.
              </li>
              <li>
                <b>Mood</b>. Pick one or two. Your first pick is the main mood.
              </li>
              <li>
                <b>Language</b>. The main language of the vocals. It starts on
                English.
              </li>
            </ul>
            <p>
              A clean version you upload right after an explicit song gets the
              same tags automatically.
            </p>
          </>
        ),
      },
      {
        id: 'sounds-change',
        q: 'Can I change my song’s tags later, or tag a song I uploaded before?',
        a: (
          <>
            <p>
              Yes. Open your <b>Artist Dashboard</b>, find the song in your
              song list, tap the pencil icon next to it, and change the Sound
              &amp; discovery section. Then tap <b>Save Changes</b>. Songs uploaded
              before subgenres existed have no tags until you add them, and they
              will not show up on subgenre or mood shelves until you do.
            </p>
          </>
        ),
      },
      {
        id: 'sounds-find',
        q: 'Where do subgenres and moods show up for listeners?',
        a: (
          <>
            <p>
              On a song’s page, its subgenres and moods appear as chips under
              the title. Tapping one opens a shelf of songs with that same tag.
              Songs from your own area come first, then everywhere else.
            </p>
            <p>
              On <b>Discover</b>, a <b>Browse by sound</b> row lists the
              subgenres in the area you are exploring. A subgenre appears there
              once at least three songs in that area carry it, so you never open
              an empty shelf.
            </p>
            <p>
              The <b>Recommended</b> row on a song’s page suggests what to hear
              next. It looks first for songs with the same subgenre from the
              same neighborhood, keeps one spot for another song by the same
              artist, and widens the search when there are not enough close
              matches. Playing a recommended song works like any other: it
              plays right away and your queue picks up after it.
            </p>
          </>
        ),
      },
      {
        id: 'sounds-other',
        q: 'My sound is not on the list. What happens to what I write in?',
        a: (
          <>
            <p>
              We read every description written in under <b>None of these
              fit</b> and use them to decide which subgenres to add next. Until
              then, the song still competes in its genre and can still be found
              by its moods.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'upload-rights',
    title: 'What you can upload',
    blurb: 'Which songs can go on Unis for now, why, and what Unis gets when you upload.',
    status: 'published',
    articles: [
      {
        id: 'upload-rights-which',
        q: 'Which songs can I upload?',
        a: (
          <>
            <p>
              For now, Unis can only take music you control yourself. Every
              upload asks you to tick a box confirming four things about the
              song, or about the music in your video:
            </p>
            <ul>
              <li>
                <b>You wrote it.</b> If someone co-wrote it or made the beat,
                they&rsquo;re fine with it being on Unis.
              </li>
              <li>
                <b>No publisher handles it.</b> That includes publishing
                administrators such as Songtrust or TuneCore Publishing. If you
                signed up for one, it counts, even if you never thought of it as
                having a publisher.
              </li>
              <li>
                <b>No one who wrote it is with SESAC or GMR.</b> ASCAP and BMI
                writers can upload.
              </li>
              <li>
                <b>It isn&rsquo;t a cover</b>, and any sample in it is cleared.
              </li>
            </ul>
            <p>
              If any of these isn&rsquo;t true, the song can&rsquo;t go on Unis
              yet. The upload won&rsquo;t go through until the box is ticked.
            </p>
          </>
        ),
      },
      {
        id: 'upload-rights-why',
        q: 'Why can’t I upload a song with a publisher, or a cover?',
        a: (
          <>
            <p>
              Every song has two parts: the recording, and the song itself, its
              music and lyrics. When you upload music you control, you license
              both to Unis yourself.
            </p>
            <p>
              When a publisher, a publishing administrator, SESAC or GMR handles
              the song, or it&rsquo;s someone else&rsquo;s song, as a cover is,
              Unis would need licenses from The Mechanical Licensing Collective
              and the performing rights organizations to play it. Unis
              doesn&rsquo;t have those yet, so those songs can&rsquo;t go up for
              now.
            </p>
          </>
        ),
      },
      {
        id: 'upload-rights-pro',
        q: 'I’m with ASCAP or BMI. Can I still upload?',
        a: (
          <>
            <p>
              Yes. ASCAP and BMI hold only non-exclusive rights to their
              writers&rsquo; songs, so you can license your own songs to Unis
              directly.
            </p>
            <p>
              Unis doesn&rsquo;t pay through ASCAP or BMI yet, so plays on Unis
              won&rsquo;t appear on your statements from them. What you earn on
              Unis comes from Unis itself: your supporters&rsquo; share, Unis
              Plus, song sales and referrals.
            </p>
          </>
        ),
      },
      {
        id: 'upload-rights-license',
        q: 'What does Unis get when I upload?',
        a: (
          <>
            <p>
              A non-exclusive license to the recording and the song, so Unis can
              stream it, show it on Unis, and sell or give away downloads if you
              turn them on. Your share of Unis&rsquo;s income is what you get for
              it.
            </p>
            <p>
              You keep ownership of everything, you can put the song anywhere
              else, and the license ends when you take the song down. Section 3
              of the <a href="/terms">Terms of Service</a> has the full wording.
            </p>
          </>
        ),
      },
      {
        id: 'upload-rights-change',
        q: 'What if I sign with a publisher later?',
        a: (
          <>
            <p>
              Take the song down from your dashboard. A song can only stay on
              Unis while you still control it. If Unis adds licenses for
              published songs later, you&rsquo;ll be able to put it back.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'verification',
    title: 'Phone verification',
    blurb: 'Why Unis asks for a number and what it unlocks.',
    status: 'published',
    articles: [
      {
        id: 'verification-why',
        q: 'Why does Unis want my phone number?',
        a: (
          <>
            <p>
              To keep bots out. Everything that decides an outcome on Unis — who
              wins an award, who gets paid — runs on the assumption that one
              account is one person. An email address takes seconds to fake. A
              phone number does not.
            </p>
            <p>
              Verifying is what separates a listener from a script. It is the
              single measure standing between a local award and someone with a
              thousand throwaway accounts.
            </p>
          </>
        ),
      },
      {
        id: 'verification-how',
        q: 'How do I verify?',
        a: (
          <>
            <p>
              From Settings. Enter your number, and Unis texts you a six-digit
              code. Type it back in and you are verified — it takes under a
              minute and you only do it once.
            </p>
            <p className="help-note">
              If the code does not arrive, check the number for a typo and
              request a new one. Codes expire, so an old text will not work.
            </p>
          </>
        ),
      },
      {
        id: 'verification-unlocks',
        q: 'What does verifying unlock?',
        a: (
          <>
            <p>Four things stay locked until you verify:</p>
            <ul>
              <li><b>Voting</b> — in every jurisdiction and every interval.</li>
              <li><b>Commenting</b> — on songs, videos, and artist pages.</li>
              <li><b>Messaging</b> — sending direct messages to other users.</li>
              <li><b>Earnings</b> — the Community Share only pays verified accounts.</li>
            </ul>
            <p>
              That last one is worth reading twice. If you are an artist with
              supporters, or you referred people to Unis,{' '}
              <b>you do not earn anything until your phone is verified</b>. The
              listening still counts, but your part of any month that closes
              before you verify stays with Unis. It is not held for you.
            </p>
          </>
        ),
      },
      {
        id: 'verification-without',
        q: 'What can I do without verifying?',
        a: (
          <>
            <p>
              Most of Unis. You can play music, like songs, follow artists,
              build playlists, browse leaderboards, and support an artist
              without ever entering a number.
            </p>
            <p>
              Verification is not a gate on listening. It is a gate on the
              things where a fake account would do damage.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'follow',
    title: 'Following',
    blurb: 'Following artists and listeners, and what it changes.',
    status: 'published',
    articles: [
      {
        id: 'follow-what',
        q: 'What does following someone do?',
        a: (
          <>
            <p>
              It is how you keep track of people on Unis. Follow an artist whose
              releases you want to catch, or a listener whose taste you trust.
            </p>
            <p>
              You can follow both — artists and listeners alike. Unfollow at any
              time, from the same button.
            </p>
          </>
        ),
      },
      {
        id: 'follow-visible',
        q: 'Can people see that I followed them?',
        a: (
          <>
            <p>
              They can see the count. Follower totals are public and show on
              every profile, including to signed-out visitors — for an artist,
              it is part of how their standing reads at a glance.
            </p>
          </>
        ),
      },
      {
        // ⚠ REWRITTEN for the two-lane messaging model, and only true once the
        // new messaging backend is deployed. The previous version said
        // restricting messages limits you to "only people you follow" — true of
        // the old single-lane gate, not of this one: supporters also get
        // through, and an unrestricted account still hears from strangers, just
        // in a different place. Ships in the same PR as the `messaging` section.
        id: 'follow-messages',
        q: 'Does following change who can message me?',
        a: (
          <>
            <p>
              Yes. Following someone puts their messages in your inbox instead
              of your requests folder — it is one of the two connections Unis
              treats as knowing a person. The other is support.
            </p>
            <p>
              Note the direction: it is who <em>you</em> follow, not who follows
              you. An artist with a large following still only gives inbox
              access to the people they chose to keep track of.
            </p>
            <p>
              If you tighten your message settings to <b>people you know</b>,
              that same pair is the whole list — artists you follow and
              listeners who support you. Everyone else cannot start a
              conversation with you at all.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'likes',
    title: 'Likes',
    blurb: 'What a like is worth, who can see it, and how it differs from a vote.',
    status: 'published',
    articles: [
      {
        id: 'likes-what',
        q: 'What does liking a track do?',
        a: (
          <>
            <p>
              It pays three ways at once. You earn <b>1 point</b>, the track
              earns <b>2</b>, and the artist earns <b>1</b>. Songs and videos
              work identically.
            </p>
            <p>
              A like is worth double to the track precisely because it costs you
              a deliberate tap. A play can happen because a queue rolled on. A
              like only happens because somebody meant it.
            </p>
          </>
        ),
      },
      {
        id: 'likes-vs-votes',
        q: 'How is a like different from a vote?',
        a: (
          <>
            <p>
              A like is unlimited and instant. A vote is scarce and decides an
              award. You can like every track you hear today; you get one vote
              per interval, per category, per place.
            </p>
            <p>
              Likes still reach the awards, just not first. If two nominees tie
              on votes and then on plays, likes are the next thing that
              separates them — so a track with real affection behind it wins the
              close ones.
            </p>
            <p className="help-note">
              Liking does not require a verified phone number. Voting does.
            </p>
          </>
        ),
      },
      {
        id: 'likes-public',
        q: 'Can people see what I liked?',
        a: (
          <>
            <p>
              They see the number, not the name. Every track shows its like
              count publicly, including to signed-out visitors, and an
              artist&rsquo;s profile shows their total likes across everything
              they have released.
            </p>
            <p>
              Which individual accounts liked a track is not shown anywhere on
              Unis.
            </p>
          </>
        ),
      },
      {
        id: 'likes-unlike',
        q: 'What happens if I unlike something?',
        a: (
          <>
            <p>
              The like comes off the track and its count drops by one. Points
              already earned stay where they are — yours, the track&rsquo;s, and
              the artist&rsquo;s.
            </p>
            <p>
              Liking it again later doesn&rsquo;t pay again. A like pays once
              per track, ever, and keeps the date of your first like — so it
              counts toward the award period you first liked it in, not a new
              one.
            </p>
            <p>
              Points are a record of what happened, not a running tally of what
              you currently feel. You liked it at the time, and the score keeps
              that.
            </p>
          </>
        ),
      },
      {
        id: 'likes-artist',
        q: 'What do likes do for an artist?',
        a: (
          <>
            <p>
              Three things. They add to the track&rsquo;s score, which feeds its
              standing on leaderboards. They add to the artist&rsquo;s own score
              and level. And they sit third in the tiebreaker when an award comes
              down to the wire.
            </p>
            <p>
              A track with strong likes and modest votes is usually a record
              people love but have not thought to back yet. That gap is worth
              watching — it is often the clearest sign of what to push.
            </p>
          </>
        ),
      },
    ],
  },
  {
    // Published with the messaging lanes backend (Oct 2026): MessagingService
    // + sql/V2026_10f__messaging_lanes.sql. Every article below matches that
    // code. Photo messages were removed from the copy — they aren't built, and
    // rule 1 of this file is that nothing describes intended behaviour.
    id: 'messaging',
    title: 'Messages',
    blurb: 'Who can reach you, how requests work, and messaging artists directly.',
    status: 'published',
    articles: [
      {
        id: 'messaging-who',
        q: 'Can anyone message me?',
        a: (
          <>
            <p>
              Anyone can write to you, but not everyone reaches your inbox. Unis
              splits messages into two places, and where a message lands depends
              on whether you already have a connection to the person sending it.
            </p>
            <MessageLanes />
            <p>
              Your inbox is for people you have some link with. Requests is for
              everyone else — a holding area you check when you feel like it,
              not a queue that interrupts you.
            </p>
            <p className="help-note">
              This applies to listeners and artists equally. There is no separate
              set of rules for artists, and no request to accept before you can
              talk to someone.
            </p>
          </>
        ),
      },
      {
        id: 'messaging-requests',
        q: 'What is a message request?',
        a: (
          <>
            <p>
              The first message from someone you have no connection to. It waits
              in Requests instead of arriving in your inbox, and while it waits
              it is deliberately limited:
            </p>
            <ul>
              <li>
                <b>They can send one message.</b> Not a stream — one. They
                cannot write again until you accept.
              </li>
              <li>
                <b>Text only.</b> No tracks, no support, nothing attached. Those
                unlock after you accept.
              </li>
              <li>
                <b>You are not notified.</b> A request never rings, buzzes, or
                pushes to your phone.
              </li>
              <li>
                <b>They cannot tell you read it.</b> No <em>Seen</em> mark is
                sent from a request, ever.
              </li>
            </ul>
            <p>
              So you can open a request, read it fully, and walk away, and the
              person who sent it learns nothing at all.
            </p>
          </>
        ),
      },
      {
        id: 'messaging-accept',
        q: 'What happens when I accept or delete a request?',
        a: (
          <>
            <p>
              <b>Accept</b> moves the conversation into your inbox. From then on
              they can message you normally and send tracks and support, and you
              are talking like any other thread.
            </p>
            <p>
              <b>Delete</b> removes it. The sender is never told — no notice, no
              read mark, nothing that distinguishes a declined request from one
              you simply have not opened.
            </p>
            <p>
              <b>Block</b> deletes it and stops that account reaching you again.
            </p>
            <p className="help-note">
              Replying counts as accepting. If you just answer the message, the
              conversation moves to your inbox on its own — you never have to do
              both.
            </p>
          </>
        ),
      },
      {
        id: 'messaging-artists',
        q: 'How do I message an artist?',
        a: (
          <>
            <p>
              From their profile — the Message button opens a conversation with
              them. You can also start one from your inbox and search for them
              by name.
            </p>
            <p>
              If you follow each other, or you support them, you land in their
              inbox. Otherwise your first message waits in their requests,
              exactly like anyone else&rsquo;s.
            </p>
            <p>
              <b>Supporting an artist puts you in their inbox.</b> If you are
              putting money behind an artist, your message does not sit in a
              holding folder — it goes straight to them. Artists can turn this
              off, but it is on by default.
            </p>
          </>
        ),
      },
      {
        id: 'messaging-inside',
        q: 'What can I do inside a conversation?',
        a: (
          <>
            <p>Three things, beyond typing:</p>
            <ul>
              <li>
                <b>Share a track.</b> It arrives as a playable card with the
                song&rsquo;s current standing in its jurisdiction, so you are
                sending a place on the board, not just a link.
              </li>
              <li>
                <b>Send support</b> (to artists). Money and a note in the same
                message. It appears in the thread as its own bubble, and it
                counts as support exactly like sending it from a profile. Up to
                $100 a payment, and $250 a day or $500 a week in total; your
                account needs a verified phone and to be at least a week old.
              </li>
              <li>
                <b>React.</b> One emoji per message. Tapping the same one again
                removes it.
              </li>
            </ul>
            <p className="help-note">
              Tracks, support, and reactions are not available in a request.
              They unlock once the other person accepts.
            </p>
          </>
        ),
      },
      {
        id: 'messaging-control',
        q: 'Can I control who messages me?',
        a: (
          <>
            <p>
              Yes — open Messages and tap the settings button at the top. There
              are three choices:
            </p>
            <ul>
              <li>
                <b>Everyone.</b> Anyone can write; people you do not know land
                in requests. This is the default.
              </li>
              <li>
                <b>People you know.</b> Only artists you follow and listeners
                who support you. Nobody else can start a conversation with you
                at all.
              </li>
              <li>
                <b>No one.</b> Nobody new can write to you. You can still start
                conversations yourself.
              </li>
            </ul>
            <p>
              Whatever you choose, <b>anyone you have already messaged can
              always reach you</b>. Tightening this setting never cuts off a
              conversation you are already in.
            </p>
            <p className="help-note">
              The same screen holds your active status, your read receipts, the
              spam filter, and your blocked accounts.
            </p>
          </>
        ),
      },
      {
        id: 'messaging-seen',
        q: 'Can people tell when I have read a message?',
        a: (
          <>
            <p>
              In an accepted conversation, yes — a <em>Seen</em> mark appears
              under their last message once you open it. In a request, never.
            </p>
            <p>
              You can turn read receipts off in Settings, and the same is true of
              your active status. Both are <b>mutual</b>: switch receipts off and
              you stop seeing when others have read yours; switch active status
              off and you stop seeing who is online.
            </p>
            <p>
              That is deliberate. A setting that let you watch other people while
              staying invisible yourself would not be a privacy control, it would
              be an advantage.
            </p>
          </>
        ),
      },
      {
        id: 'messaging-spam',
        q: 'What stops people from spamming me?',
        a: (
          <>
            <p>Five rules, working together:</p>
            <ul>
              <li>
                <b>A verified phone number is required to send.</b> No verified
                number, no messages — the same gate as voting.
              </li>
              <li>
                <b>Strangers get one message.</b> Nobody can pile message after
                message into your requests folder.
              </li>
              <li>
                <b>That message is text only.</b> No images or attachments can
                reach you from someone you have not accepted.
              </li>
              <li>
                <b>{MESSAGE_REQUEST_DAILY_LIMIT} new people per day.</b> One
                account can only start conversations with{' '}
                {MESSAGE_REQUEST_DAILY_LIMIT} people it does not know in a day.
                Bulk outreach hits a wall quickly.
              </li>
              <li>
                <b>Bulk and low-quality messages are filtered.</b> They go to a
                separate folder rather than your requests. You can switch this
                off.
              </li>
            </ul>
            <p>
              None of this applies to people you already know. The limits exist
              at the point of first contact, which is the only place spam comes
              from.
            </p>
          </>
        ),
      },
      {
        id: 'messaging-block',
        q: 'How do I block or report someone?',
        a: (
          <>
            <p>
              Both are in the menu at the top of any conversation, and blocking
              is also offered directly on a request.
            </p>
            <p>
              <b>Blocking</b> stops messages in both directions — they cannot
              write to you and you cannot write to them until you unblock. If
              they had a request waiting, it is deleted. Your blocked accounts
              are listed in message settings and you can undo it there.
            </p>
            <p>
              <b>Reporting</b> sends the conversation to Unis for review.
              Reporting does not block on its own, so block as well if you do
              not want to hear from them while it is looked at.
            </p>
          </>
        ),
      },
      {
        id: 'messaging-broadcast',
        q: 'Why did an artist I support message me?',
        a: (
          <>
            <p>
              Artists can send one message to everyone supporting them. It
              arrives as a normal conversation, not an announcement — you can
              reply, and your reply goes to the artist alone.
            </p>
            <p>
              Only people who support that artist receive it. Blocking an artist
              stops their broadcasts along with everything else.
            </p>
          </>
        ),
      },
      {
        id: 'messaging-cant',
        q: 'Why can I not message someone?',
        a: (
          <>
            <p>There are five reasons a message will not send:</p>
            <ul>
              <li>
                <b>Your phone is not verified.</b> Add a number in Settings.
              </li>
              <li>
                <b>They only accept messages from people they know.</b> Follow
                them or support them, and you will reach them.
              </li>
              <li>
                <b>They are not accepting new messages.</b> Their inbox is
                closed to people they have not written to.
              </li>
              <li>
                <b>One of you has blocked the other.</b>
              </li>
              <li>
                <b>You have already sent them a request.</b> Wait for it to be
                accepted rather than sending again.
              </li>
            </ul>
            <p className="help-note">
              Every refusal tells you which one it was, except a block — that one
              is deliberately vague in both directions.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'comments',
    title: 'Comments',
    blurb: 'Leaving them, replying, editing, and the limits that keep threads readable.',
    status: 'published',
    articles: [
      {
        id: 'comments-who',
        q: 'Who can comment?',
        a: (
          <>
            <p>
              Anyone with a verified phone number. Comments sit behind the same
              gate as voting, for the same reason — a comment section that
              anyone can fill from a script stops being worth reading within a
              week.
            </p>
            <p>
              Reading is open to everyone. You can browse every comment on Unis
              without an account at all; you just cannot add one until you
              verify.
            </p>
          </>
        ),
      },
      {
        id: 'comments-limit',
        q: 'Why can I not comment again on this song?',
        a: (
          <>
            <p>
              You get <b>{COMMENTS_PER_TRACK}</b> comments on any one song or
              video. Once you have used them, the box closes for that track.
            </p>
            <p>
              The limit exists so no single person can dominate a track&rsquo;s
              comments. Three is enough to say something real and not enough to
              take the section over.
            </p>
            <p className="help-note">
              One exception, and it matters: <b>you can always reply underneath
              your own comment</b>, even after you have used all{' '}
              {COMMENTS_PER_TRACK}. If somebody responds to you, you are never
              locked out of answering them.
            </p>
          </>
        ),
      },
      {
        id: 'comments-replies',
        q: 'Can I reply to a reply?',
        a: (
          <>
            <p>
              No. Threads go one level deep — a comment, and replies underneath
              it. Replying to a reply puts your response under the original
              comment instead.
            </p>
            <p>
              Deeply nested threads collapse into unreadable columns on a phone,
              and the conversation drifts away from the song it is supposed to
              be about. One level keeps every reply attached to the thing that
              started it.
            </p>
          </>
        ),
      },
      {
        id: 'comments-edit',
        q: 'Can I edit or delete a comment?',
        a: (
          <>
            <p>
              Both, on your own comments, at any time. There is no window that
              closes — a typo from last year is still fixable.
            </p>
            <p>
              A deleted comment disappears from the track along with its
              replies&rsquo; context. Editing keeps the comment in place and
              simply changes what it says.
            </p>
          </>
        ),
      },
      {
        id: 'comments-artist-delete',
        q: 'Can an artist delete comments on their own song?',
        a: (
          <>
            <p>
              Yes. An artist can remove any comment on their own songs and
              videos, not just their own comments.
            </p>
            <p>
              Your page is yours. An artist should not have to wait on a
              moderation queue to take something off their own release. It only
              extends to their own media — nobody can reach into someone
              else&rsquo;s comments.
            </p>
          </>
        ),
      },
      {
        id: 'comments-length',
        q: 'Is there a length limit?',
        a: (
          <>
            <p>
              {COMMENT_MAX_LENGTH.toLocaleString()} characters, which is several
              paragraphs. Long enough for a real thought about a record, short
              enough that nobody is pasting an essay into a track page.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'waitlist',
    title: 'Waitlist and visitors',
    blurb: 'Unis opens city by city. Joining from anywhere else, what a visitor can do, and how your city opens.',
    status: 'published',
    articles: [
      {
        id: 'waitlist-why',
        q: 'Why can I not vote where I live yet?',
        a: (
          <>
            <p>
              Because Unis only works when a place is actually populated. The
              whole platform is built on local competition — awards, rankings,
              a scene voting on its own artists. Open a city with eleven people
              in it and every award is meaningless on day one.
            </p>
            <p>
              So Unis opens region by region, and a region opens when enough
              people from it have signed up to make it a real scene rather than
              an empty leaderboard.
            </p>
            <p>
              You don&rsquo;t have to wait to use it, though. Anyone outside an
              open area can join today as a visitor: the whole app, minus the
              vote.
            </p>
          </>
        ),
      },
      {
        id: 'waitlist-visitor',
        q: 'What can I do as a visitor?',
        a: (
          <>
            <p>
              Almost everything. As a visitor you can listen to every song, like
              and save, make playlists, follow people, comment and message
              anyone.
            </p>
            <p>Three things wait until your own city opens:</p>
            <ul>
              <li>
                <b>Voting.</b> Harlem votes on Harlem. Each area&rsquo;s races are
                decided by the people who live there.
              </li>
              <li>
                <b>Uploading,</b> if you&rsquo;re an artist. Your artist name is
                held, and your songs go up on day one.
              </li>
              <li><b>Your city&rsquo;s own charts.</b></li>
            </ul>
            <p>
              Your plays and likes still count for the artist: their play
              counts, their points and what they earn. They just don&rsquo;t move
              another area&rsquo;s charts or races.
            </p>
            <p className="help-note">
              Your profile shows your real city, like <b>Dallas, TX · Visitor</b>.
            </p>
          </>
        ),
      },
      {
        id: 'waitlist-threshold',
        q: 'How many people does my region need?',
        a: (
          <>
            <p>
              It depends on the size of the place. A major metro needs more
              people to feel populated than a small city does, so the bar moves
              with the market.
            </p>
            <WaitlistTiers />
            <p>
              You can see exactly where your region stands the moment you sign
              up — the live count, the target, and how many more are needed.
            </p>
          </>
        ),
      },
      {
        id: 'waitlist-signup',
        q: 'How do I join from outside Harlem?',
        a: (
          <>
            <p>
              From the visitor sign-up. You pick your state and city, choose
              whether you are a listener or an artist, and enter your email, a
              username, a password, your date of birth and the referral code of
              whoever told you about Unis. We email you a link to confirm your
              address, then you sign in.
            </p>
            <p>
              Every sign-up needs a referral code, visitors too. Everyone hears
              about Unis from someone, and that person gets the credit. A
              friend&rsquo;s code, a member&rsquo;s code, or the code on a Unis
              poster all work.
            </p>
            <p>
              You need to be 13 or older, the same as everywhere on Unis. Your
              birth date is never shown publicly. Your username is yours from
              that moment, in any capitalization.
            </p>
            <p className="help-note">
              If your city is not in the list, choose <b>Other</b> and type it
              in. It becomes its own region with its own count, so small towns
              are not stuck waiting behind a metro they do not belong to.
            </p>
          </>
        ),
      },
      {
        id: 'waitlist-held',
        q: 'Why does it say I am on the list instead of letting me in?',
        a: (
          <>
            <p>
              Sometimes Unis lets out-of-town visitors in a few at a time, so the
              app stays fast for everyone while it grows. When that&rsquo;s on,
              your username, your code and your place in your city&rsquo;s count
              are all held, and we email you the moment you&rsquo;re in.
            </p>
            <p>
              Confirm your email in the meantime, so you can sign in as soon as
              that email arrives.
            </p>
          </>
        ),
      },
      {
        id: 'waitlist-faster',
        q: 'Can I make my region open faster?',
        a: (
          <>
            <p>
              Yes, and this is the only thing that actually moves it. You get a
              referral code when you join. Everyone who signs up with it counts
              toward your region&rsquo;s total.
            </p>
            <p>
              There is no queue position to climb and no way to skip ahead
              alone — a region opens for everyone at once or not at all. The
              only lever is bringing more of your city with you.
            </p>
            <p>
              Codes look like <b>UNIS-XXXXXX</b>, and they deliberately leave
              out characters that are easy to confuse, so a code read aloud or
              written down still works.
            </p>
          </>
        ),
      },
      {
        id: 'waitlist-notified',
        q: 'How will I know when my region opens?',
        a: (
          <>
            <p>
              Email, the moment it opens. The day it does, your vote turns on
              with nothing to redo. Your email is only used for your account and
              for that news — no newsletters, and your details are not passed to
              anyone else.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'jurisdiction',
    title: 'Jurisdictions',
    blurb: 'Your place on Unis, and what it decides.',
    status: 'published',
    articles: [
      {
        id: 'jurisdiction-what',
        q: 'What is a jurisdiction?',
        a: (
          <>
            <p>
              A place, and your place on Unis. Every listener and every artist
              belongs to one — a neighborhood, not a city — and each neighborhood
              sits inside a larger one, all the way up to Unis itself.
            </p>
            <JurisdictionLadder />
            <p>
              This is the idea the rest of the platform is built on. Music is
              local before it is anything else, and a neighborhood is a real
              scene in a way that a country is not.
            </p>
          </>
        ),
      },
      {
        id: 'jurisdiction-mine',
        q: 'How is my jurisdiction decided?',
        a: (
          <>
            <p>
              From the address you give when you create your account, or the
              area you choose. Unis finds the most specific neighborhood that
              contains it — not the city, not the state, the smallest place you
              actually belong to.
            </p>
            <p>
              Before you go on, sign-up asks you to confirm that you live there,
              because it&rsquo;s permanent. Not from Harlem? You can join from
              your own city as a visitor instead.
            </p>
            <p className="help-note">
              You can see yours at the top of the sidebar at any time. Tapping it
              opens your jurisdiction&rsquo;s page.
            </p>
          </>
        ),
      },
      {
        id: 'jurisdiction-does',
        q: 'What does my jurisdiction decide?',
        a: (
          <>
            <p>Four things, and they are the four that matter most:</p>
            <ul>
              <li>
                <b>Where you can vote.</b> Your own neighborhood, and every
                jurisdiction above it.
              </li>
              <li>
                <b>Which awards you compete for,</b> if you are an artist. Your
                neighborhood&rsquo;s, and every one above it.
              </li>
              <li>
                <b>Which leaderboards you appear on.</b> You are ranked in each
                place you belong to, separately.
              </li>
              <li>
                <b>What you see first.</b> Your feed and the Find page lead with
                what is happening where you are.
              </li>
            </ul>
          </>
        ),
      },
      {
        id: 'jurisdiction-upward',
        q: 'Why can I vote in places I do not live?',
        a: (
          <>
            <p>
              You cannot — but the places above you count as yours. Your city
              contains your neighborhood, your state contains your city, and Unis
              contains everything, so all of them are places you are genuinely
              part of.
            </p>
            <p>
              What you cannot do is vote sideways. A neighborhood you do not
              belong to is closed to you, however close it is, and that is what
              keeps a local award local.
            </p>
          </>
        ),
      },
      {
        id: 'jurisdiction-page',
        q: 'What is on a jurisdiction page?',
        a: (
          <>
            <p>
              What that place is listening to. Its song of the week, its leading
              artists and songs, and its full record of past winners going back
              as far as the place has existed on Unis.
            </p>
            <p>
              Any jurisdiction is open to browse, whether you belong to it or
              not. You just cannot vote there.
            </p>
          </>
        ),
      },
      {
        // ⚠ VERIFY BEFORE SHIPPING. There is no endpoint that changes a user's
        // jurisdiction after registration — `setJurisdiction` is only called in
        // UserController.register. This copy is written to be true either way
        // (it does not promise self-service and does not rule it out), but if
        // you intend to add a move flow, rewrite this rather than shipping it
        // as the permanent answer.
        id: 'jurisdiction-change',
        q: 'Can I change my jurisdiction?',
        a: (
          <>
            <p>
              No. Your jurisdiction is set once, when you create your account,
              and it stays put after that. If the wrong one was picked, the only
              fix is deleting your account, and you&rsquo;d lose your username
              (it stays reserved forever), the credit for whoever referred you,
              the artist you support, your points and playlists, and any earnings
              under $50.
            </p>
            <p>
              It is deliberately not a switch you can flip. If people could
              change neighborhood freely, anyone could move into whichever race
              they were most likely to win, and every local award would stop
              meaning anything.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'referrals',
    title: 'Referrals',
    blurb: 'Your code, the three levels, and what inviting someone is actually worth.',
    status: 'published',
    articles: [
      {
        id: 'referrals-code',
        q: 'Where is my referral code?',
        a: (
          <>
            <p>
              You already have one. Unis generates it the moment you create your
              account — your username, a dash, and five random
              characters. Anyone who signs up with it is permanently linked to
              you.
            </p>
            <p>
              It never expires, there is no cap on how many people can use it,
              and you cannot lose it.
            </p>
          </>
        ),
      },
      {
        id: 'referrals-levels',
        q: 'What are the three levels?',
        a: (
          <>
            <p>
              Referrals pay three steps down, not one. Every month Unis shares
              what it took in with the community, divided by listening. Part of
              each person&rsquo;s share goes to the person who invited them, the
              person who invited <em>that</em> person, and one step further back
              again.
            </p>
            <RevenueSplit />
            <p>
              So you earn from people you have never met. Invite one person who
              turns out to be a connector, and their whole branch adds to your
              monthly share for as long as they keep listening.
            </p>
            <p className="help-note">
              The chain stops at three. Nothing reaches a fourth step, and there
              is no arrangement where inviting people is your only reason to be
              here.
            </p>
          </>
        ),
      },
      {
        id: 'referrals-points',
        q: 'Do I get points for referring someone?',
        a: (
          <>
            <p>
              Yes, the moment they sign up — separate from any money their
              listening later brings you. Points land immediately; money arrives
              once a month, when each month is closed.
            </p>
            <p>
              A referral is one of the largest single point awards a listener
              can earn outside of curating, because bringing a real person into
              a local scene is worth more than any single play.
            </p>
            <p className="help-note">
              If they delete their account within 30 days of joining, those
              points come off again.
            </p>
          </>
        ),
      },
      {
        id: 'referrals-when',
        q: 'When do I start earning from someone I referred?',
        a: (
          <>
            <p>
              From the day they start listening. Their plays count straight
              away, and your part of their share arrives when that month is
              closed — usually in the second half of the following month, once
              Unis has been paid for it.
            </p>
            <p>
              Three things can stop it. <b>They have to be signed in</b> — a
              signed-out visitor&rsquo;s plays count for nobody. <b>Their phone
              has to be verified</b> — plays from accounts without a verified
              phone don&rsquo;t count, which is what stops anyone from farming
              the share with fake accounts. And <b>your phone has to be
              verified</b>, or your part stays with Unis.
            </p>
            <p className="help-note">
              Plays of their own songs don&rsquo;t count, and each person counts
              for at most 50 plays a day, so nobody can inflate a share by
              leaving music running.
            </p>
          </>
        ),
      },
      {
        id: 'referrals-nocode',
        q: 'What if I forgot to enter a code when I signed up?',
        a: (
          <>
            <p>
              Then no referrer was recorded, and that cannot be changed
              afterward. The link is made once, at signup, from the code in the
              form.
            </p>
            <p>
              An unclaimed referral share stays with Unis. It is not reassigned
              and it does not roll to anyone else.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'supporter',
    title: 'Supporting an artist',
    blurb: 'Choosing one, switching later, and why the change waits for the 1st.',
    status: 'published',
    articles: [
      {
        id: 'supporter-what',
        q: 'What does supporting an artist mean?',
        a: (
          <>
            <p>
              One artist shares in your presence on Unis. Every month, 15% of
              your slice of the Community Share — your share of the pot, based
              on your signed-in listening — goes to them. Not to you, not to the platform alone,
              to a specific artist you picked.
            </p>
            <p>
              You choose when you sign up and you always have one. It costs you
              nothing beyond being here, which is the whole idea: listening is
              already the contribution.
            </p>
          </>
        ),
      },
      {
        id: 'supporter-choose',
        q: 'Who can I support?',
        a: (
          <>
            <p>
              Any artist on Unis, anywhere — you are not limited to your own
              jurisdiction. The one person you cannot support is yourself, if
              you are an artist.
            </p>
            <p>
              Most people back somebody local, and that is what keeps money
              circulating inside a scene rather than draining out of it. But the
              choice is genuinely yours.
            </p>
          </>
        ),
      },
      {
        id: 'supporter-switch',
        q: 'Can I switch artists?',
        a: (
          <>
            <p>
              Whenever you like, but the change takes effect on the <b>1st of
              next month</b>, not immediately. Until then your current artist
              stays effective and keeps earning.
            </p>
            <p>
              Your first-ever pick is the exception — that one takes effect
              straight away, because there is nobody being switched away from.
            </p>
            <p className="help-note">
              A queued change is visible on your profile until it lands, and you
              can cancel it or pick somebody else right up until the 1st. The
              last choice standing at the month boundary is the one that takes.
            </p>
          </>
        ),
      },
      {
        id: 'supporter-why-wait',
        q: 'Why does switching wait until the 1st?',
        a: (
          <>
            <p>
              So artists can count on the month they are in. If support could
              move mid-month, an artist&rsquo;s income would swing daily and
              nobody could plan around it.
            </p>
            <p>
              Nothing you have already earned for an artist is ever taken back.
              Every play is stamped with whoever was effective at that moment,
              so a departing artist keeps their share of every play from the
              time they were yours. The switch changes the future, never the past.
            </p>
          </>
        ),
      },
      {
        id: 'supporter-artist-side',
        q: 'What do I get as an artist when someone supports me?',
        a: (
          <>
            <p>
              Points immediately, and income for as long as they stay. Each new
              supporter adds 5 to your score — once per person, so someone who
              leaves and comes back doesn&rsquo;t pay it twice — and from then
              on 15% of their monthly slice of the Community Share comes to
              you, based on their listening.
            </p>
            <p>
              This is the most durable income on Unis. A play is one moment; a
              supporter is somebody quietly adding to your monthly share every
              time they listen.
            </p>
            <p className="help-note">
              Your phone has to be verified for any of it to reach you. Without
              it the listening still counts, but your part stays with Unis.
            </p>
          </>
        ),
      },
      {
        id: 'supporter-leaves',
        q: 'What if the artist I support leaves Unis?',
        a: (
          <>
            <p>
              Your support ends the moment they leave. If you had already picked
              your next artist for the 1st, that switch happens right away.
              Otherwise pick a new one whenever you&rsquo;re ready — it starts
              immediately, with no wait for the 1st.
            </p>
            <p>
              Until you pick, the supporter share of your listening goes to
              Unis. It starts going to your new artist as soon as you choose.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'payouts',
    title: 'Earnings and payouts',
    blurb: 'Where the money comes from, who it goes to, and how you get paid.',
    status: 'published',
    articles: [
      {
        id: 'payouts-source',
        q: 'Where does the money come from?',
        a: (
          <>
            <p>Two places, and they never mix.</p>
            <p>
              <b>Money that is already an artist&rsquo;s</b> &mdash; a song
              someone buys from them, support someone sends them &mdash; goes
              straight to that artist, minus Unis&rsquo;s fee. It is never
              pooled or shared with anyone else.
            </p>
            <p>
              <b>Money that is Unis&rsquo;s own</b> &mdash; advertising,
              sponsorships and anything else Unis earns, plus what Unis keeps
              from its fees after the card company&rsquo;s cut &mdash; goes into
              one pot each month. That pot is the Community Share. After the
              month ends and Unis has actually been paid for it, the pot is
              divided by listening, to a fixed formula.
            </p>
            <p>
              You have to be signed in, with a verified phone number, for your
              listening to count. Nobody is paid for seeing or clicking ads.
            </p>
          </>
        ),
      },
      {
        id: 'payouts-slice',
        q: 'What exactly is the 15% (or the 10%, 5% and 2%) a percentage of?',
        a: (
          <>
            <p>Of a listener&rsquo;s <b>slice</b> of that month&rsquo;s pot. It works in two steps:</p>
            <ul>
              <li>
                <b>Every listener gets a slice.</b> The pot is divided by
                counted plays: your slice is the pot &times; your plays &divide;
                everyone&rsquo;s plays that month.
              </li>
              <li>
                <b>Each slice is split.</b> 15% goes to the artist that listener
                supports; 10%, 5% and 2% go to the three people above them in
                the referral chain; the rest stays with Unis.
              </li>
            </ul>
            <p>
              An example. Say the pot is $1,000 and Unis counted 100,000 plays
              that month. Maya made 500 of them, so her slice is $5.00. Her
              artist gets 75&cent;, whoever invited her gets 50&cent;, the next
              two up get 25&cent; and 10&cent;, and Unis keeps $3.40. An artist
              with 200 supporters who listen like Maya earns $150 that month.
            </p>
            <p className="help-note">
              A play counts when you&rsquo;re signed in with a verified phone
              number, it&rsquo;s someone else&rsquo;s song, and you&rsquo;re
              under 50 counted plays for the day. Unis staff and test accounts
              don&rsquo;t count.
            </p>
          </>
        ),
      },
      {
        id: 'payouts-one-source',
        q: 'If Unis only earned money from one thing, who does it go to?',
        a: (
          <>
            <p>
              Everyone in the Community Share, the same way. The pot doesn&rsquo;t
              care where its money came from: if ads were Unis&rsquo;s only
              income one month, the pot is the ad money; if it was a sponsor,
              it&rsquo;s that.
            </p>
            <p>
              Each person&rsquo;s slice depends on the whole pot and on
              listening &mdash; not on what they personally bought, saw or did.
              Buying a song from an artist doesn&rsquo;t pay that buyer&rsquo;s
              referrers; the artist keeps their part, and only Unis&rsquo;s small
              margin joins the pot.
            </p>
          </>
        ),
      },
      {
        id: 'payouts-split',
        q: 'Who gets paid from my listening?',
        a: (
          <>
            <p>
              Never you: the artist you support, whoever invited you to Unis,
              and the two people above them in the chain.
            </p>
            <RevenueSplit />
            <p>
              You cannot earn from your own listening. That is deliberate — it
              removes any reason to farm your own plays, and it means the money
              moves outward through the community instead of in a circle.
            </p>
          </>
        ),
      },
      {
        id: 'payouts-sales-fee',
        q: 'How much does Unis take when someone buys my song or supports me?',
        a: (
          <>
            <p>
              10% &mdash; or, on smaller amounts, just enough to cover the card
              company&rsquo;s fee plus one cent, whichever is higher. The buyer
              pays your price and nothing more; you get the rest.
            </p>
            <FeeExamples />
            <p>
              Why the floor? Card companies charge about 30&cent; on every
              payment, whatever its size. On a $1.99 song, 10% is 20&cent;
              &mdash; less than the card fee &mdash; so Unis would lose money on
              every small sale. Under about $4.35, Unis takes the card fee plus
              1&cent; and nothing more; from about $4.35 up it&rsquo;s a flat
              10%.
            </p>
            <p className="help-note">
              The lowest price you can set is {formatCents(MIN_SONG_PRICE_CENTS)} &mdash;
              5&cent; under the iTunes Store&rsquo;s 99&cent; songs &mdash; so
              your music can always be cheapest on Unis.
            </p>
            <p>
              What Unis keeps after the card fee is Unis&rsquo;s own money, so
              it joins the Community Share pot like the rest of Unis&rsquo;s
              income. Your part never does.
            </p>
          </>
        ),
      },
      {
        id: 'payouts-artist',
        q: 'What is a supported artist?',
        a: (
          <>
            <p>
              The artist who earns from your listening. You choose one when you
              sign up, and you keep one from then on — this is the mechanism that keeps
              money circulating locally instead of pooling at the top.
            </p>
            <p>
              You can switch whenever you like, but the change takes effect at
              the end of the pay period, not immediately. That protects the
              artist you were supporting from losing income they had already
              earned.
            </p>
            <p className="help-note">
              If your supported artist leaves Unis, your support ends and you
              pick a new one — it starts right away, with no wait for the end of
              the pay period. Until you do, that share goes to Unis.
            </p>
          </>
        ),
      },
      {
        id: 'payouts-referrer',
        q: 'What if the person who invited me leaves?',
        a: (
          <>
            <p>
              Their own share goes to Unis from then on. It isn&rsquo;t passed
              to anyone else. Everyone else in the chain keeps theirs: the
              people above them still earn their levels from your listening.
            </p>
            <p>
              Your supported artist keeps earning either way. That part of the
              split is never affected by what happens to your referrer.
            </p>
          </>
        ),
      },
      {
        id: 'payouts-getting-paid',
        q: 'How do I actually get paid?',
        a: (
          <>
            <p>
              Through Stripe. Connect a Stripe account from the Earnings page.
              Two kinds of money land there:
            </p>
            <ul>
              <li>
                <b>Song sales and support</b> go to your Stripe account the
                moment someone pays.
              </li>
              <li>
                <b>Community Share</b> builds up in your Unis balance once a
                month, when a month is closed. Once it reaches <b>$50</b> you can
                withdraw it to your Stripe account; below that it keeps
                accruing.
              </li>
            </ul>
            <p>
              Stripe then pays everything in your Stripe account to your bank
              once a month, on the 1st. Unis covers Stripe&rsquo;s payout fees.
            </p>
            <p className="help-note">
              A month is closed after Unis has been paid for it. Ad networks pay
              in the second half of the following month, so October&rsquo;s share
              usually lands in late November.
            </p>
            <p>
              You will need a verified phone number for Community Share money
              to reach you at all, so add one before you start building a
              balance.
            </p>
          </>
        ),
      },
      {
        id: 'payouts-taxes',
        q: 'Will I get a tax form?',
        a: (
          <>
            <p>
              If you&rsquo;re paid enough in a year, yes. Unis files them through
              Stripe, as the law requires:
            </p>
            <ul>
              <li>
                <b>Community Share money</b> you withdraw: usually a Form
                1099-MISC once it reaches $2,000 in a calendar year.
              </li>
              <li>
                <b>Song sales and support</b>: a Form 1099-K once they pass
                $20,000 and 200 payments in a calendar year.
              </li>
            </ul>
            <p>
              Stripe collects your tax details (your SSN or EIN) when you set up
              payouts, and may email you to confirm them and to deliver your
              forms electronically early the following year. Some states report
              at lower amounts.
            </p>
            <p className="help-note">
              With or without a form, the money is income. Keep your own records,
              and ask a tax professional if you&rsquo;re unsure what you owe.
            </p>
          </>
        ),
      },
      {
        id: 'payouts-plus',
        q: 'How does Unis Plus pay artists?',
        a: (
          <>
            <p>
              Unis Plus is the ad-free plan. Each month, a subscriber&rsquo;s
              $4.99 is shared like this:
            </p>
            <ul>
              <li>
                <b>Half to the artist they support</b>, whatever they played:
                $2.50 of every $4.99. Ten supporters on Plus is $25 a month,
                for every month they stay subscribed and your account can be
                paid.
              </li>
              <li>
                <b>Stripe&rsquo;s card and billing fees</b>: about 49&cent;.
              </li>
              <li>
                <b>Half of what&rsquo;s left to the artists they played</b>,
                split by their counted plays (the same 50-a-day rule as the
                Community Share; your own songs don&rsquo;t count). That&rsquo;s
                $1.00 on a $4.99 month. Their supported artist gets part of
                this too when they play them.
              </li>
              <li>
                <b>The other half to the Community Share</b>: $1.00.
              </li>
            </ul>
            <p>
              If a subscriber played nobody that month, the played
              artists&rsquo; half goes to the artist they support too, so
              they get $3.50. If they support nobody, or their artist
              can&rsquo;t be paid, that $2.50 follows their plays instead.
            </p>
            <p>
              It&rsquo;s credited to your Earnings balance when the month is
              closed, shown as &ldquo;Unis Plus&rdquo;, and paid out with the
              rest of your balance. To be paid you need the same things as the
              Community Share: a live account and a verified phone number.
            </p>
          </>
        ),
      },
      {
        id: 'payouts-coming',
        q: 'What about audio ads?',
        a: (
          <>
            <p>
              Audio ads aren&rsquo;t live yet. When they arrive, 60% of the net
              revenue from ads played with your songs goes to you, and
              Unis&rsquo;s 40% joins the Community Share pot.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'plus-ads',
    title: 'Unis Plus, ads and sponsors',
    blurb: 'The ad-free plan, what the ads on Unis are, and how a local business can sponsor Unis.',
    status: 'published',
    articles: [
      {
        id: 'plus-what',
        q: 'What is Unis Plus?',
        a: (
          <>
            <p>
              Unis Plus removes every ad on Unis for your account, on every
              device you sign in on. It&rsquo;s $4.99 a month, paid by card on
              Stripe&rsquo;s secure page. Half of it, $2.50, goes to the artist
              you support, no matter what you play. Of the rest after
              Stripe&rsquo;s fees, $1.00 goes to the artists you play that
              month and $1.00 to the Community Share.
            </p>
            <p>
              Get it from <b>Unis Plus</b> in the menu. It turns on as soon as
              the payment goes through.
            </p>
          </>
        ),
      },
      {
        id: 'plus-cancel',
        q: 'How do I cancel, or change my card?',
        a: (
          <>
            <p>
              Open <b>Unis Plus</b> and press <b>Manage plan</b>. Stripe&rsquo;s
              page lets you change your card, see receipts, or cancel.
            </p>
            <p>
              Canceling stops the next payment. Plus stays on until the end of
              the month you already paid for; there are no refunds for part of a
              month. Deleting your Unis account cancels Plus too.
            </p>
            <p className="help-note">
              If a payment fails, Stripe tries your card again over the next few
              days and Plus stays on meanwhile. If it still can&rsquo;t be
              charged, Plus ends and ads come back.
            </p>
          </>
        ),
      },
      {
        id: 'ads-what',
        q: 'What are the ads on Unis?',
        a: (
          <>
            <p>
              Some pages have one ad space, labeled so you always know what it
              is:
            </p>
            <ul>
              <li>
                <b>Sponsored &middot; Local</b> &mdash; a Harlem business that
                booked a week with Unis.
              </li>
              <li>
                <b>Advertisement</b> &mdash; an ad from Google.
              </li>
              <li>
                <b>From Unis</b> &mdash; Unis&rsquo;s own card, when there&rsquo;s
                no ad to show.
              </li>
            </ul>
            <p>
              There are no ads in Messages, Earnings, Settings, Help, or while
              you vote. Nobody is paid for seeing or tapping an ad; the money
              Unis makes from ads joins the Community Share pot.
            </p>
          </>
        ),
      },
      {
        id: 'sponsor-how',
        q: 'How can my business sponsor Unis?',
        a: (
          <>
            <p>
              Go to the Sponsor Harlem page (or scan a Unis sponsor QR code).
              Pick Uptown, Downtown or all of Harlem and a week, add your logo,
              one line and a link, and pay by card. One neighborhood is $25 a
              week; all of Harlem is $40.
            </p>
            <p>
              Unis reviews every sponsorship within one business day. If it
              can&rsquo;t run, you get a full refund. It runs from Monday of your
              week, and the day after it ends we email you how many times it was
              shown and tapped.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: 'deleting',
    title: 'Deleting things',
    blurb: 'What happens to your account, your money, songs and usernames when something is deleted.',
    status: 'published',
    articles: [
      {
        id: 'deleting-account',
        q: 'What happens when I delete my account?',
        a: (
          <>
            <p>
              Your profile comes down, and your songs, videos, photos, likes,
              follows, comments and playlists are removed. Your contact details
              are wiped, so you can come back later with the same email — as a
              new account.
            </p>
            <p>
              Some things stay, because they belong to other people too. Votes
              and plays you already made stay in results decided before you
              left, without your details; they stop counting in any race that
              is still open. Messages you sent stay in the other person&rsquo;s
              inbox. Songs of yours that won awards stay in the winners history.
            </p>
            <p>
              If people support you, their support ends and they pick a new
              artist. If you joined less than 30 days ago, the points your
              sign-up gave others come off: your referrer&rsquo;s bonus and the
              5 points your supported artist got.
            </p>
            <p>
              If you have Unis Plus, it&rsquo;s canceled within the hour, so
              you&rsquo;re never charged again.
            </p>
            <p className="help-note">
              There is no undo. Deleting is permanent.
            </p>
          </>
        ),
      },
      {
        id: 'deleting-money',
        q: 'What happens to money I am owed?',
        a: (
          <>
            <p>
              Nothing is lost by accident. While a payout is on its way to your
              bank, you can&rsquo;t delete your account. If you have $50 or more
              waiting, cash it out from Earnings first.
            </p>
            <p>
              A balance under $50 can&rsquo;t be paid out, so deleting your
              account gives it up. Unis shows you the exact amount and asks you
              to confirm before anything happens.
            </p>
            <p>
              Money you earned for other people stays theirs. Shares already
              paid to your supported artist and the people who referred you are
              not taken back.
            </p>
          </>
        ),
      },
      {
        id: 'deleting-song',
        q: 'What happens when a song is removed?',
        a: (
          <>
            <p>
              An artist can remove their own songs, and Unis removes songs for
              copyright takedowns. A removed song leaves the artist&rsquo;s page,
              the charts, every playlist and every open vote straight away.
              Nobody can play, like, comment on, vote for or buy it.
            </p>
            <p>
              It stays in the history. If it won an award, the winners history
              still shows it by title and artist, and a past leaderboard shows
              its race as it stood when it closed. It no longer counts toward
              the artist&rsquo;s trophy count.
            </p>
            <p>
              If it&rsquo;s waiting in your queue, Unis skips it when it gets
              there and takes it out of the queue.
            </p>
            <p className="help-note">
              Titles aren&rsquo;t reserved — another song can use the same name,
              and the artist can upload the song again.
            </p>
          </>
        ),
      },
      {
        id: 'deleting-username',
        q: 'Can someone take a username after its owner leaves?',
        a: (
          <>
            <p>
              No. A username belongs to one account forever, including after
              that account is deleted, so nobody can pose as a past winner.
            </p>
            <p>
              Capitalization doesn&rsquo;t make a new name: if
              &ldquo;Kingpin&rdquo; exists, &ldquo;kingpin&rdquo; is taken. Names
              reserved on the waitlist count too.
            </p>
          </>
        ),
      },
    ],
  },
];

export default HELP_SECTIONS;