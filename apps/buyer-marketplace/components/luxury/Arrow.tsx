/** Hairline arrow for the /luxury page; the shared icon set is drawn heavier. */
export function Arrow({ className, down = false }: { className?: string; down?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="square"
      aria-hidden="true"
      className={className}
      style={down ? { transform: "rotate(90deg)" } : undefined}
    >
      <path d="M3 12h17M14 6l6 6-6 6" />
    </svg>
  );
}
