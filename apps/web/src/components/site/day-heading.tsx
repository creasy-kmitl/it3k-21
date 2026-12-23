/** A day's heading over its matches or events; sticks under the site's bar while they scroll. */
export function DayHeading({ id, label, count }: { id: string; label: string; count: string }) {
  return (
    <h2
      id={id}
      className="sticky top-16 z-20 -mx-4 flex items-baseline gap-3 border-b border-ci-bone/10 bg-ci-ink/90 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6"
    >
      <span className="font-display text-xl font-bold sm:text-2xl">{label}</span>
      <span className="text-sm text-ci-bone/50">{count}</span>
    </h2>
  );
}
