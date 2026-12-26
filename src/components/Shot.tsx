import { hasPhoto, imageSources, shotMode } from "../lib/image";

interface Props {
  path: string | null;
  alt: string;
  /** The name shown in type when there is no photo (never a drawn silhouette). */
  name: string;
  /** The 800 px file instead of the 400 px one (single pictures, the home rail). */
  big?: boolean;
  /** The LCP candidate: high fetch priority and never lazy. */
  priority?: boolean;
  sizes?: string;
  className?: string;
  /** A thumbnail: without a photo it shows the initial, a whole name would break into pieces. */
  mini?: boolean;
  /** View-transition name shared with the matching picture on the other screen. */
  transitionName?: string | undefined;
  /** Layers drawn over the picture (the "wake" scene). */
  children?: React.ReactNode;
}

/** A picture with no edge: lamp for cut-outs, scene grade for the rest, a typographic tile for nothing. */
export function Shot({ path, alt, name, big = false, priority = false, sizes = "(min-width: 800px) 30vw, 46vw", className = "", mini = false, transitionName, children }: Props) {
  const style = transitionName ? { viewTransitionName: transitionName } : undefined;
  if (!hasPhoto(path)) {
    return (
      <span className={`sh tile ${mini ? "tile--mini" : ""} ${className}`.trim()} style={style} aria-hidden="true">
        <span>{mini ? name.trim().charAt(0).toUpperCase() : name}</span>
        {children}
      </span>
    );
  }
  const img = imageSources(path)!;
  const src = big || !img.srcSet ? img.src : img.srcSet.split(" ")[0]!;
  return (
    <span className={`sh ${shotMode(path)} ${className}`.trim()} style={style}>
      <img
        src={src}
        srcSet={big ? undefined : img.srcSet}
        sizes={big || !img.srcSet ? undefined : sizes}
        alt={alt}
        width={800}
        height={1000}
        decoding="async"
        loading={big || priority ? undefined : "lazy"}
        fetchPriority={priority ? "high" : undefined}
      />
      {children}
    </span>
  );
}
