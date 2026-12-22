import { useEffect } from 'react';
import { Platform } from 'react-native';

// Sets the browser tab title and description while a public page is open, and restores them when it closes.
export function useDocumentMeta(title: string, description: string) {
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const previousTitle = document.title;
    document.title = title;
    const existing = document.querySelector('meta[name="description"]');
    const meta = existing ?? document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'description' }));
    const previousDescription = meta.getAttribute('content');
    meta.setAttribute('content', description);
    return () => {
      document.title = previousTitle;
      if (existing) existing.setAttribute('content', previousDescription ?? ''); else meta.remove();
    };
  }, [title, description]);
}
