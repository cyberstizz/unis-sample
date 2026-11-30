// src/components/MorphRouter.jsx — turns Morph on for the whole app.
//
// Sits just inside <Router> (App.jsx) and re-provides React Router's
// navigator with utils/morph.js's wrapper, so every navigate() and <Link>
// below it can run as a view transition. It also tells morph.js when a new
// location has reached the screen.
import React, { useContext, useEffect, useLayoutEffect, useMemo } from 'react';
import { UNSAFE_NavigationContext, useLocation } from 'react-router-dom';
import { installPressTracking, notifyCommit, wrapNavigator } from '../utils/morph';
import '../morph.scss';

export default function MorphRouter({ children }) {
  const ctx = useContext(UNSAFE_NavigationContext);
  const value = useMemo(() => ({ ...ctx, navigator: wrapNavigator(ctx.navigator) }), [ctx]);
  const location = useLocation();

  useEffect(() => { installPressTracking(); }, []);

  // Children commit first, so the new page is in the DOM by the time this runs.
  useLayoutEffect(() => { notifyCommit(); }, [location.key]);

  return (
    <UNSAFE_NavigationContext.Provider value={value}>
      {children}
    </UNSAFE_NavigationContext.Provider>
  );
}
