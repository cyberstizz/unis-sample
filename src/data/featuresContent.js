// src/data/featuresContent.js
//
// The public Features page (/features), linked from the Help center and open
// to everyone, even before launch. Everything on the page comes from here.
//
// CHAPTERS: each one is a "track" on the page. The first three features of a
// chapter are shown big; the rest go in its "Also in this chapter" list.
// `visual` picks what sits beside the big three:
//   'shots'    the screenshots of the big three (phones)
//   'mix'      the Unis Mix waveforms      'lyrics'   lyrics, quality and EQ
//   'money'    the money figures           'anywhere' the device tiles
//   'themes'   colour swatches that re-colour the page
//   'spec'     the under-the-hood list
// `ladder: true` adds the six-award ladder under the chapter.
//
// ADDING A FEATURE: add a line to its chapter. `isNew: true` shows a New tag.
//
// SCREENSHOTS: `shot` is a file name in /public/features/. A screenshot that
// isn't there yet simply doesn't show; the words stand on their own until it
// is. So to show a finished feature, save its screenshot under that exact
// name (or change the name here to match your file: .jpg, .png and .webp all
// work). `caption` is the line under a big phone screenshot; keep it 3 to 6
// words. Phone screenshots: portrait, taken from the home-screen app so no
// browser bar shows. The frame trims the phone's clock bar and bottom bar.

export const FEATURE_CHAPTERS = [
  {
    id: 'local',
    kicker: "Local",
    title: "Hear your neighborhood first",
    em: "neighborhood",
    blurb: "Music from where you live, ranked by the people who live there.",
    visual: 'shots',
    features: [
      { t: "Know what your area is playing right now", d: "Home shows the top songs in your area live, with new music from the artists you follow underneath.", shot: 'local-home.jpg', caption: "What your area is playing" },
      { t: "Discover by sound, not only by name", d: "Browse genres, subgenres and moods with your area first, and every song suggests similar ones.", shot: 'local-discover.jpg', caption: "Discover by genre and mood" },
      { t: "Explore the whole map", d: "Every area on one map, with its top artists and songs, a genre filter and a random pick, plus charts and a full history of winners.", shot: 'local-map.jpg', caption: "Every area on one map" },
      { t: "Find the artists on your block", d: "Every artist and listener belongs to a real area, from Uptown and Downtown Harlem up through Harlem, Manhattan, New York City and all of Unis." },
      { t: "See who’s playing near you", d: "Shows from Unis artists with the venue, date and a ticket link. Venue pages for the local spots, a This week near you list, and show pins on the map.", isNew: true, shot: 'local-shows.jpg', caption: "Shows near you" },
      { t: "Search that forgives typos", d: "Find songs, artists, listeners and playlists even when you spell them wrong." },
    ],
  },
  {
    id: 'finds',
    kicker: "For you",
    title: "Music that finds you",
    em: "finds",
    blurb: "Fresh mixes every week, and an app you can simply ask.",
    visual: 'shots',
    features: [
      { t: "Unis Weekly, every Monday", d: "Thirty songs from your area and the areas around it that you haven’t heard yet, waiting every Monday morning. Save the ones you love before it refreshes.", isNew: true, shot: 'finds-weekly.jpg', caption: "Unis Weekly" },
      { t: "Describe it, get a playlist", d: "Type a mood, a memory or a scene, like “rainy Sunday on Lenox”, and Unis builds the playlist from moods, tempo, key, your area and the votes. Keep it local, and refresh it every week if you like. Free.", isNew: true, shot: 'finds-describe.jpg', caption: "Describe it" },
      { t: "Just ask Unis", d: "Type or say what you want: “who’s winning in Harlem this week?”, “play something like this but slower”, “how many songs have I voted on?”. Unis plays, queues, saves and answers from its own live data. Free.", isNew: true, shot: 'finds-ask.jpg', caption: "Ask Unis" },
      { t: "Fresh Friday", d: "Every Friday, the new songs from artists you follow plus the newest releases in your area, in one playlist.", isNew: true, shot: 'finds-friday.jpg' },
      { t: "Swipe to sample", d: "A vertical feed of motion covers and 30-second cuts from your area. Like it, vote for it or save it right from the clip, or jump to the full song.", isNew: true, shot: 'finds-samples.jpg' },
    ],
  },
  {
    id: 'vote',
    kicker: "Vote",
    title: "Your vote decides who rises",
    em: "decides",
    blurb: "Listeners pick the winners, not editors.",
    visual: 'shots',
    ladder: true,
    features: [
      { t: "Watch the race live", d: "See where everyone stands while a race is still open, and your rank from your area to all of Unis.", shot: 'vote-race.jpg', caption: "The race, live" },
      { t: "Wins worth sharing", d: "Every win gets its own card and page. The newest winner in your area is announced once when you open Unis.", shot: 'vote-award.jpg', caption: "Every win gets a page" },
      { t: "Something to win every day", d: "Song and Artist of the Day, Week, Month, Quarter, Half-year and Year, in every area. Each race closes at its own local midnight, with results right away." },
      { t: "One vote, counted all the way up", d: "A vote counts in every race you share with the artist, from your area to all of Unis." },
      { t: "One person, one vote", d: "Voting, earning and commenting need a verified phone number." },
    ],
  },
  {
    id: 'listen',
    kicker: "Listen",
    title: "A player that feels as good as it sounds",
    em: "feels",
    blurb: "Smooth transitions, even volume, and controls the big apps don’t have.",
    visual: 'mix',
    features: [
      { t: "Songs that flow like a DJ set", d: "Unis Mix lines the next song up on the beat, matches its tempo without changing its pitch, and only overlaps outros, so no verse gets cut. Albums still play gapless.", isNew: true, shot: 'listen-mix.jpg', caption: "Unis Mix in Now Playing" },
      { t: "See the mix happen", d: "Now Playing shows both songs’ waveforms, the mix window and the volume curves as it happens. Tap a style to change how the next song comes in.", isNew: true },
      { t: "No more volume jumps", d: "Every song plays at about the same volume, Quiet, Normal or Loud. A whole release is levelled as one, and nothing is pushed past its peaks.", isNew: true },
      { t: "Covers that move with the music", d: "Some songs have a motion cover: a short loop in place of the artwork that plays while the song plays, keeps time with the beat and freezes when you pause. Turn it off any time in Playback.", isNew: true },
      { t: "The music keeps going, or stops when you say", d: "When your queue ends, similar music keeps playing, local artists first. The sleep timer fades out after 5 to 60 minutes or at the end of the song.", isNew: true, shot: 'listen-sleep.jpg' },
      { t: "Made for your pocket", d: "Pocket Lock stops accidental taps. Controls show on your lock screen, the mini player takes on the artwork’s colours, and lyrics follow the song line by line." },
      { t: "A logo that dances", d: "The Unis logo pops on every kick, snare and hi-hat of what you’re playing, and calms down for anyone who asks for less motion." },
    ],
  },
  {
    id: 'lyrics',
    kicker: "Lyrics & sound",
    title: "Every word, every detail",
    em: "word",
    blurb: "Lyrics that follow the song, the story behind it, and sound the way you like it.",
    visual: 'lyrics',
    features: [
      { t: "The words, right under the art", d: "The line being sung shows under the cover while the song plays. Tap it to open the full lyrics, timed line by line.", isNew: true, shot: 'lyrics-line.jpg', caption: "Lyrics under the art" },
      { t: "Sing it word for word", d: "Words light up the moment they’re sung. Turn on Sing and slide the lead vocal down to take the mic yourself.", isNew: true, shot: 'lyrics-sing.jpg', caption: "Sing mode" },
      { t: "The story behind the song", d: "Who wrote it, produced it, featured on it and what it samples, each linking to their Unis page, plus the artist’s own note on how it came together.", isNew: true, shot: 'song-credits.jpg', caption: "Credits and the story" },
      { t: "Lyrics in your language", d: "A translation under every line, starting with English and Spanish, and a pronunciation guide for singing along.", isNew: true, shot: 'lyrics-translate.jpg' },
      { t: "Find it by a line", d: "Remember a lyric but not the title? Type the line into search.", isNew: true, shot: 'search-lyrics.jpg' },
      { t: "Choose your quality", d: "Auto, Data saver, High or Lossless, set separately for Wi-Fi and mobile data. Songs uploaded lossless carry a Lossless badge.", isNew: true, shot: 'sound-quality.jpg' },
      { t: "Shape the sound", d: "A five-band equalizer with presets like Bass boost, Vocal and Late night, working alongside levelling.", isNew: true, shot: 'sound-eq.jpg' },
    ],
  },
  {
    id: 'queue',
    kicker: "Queue",
    title: "Your music, organised",
    em: "organised",
    blurb: "A queue that respects you, and a library that remembers.",
    visual: 'shots',
    features: [
      { t: "Playing something never wipes your queue", d: "Play it now or add it to the end. Playlists join your queue as a group you can see, move and remove.", shot: 'queue.jpg', caption: "A queue that respects you" },
      { t: "Pick up where you left off", d: "Your queue and your place in the song survive a refresh. Recently played follows you to every device, and Jump back in sits at the top of the Feed.", isNew: true },
      { t: "Shuffle that’s actually random", d: "A true Fisher–Yates shuffle: every order is equally likely and nothing repeats." },
      { t: "Every like in one place", d: "Liked Songs, with search, sorting and genre filters that change what Play and Shuffle actually play.", isNew: true, shot: 'queue-liked.jpg' },
      { t: "Know what’s coming next", d: "Each upcoming song in the queue shows how it will come in, like “Bass swap in 0:12”.", isNew: true },
      { t: "Skip what you never want to hear", d: "Block a song and Unis skips it. Like a queue? Save it as a playlist." },
    ],
  },
  {
    id: 'playlists',
    kicker: "Playlists",
    title: "Playlists worth sharing",
    em: "sharing",
    blurb: "Make them, mix them, build them together.",
    visual: 'shots',
    features: [
      { t: "Turn any playlist into a mix", d: "Switch on Mix and every song blends into the next, with each transition and each song’s tempo shown right in the list.", isNew: true, shot: 'playlist-mix.jpg', caption: "Any playlist becomes a mix" },
      { t: "Edit every transition", d: "The Mix editor puts both songs’ waveforms in front of you: pick the style, the length in bars and the start point, preview it, save it. Free for everyone.", isNew: true, shot: 'playlist-editor.jpg', caption: "The Mix editor" },
      { t: "Playlists with friends", d: "Invite friends by link or from Messages to add and remove songs, approve who can join, and react to each other’s picks.", isNew: true, shot: 'playlist-friends.jpg', caption: "Built together" },
      { t: "Make them yours", d: "Name, description, cover image and order are all editable, and you decide who sees each playlist." },
      { t: "Build them together", d: "Anyone can suggest a song to a community playlist and listeners vote it in. Save anyone’s playlist to your library." },
    ],
  },
  {
    id: 'social',
    kicker: "Social",
    title: "Music is better with your neighbors",
    em: "neighbors",
    blurb: "Follow, talk and share, on your terms.",
    visual: 'shots',
    features: [
      { t: "Listen together in Unison", d: "Start Unison from any chat: everyone hears the same song at the same moment, adds to one shared queue and reacts as it plays. Friends in the room join with a QR code. Free to host.", isNew: true, shot: 'social-together.jpg', caption: "Unison" },
      { t: "Get credit for being early", d: "Every song shows its Day ones: the first fans who heard it and the top fans who play it most. Hear a song before it wins a race and you get a Called it mark.", isNew: true, shot: 'social-dayones.jpg', caption: "Day ones" },
      { t: "Talk about it", d: "Chats with typing and seen indicators, reactions and songs you can play right in the chat. Comment on songs, reply and like comments.", shot: 'social-messages.jpg', caption: "Messages" },
      { t: "See what friends are playing", d: "An opt-in status shows what friends are listening to at the top of your chats and on their profiles. Tap to play it, save it or react. Private session turns yours off.", isNew: true, shot: 'social-status.jpg' },
      { t: "A code for every song", d: "Every song, artist and release share sheet has a scannable code, made for flyers, posters and the counter at your shop.", isNew: true, shot: 'share-qr.jpg' },
      { t: "Never miss a release", d: "New music from artists you follow lands in Messages, with at most one email a day. Set the bell for each artist." },
      { t: "Shares that work for you", d: "Links you share carry your referral code, and they show a card with the cover in WhatsApp, iMessage and other apps.", isNew: true, shot: 'social-preview.jpg' },
      { t: "You stay in control", d: "Choose who can message you, turn off read receipts and activity status, and block or report anyone. Strangers land in requests." },
      { t: "A profile that shows your taste", d: "A photo grid, the artist you support and your votes." },
    ],
  },
  {
    id: 'stats',
    kicker: "Your stats",
    title: "Your listening, played back",
    em: "played back",
    blurb: "What you played, who you found first, and a year worth sharing.",
    visual: 'shots',
    features: [
      { t: "Your stats", d: "Your top songs, artists and genres for the last four weeks and for the year so far, with the real time you spent listening.", isNew: true, shot: 'stats-week.jpg', caption: "Your stats" },
      { t: "A highlight every week", d: "Each week Unis picks one moment worth sharing, like a new favorite or a milestone, with a card made for your story.", isNew: true, shot: 'stats-highlight.jpg', caption: "Weekly highlight" },
      { t: "Rewind, every December", d: "Your year in music as a story: top songs and minutes, plus things only Unis can tell you, like winners you backed before they won and the songs you were a Day one for.", isNew: true, shot: 'stats-rewind.jpg', caption: "Rewind" },
      { t: "Rewind for artists", d: "Artists get their year too: plays, new fans, votes won, top areas and sales, ready to post.", isNew: true, shot: 'stats-artist.jpg' },
    ],
  },
  {
    id: 'artists',
    kicker: "Artists",
    title: "Everything an independent artist needs",
    em: "artist",
    blurb: "Release, grow, get counted and get paid.",
    visual: 'shots',
    features: [
      { t: "Know your fans", d: "A dashboard with a setup checklist, this week’s numbers, your live rank and your balance, plus who your fans are and where they listen.", shot: 'artist-dashboard.jpg', caption: "Your numbers, this week" },
      { t: "Your page, your story", d: "Photo, bio, links, gallery, featured song, discography and awards, all editable anytime, including lyrics and their timing.", shot: 'artist-page.jpg', caption: "Your page, your story" },
      { t: "Release it your way", d: "Songs with artwork, an optional motion cover, lyrics, ISRC and an explicit flag, a clean version alongside, and whole albums, EPs and mixtapes with their own release pages. Any phone clip makes a motion cover: Unis trims it, crops it and removes the sound." },
      { t: "Count down to your release", d: "Set a release date and the release page becomes a countdown fans can pre-save. At local midnight it lands in their library and they get an alert.", isNew: true, shot: 'artist-presave.jpg' },
      { t: "Hear how it will sound", d: "Right after you upload, Sound check shows your song’s tempo, key, loudness, peaks, intro and outro, and what levelling will do with it.", isNew: true, shot: 'artist-soundcheck.jpg' },
      { t: "Put your shows on your page", d: "Add shows with venue, date and ticket link, and pin the next one to the top of your page.", isNew: true, shot: 'artist-shows.jpg' },
      { t: "Bring your team", d: "Invite a manager or a viewer with clear roles, and switch between the artists you work for." },
      { t: "Your rights, protected", d: "Every upload confirms the artist controls the song, and anyone can report infringement." },
    ],
  },
  {
    id: 'money',
    kicker: "Money",
    title: "Everyone gets paid",
    em: "paid",
    blurb: "Artists and listeners both earn.",
    visual: 'money',
    features: [
      { t: "Sell your songs", d: "Make a song a free download, a paid one from $0.94 (under iTunes’ 99¢), or not downloadable at all." },
      { t: "Fans who support you, pay you", d: "Every listener picks one artist to support, and fans can pay an artist directly. Unis Plus is $4.99 a month with no ads, and half goes to the artist you support.", shot: 'money-earnings.jpg' },
      { t: "Earn by bringing people", d: "Earn from the Community Share for the people who join with your code, and the people they bring, three levels deep." },
      { t: "Merch next to the music", d: "A merch shelf on your artist page for shirts, vinyl and more, right beside your songs.", isNew: true, shot: 'artist-merch.jpg' },
      { t: "Collect, wish and gift", d: "A Collection on your profile of the songs you’ve bought and supported, a wishlist, and Send as a gift at checkout.", isNew: true, shot: 'money-collection.jpg' },
      { t: "Payouts without the fine print", d: "Paid to your bank on the 1st of each month once you pass $50, with Unis covering the payout fee. See what every stream earned, and get your tax forms each year." },
      { t: "Local business, local music", d: "Harlem businesses can sponsor Unis from their own booking page." },
    ],
  },
  {
    id: 'anywhere',
    kicker: "Anywhere",
    title: "Unis goes where you go",
    em: "you go",
    blurb: "Offline, in the car, on your speakers and on your wrist.",
    visual: 'anywhere',
    features: [
      { t: "Take it offline", d: "Download playlists, Liked Songs and whole releases to play with no signal. Lyrics come along.", isNew: true, shot: 'anywhere-offline.jpg' },
      { t: "Play it on any speaker", d: "Send what’s playing to a Chromecast or AirPlay speaker or TV, and keep control from your phone.", isNew: true, shot: 'anywhere-cast.jpg' },
      { t: "Ride with it", d: "Unis on CarPlay and Android Auto: Home, Liked Songs, your area’s chart and Unis Weekly on the car’s screen.", isNew: true, shot: 'anywhere-car.jpg' },
      { t: "The race on your home screen", d: "A widget with your area’s top song right now and the time left to vote.", isNew: true, shot: 'anywhere-widget.jpg' },
      { t: "On your wrist", d: "Play, pause, skip and like from your watch.", isNew: true, shot: 'anywhere-watch.jpg' },
    ],
  },
  {
    id: 'account',
    kicker: "Yours",
    title: "Make it yours",
    em: "yours",
    blurb: "Your colours, your sound, your privacy.",
    visual: 'themes',
    features: [
      { t: "Seven themes, and a logo that matches", d: "Blue, orange, red, green, purple, yellow or Dianna. Buttons, progress bars and the logo all follow your pick." },
      { t: "Sound the way you like it", d: "Choose levelling, transitions, crossfade length, mixing inside releases and Autoplay, saved on each device.", isNew: true, shot: 'account-playback.jpg' },
      { t: "Rewarded for listening", d: "Earn points for listening, liking and voting, and climb levels." },
      { t: "Learn it in 40 seconds", d: "A short tour on your first visit, and a Help center with every rule in plain language. Every action tells you it went through." },
      { t: "Your account stays yours", d: "Email verification and password reset, control over what others see, and you can download or delete your account. Usernames are never handed to someone else." },
      { t: "Join from anywhere", d: "Outside an open area? Join the waitlist to listen, like and message now, and vote once your area opens." },
    ],
  },
  {
    id: 'behind',
    kicker: "Under the hood",
    title: "Built to last",
    em: "last",
    blurb: "The parts you don’t see, so the parts you do keep working.",
    visual: 'spec',
    features: [
      { t: "Every song measured once", d: "Loudness to the broadcast standard, true peak, tempo, beats, key and waveform are measured on the server, so the first play sounds as good as the hundredth.", isNew: true },
      { t: "Plays that mean something", d: "A play counts after real listening, and repeat plays can’t be farmed." },
      { t: "Safe and moderated", d: "A full process for reports and copyright claims." },
      { t: "Your data, looked after", d: "The whole database is backed up every day with tested restores, and everyone who runs Unis signs in with two-factor." },
    ],
  },
];

// The three phones in the page's opening.
export const HERO_SHOTS = [
  { src: '/features/vote-race.jpg', alt: 'The live race in Downtown Harlem' },
  { src: '/features/local-home.jpg', alt: 'Home: what Downtown Harlem is playing' },
  { src: '/features/artist-page.jpg', alt: 'An artist page' },
];

export const FEATURE_COUNT = FEATURE_CHAPTERS.reduce((n, c) => n + c.features.length, 0);
