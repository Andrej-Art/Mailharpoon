import Image from "next/image";

/**
 * The Mailharpoon card, the logo of the product: the name in Antonio over the harpooner with the
 * pierced letter. Both colourings are in the markup; the stylesheet shows the pink one on the dark
 * theme and the navy one on the light theme, so a stored choice and the system setting both work
 * without a client script. The size comes from the stylesheet (`.card-mini`), the intrinsic size
 * only sets the aspect and the candidates for the source set.
 */
export function BrandCard({ priority = false, className = "" }: { priority?: boolean; className?: string }) {
  return (
    <span className={`card-mini ${className}`}>
      <Image className="on-dark" src="/brand/mailharpoon-card-pink.png" alt="" width={50} height={66} priority={priority} />
      <Image className="on-light" src="/brand/mailharpoon-card-navy.png" alt="" width={50} height={66} loading="lazy" />
    </span>
  );
}
