import { BLUR_WIDTH } from "@it3k/db/image-variants";
import { cn } from "@it3k/ui/lib/utils";
import { type ComponentProps, useEffect, useRef, useState } from "react";

import { imageAt, imageSrcSet } from "@/lib/files";

type Props = {
  src: string;
  alt: string;
  /** How wide the picture is shown, so the browser fetches the size that fits. */
  sizes: string;
  /** Styles the frame, which must have its own size; the picture covers it. */
  className?: string;
} & Pick<ComponentProps<"img">, "loading" | "onError">;

/**
 * A picture that fills its frame. An uploaded one shows as a tiny blurred copy
 * until the size that fits the screen has loaded; any other link just loads.
 */
export function ProgressiveImage(props: Props) {
  // A new picture starts over instead of keeping the old one's state.
  return <Picture key={props.src} {...props} />;
}

function Picture({ src, alt, sizes, className, loading, onError }: Props) {
  const image = useRef<HTMLImageElement>(null);
  // `initial` is the server's HTML: the picture stays visible over the blur, so
  // it shows as it arrives even before, or without, JavaScript.
  const [status, setStatus] = useState<"initial" | "loading" | "settled">("initial");
  useEffect(() => {
    // It may have finished before React could hear its load event.
    setStatus(image.current?.complete ? "settled" : "loading");
  }, []);
  const srcSet = imageSrcSet(src);

  return (
    <span className={cn("relative block overflow-hidden", className)}>
      {srcSet && (
        <span
          aria-hidden
          data-slot="image-blur"
          className={cn(
            "absolute inset-0 scale-110 bg-cover bg-center blur-lg",
            // Fades once the picture covers it; a transparent one must not keep it.
            status === "settled" &&
              "opacity-0 motion-safe:transition-opacity motion-safe:delay-300",
          )}
          style={{ backgroundImage: `url("${imageAt(src, BLUR_WIDTH)}")` }}
        />
      )}
      <img
        ref={image}
        // Before src and srcSet, or the browser starts loading without it.
        loading={loading}
        sizes={srcSet && sizes}
        srcSet={srcSet}
        src={src}
        alt={alt}
        className={cn(
          "relative size-full object-cover",
          srcSet && status === "loading" && "opacity-0",
          status === "settled" && "motion-safe:transition-opacity motion-safe:duration-300",
        )}
        onLoad={() => setStatus("settled")}
        onError={(event) => {
          setStatus("settled");
          onError?.(event);
        }}
      />
    </span>
  );
}
