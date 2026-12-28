import { HeartIcon } from "./icons";

/**
 * Cocoa band of words ("Cumpleaños ♥ Bodas ♥ …") that slides sideways as the page scrolls past it
 * (.marquee-track in globals.css). It only moves with the visitor's own scrolling, never on its own,
 * and it stands still for reduced motion or in browsers without scroll-driven animations.
 * The words repeat three times so wide screens stay covered while the band slides; screen readers
 * hear them once.
 */
export function Marquee({ items }: { items: string[] }) {
  return (
    // overflow-clip, not overflow-hidden: "hidden" makes this div a scroll container, which would tie the
    // track's view() timeline to the div (which never scrolls) instead of the page, and the band would freeze.
    <div className="overflow-clip bg-cocoa py-4 text-cream">
      <ul className="marquee-track flex w-max items-center font-display text-xl font-semibold whitespace-nowrap sm:text-2xl">
        {[0, 1, 2].flatMap((copy) =>
          items.map((item, i) => (
            <li key={`${copy}-${i}`} aria-hidden={copy > 0 || undefined} className="flex items-center">
              <span className="px-5 sm:px-7">{item}</span>
              <HeartIcon className="size-4 shrink-0 text-pink-deep" />
            </li>
          )),
        )}
      </ul>
    </div>
  );
}
