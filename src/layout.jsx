import React from 'react';
import Header from './header';
import VisitorBanner from './components/VisitorBanner';
import HomeZipSheet from './components/HomeZipSheet';
import './layout.scss';

// =============================================================================
// Layout
//
// `hideFooter` is kept for callers but no longer does anything: Dec 2026 (Unis
// style) the website footer left the app pages. Its links (Privacy, Terms,
// Cookies, Cookie settings, Report infringement) live at the foot of the menu
// (sidebar.jsx, LegalLinks).
//
// `backgroundImage` is DEPRECATED and intentionally inert. The per-page ambient
// background it once fed was removed by design; the CSS that read it is gone.
// The prop is kept only so the ~17 existing callers don't need editing — it has
// no effect. Do NOT re-wire it to a CSS variable or background: passing this
// prop must remain a no-op.
// =============================================================================

// eslint-disable-next-line no-unused-vars -- backgroundImage and hideFooter kept for caller compatibility; both inert
const Layout = ({ children, backgroundImage, hideFooter = false }) => {
  return (
    <div className="layout-container">
      <Header />

      <main className="layout-content">
        {/* Visitors only (joined from outside an open area); renders nothing for everyone else. */}
        <VisitorBanner />
        {children}
      </main>
      <HomeZipSheet />
    </div>
  );
};

export default Layout;