/** Brand symbol. Takes the text colour, so it works in light and dark. Always shown next to the name. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="22 27 56 46" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M22 73L22 27L31.89 27L50 52.354L68.11 27L78 27L78 33.8L50 73L34 50.6L34 73Z" />
      <circle cx="70.5" cy="65.5" r="7.5" />
    </svg>
  );
}
