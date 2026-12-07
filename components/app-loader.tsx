// Raw HTML on purpose: React doesn't hydrate a Suspense fallback that came from the
// server, so an onLoad prop would never run. The inline handler removes the poster
// (first frame) once the transparent animation has loaded over it.
const picture = `<picture>
  <source srcset="/loader.svg" media="(prefers-reduced-motion: reduce)">
  <img src="/loader.webp" width="140" height="140" alt="" onload="this.style.background='none'" style="background:url(/loader-poster.webp) center / contain no-repeat">
</picture>`;

/**
 * Full-screen loading animation, used as a Suspense fallback: React removes it when
 * the data is on screen, or when loading fails and the error page takes over.
 * Always dark, because the metallic logo is drawn for a dark background.
 */
export function AppLoader() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="fixed inset-0 z-50 grid place-items-center bg-[#0f0f10]"
      dangerouslySetInnerHTML={{ __html: picture }}
    />
  );
}
