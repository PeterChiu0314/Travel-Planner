import { useEffect, useState } from "react";

export default function useOverviewUnsplashCover(destination) {
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!destination) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ q: destination });
    const loadCover = async () => {
      const response = await fetch(`/api/overview-cover?${query}`, { signal: controller.signal });
      if (response.status !== 200) return;
      const cover = await response.json();
      if (!cover?.image || !cover.author || !cover.authorUrl || controller.signal.aborted) return;
      const image = new Image();
      image.src = cover.image;
      await image.decode();
      if (!controller.signal.aborted) setResult({ destination, cover });
    };
    loadCover().catch(() => {
      // Keep the local cover or gradient when the provider or photo is unavailable.
    });
    return () => controller.abort();
  }, [destination]);

  return destination && result?.destination === destination ? result.cover : null;
}
