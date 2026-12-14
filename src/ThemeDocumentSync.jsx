import { useEffect } from "react";
import { useAuth } from "./context/AuthContext";

const DEFAULT_THEME = "blue";

// ★ Dec 2026: the one place that sets the tab icon (header.jsx used to set it
// too, from a dev-only ../public/ path that doesn't exist on the live site).
// Real ICO + PNG files: the wordmark on Unis black, one set per theme.
// Guests always get blue, so a previous user's theme never carries over.

const THEME_DOCUMENT_MAP = {
  blue: {
    favicon: "/favicons/logo-blue.ico",
    touch: "/favicons/logo-blue-180.png",
    color: "#163387",
  },
  orange: {
    favicon: "/favicons/logo-orange.ico",
    touch: "/favicons/logo-orange-180.png",
    color: "#f97316",
  },
  red: {
    favicon: "/favicons/logo-red.ico",
    touch: "/favicons/logo-red-180.png",
    color: "#ef4444",
  },
  green: {
    favicon: "/favicons/logo-green.ico",
    touch: "/favicons/logo-green-180.png",
    color: "#22c55e",
  },
  purple: {
    favicon: "/favicons/logo-purple.ico",
    touch: "/favicons/logo-purple-180.png",
    color: "#8b5cf6",
  },
  yellow: {
    favicon: "/favicons/logo-gold.ico",
    touch: "/favicons/logo-gold-180.png",
    color: "#d4a017",
  },
  dianna: {
    favicon: "/favicons/logo-dianna.ico",
    touch: "/favicons/logo-dianna-180.png",
    color: "#d946ef",
  },
};

function removeExistingIconLinks() {
  const existingIconLinks = document.head.querySelectorAll(
    'link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]'
  );

  existingIconLinks.forEach((link) => link.remove());
}

function upsertMeta(name, content) {
  let meta = document.head.querySelector(`meta[name="${name}"]`);

  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", name);
    document.head.appendChild(meta);
  }

  meta.setAttribute("content", content);
}

function appendIconLink({ rel, href, type }) {
  const link = document.createElement("link");
  link.setAttribute("rel", rel);
  link.setAttribute("href", href);

  if (type) {
    link.setAttribute("type", type);
  }

  document.head.appendChild(link);
}

export default function ThemeDocumentSync() {
  const { theme, isGuest } = useAuth();

  useEffect(() => {
    const safeTheme = !isGuest && THEME_DOCUMENT_MAP[theme] ? theme : DEFAULT_THEME;
    const { favicon, touch, color } = THEME_DOCUMENT_MAP[safeTheme];

    // Cache busting is intentional. Browsers aggressively cache favicons.
    const themedFaviconHref = `${favicon}?theme=${safeTheme}`;

    removeExistingIconLinks();

    appendIconLink({
      rel: "icon",
      href: themedFaviconHref,
      type: "image/x-icon",
    });

    appendIconLink({
      rel: "apple-touch-icon",
      href: `${touch}?theme=${safeTheme}`,
    });

    upsertMeta("theme-color", color);
    upsertMeta("msapplication-TileColor", color);
  }, [theme, isGuest]);

  return null;
}