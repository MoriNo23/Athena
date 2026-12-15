/**
 * Athena's mark: a book under a classical pediment ("el pórtico del libro").
 *
 * Rounded pediment, gently bowed pages and a slender terracotta ribbon on a
 * 108-unit grid. Same geometry as public/brand/athena-icon.svg, the wordmark,
 * the Android adaptive-icon vector and the favicon.
 */
export function AthenaMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 108 108"
      fill="none"
      className={className}
      role="img"
      aria-label="Athena"
      data-testid="athena-mark"
    >
      <g fill="currentColor">
        <path
          fillRule="evenodd"
          d="M54 19.5 C55 19.5 56 20 56.8 20.7 L85.6 43.1 C88.1 45.1 86.9 46 84.1 46 H23.9 C21.1 46 19.9 45.1 22.4 43.1 L51.2 20.7 C52 20 53 19.5 54 19.5 Z M54 30.4 C54.8 30.4 55.5 30.7 56.1 31.3 L69.9 41.4 C71.8 42.7 70.9 44 68.5 44 H39.5 C37.1 44 36.2 42.7 38.1 41.4 L51.9 31.3 C52.5 30.7 53.2 30.4 54 30.4 Z"
        />
        <path d="M51 56.5 C44 53.5 33 51 23 50.2 C21.8 50 21 50.8 21 52 V76.8 C21 78.2 21.8 79 23 78.7 C33 77.2 43 79.6 51 84 Z" />
        <path d="M57 56.5 C64 53.5 75 51 85 50.2 C86.2 50 87 50.8 87 52 V76.8 C87 78.2 86.2 79 85 78.7 C75 77.2 65 79.6 57 84 Z" />
      </g>
      <path
        fill="var(--primary)"
        d="M51.6 56.5 C52.9 56.1 55.1 56.1 56.4 56.5 L56.1 88.4 C55.2 87.4 54.7 86.6 54 85.7 C53.3 86.6 52.8 87.4 51.9 88.4 Z"
      />
    </svg>
  );
}
