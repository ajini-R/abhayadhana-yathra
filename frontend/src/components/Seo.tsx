import { useEffect } from 'react';

/** Sets the browser tab title (and search-result title) for each page. */
export function useTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} | Abaya Dhana Yathra` : 'Abaya Dhana Yathra';
  }, [title]);
}
