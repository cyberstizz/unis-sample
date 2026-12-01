// usePageTitle — sets the browser tab / Google title while a page is open,
// and puts the previous title back when it closes. Used by the public pages
// listed in public/sitemap.xml (marketing item 17), so each shows up in
// search under its own name instead of the site-wide one in index.html.
import { useEffect } from 'react';

export default function usePageTitle(title) {
  useEffect(() => {
    if (!title) return undefined;
    const previous = document.title;
    document.title = title;
    return () => { document.title = previous; };
  }, [title]);
}
