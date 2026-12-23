import Image from "next/image";

/**
 * An engraving plate: the halftone collage with scanlines and a hairline. No caption under it.
 * `lid` is a second rendering of the same plate with the eye closed; it sits over the eye and is
 * revealed top-down for a moment every few seconds, so the eye blinks (see .plate-img .lid).
 */
export function Plate({ src, width, height, ratio = "16 / 9", className = "", lid }: { src: string; width: number; height: number; ratio?: string; className?: string; lid?: string }) {
  return (
    <figure className={`plate ${className}`}>
      <div className="plate-img" style={{ aspectRatio: ratio }}>
        <Image src={src} alt="" width={width} height={height} sizes="(max-width: 960px) 100vw, 560px" />
        {lid && (
          <span className="lid" aria-hidden>
            <Image src={lid} alt="" width={width} height={height} sizes="(max-width: 960px) 100vw, 560px" />
          </span>
        )}
      </div>
    </figure>
  );
}

/**
 * The checks plate as a small scene. The envelope lies there closed until the hand has brought the
 * magnifier in from the bottom left. Only then the flap folds up, the letter slides out of the pocket
 * and the hook shows under the glass; everything closes again before the hand withdraws (see
 * .plate-img .hand). The flap is two cut-outs that turn about the same hinge line, so the envelope is
 * never open and closed at once. With reduced motion the scene stands still, open under the glass.
 */
export function MagnifierPlate({ className = "" }: { className?: string }) {
  return (
    <figure className={`plate ${className}`}>
      <div className="plate-img" style={{ aspectRatio: "16 / 9" }}>
        <Image src="/collage/checks-desk.png" alt="" width={1600} height={900} sizes="(max-width: 960px) 100vw, 560px" />
        <span className="flap-open" aria-hidden>
          <Image src="/collage/checks-flap-up.png" alt="" width={528} height={283} sizes="(max-width: 960px) 34vw, 190px" />
        </span>
        <span className="pocket" aria-hidden>
          <span className="letter">
            <Image src="/collage/checks-letter.png" alt="" width={402} height={297} sizes="(max-width: 960px) 26vw, 145px" />
          </span>
        </span>
        <span className="flap-closed" aria-hidden>
          <Image src="/collage/checks-flap-down.png" alt="" width={503} height={249} sizes="(max-width: 960px) 32vw, 180px" />
        </span>
        <span className="lens" aria-hidden>
          <Image src="/collage/checks-lens.png" alt="" width={272} height={272} sizes="(max-width: 960px) 18vw, 100px" />
        </span>
        <span className="hand" aria-hidden>
          <Image src="/collage/checks-hand.png" alt="" width={807} height={621} sizes="(max-width: 960px) 51vw, 290px" />
        </span>
      </div>
    </figure>
  );
}

/** The banner band at the top of a sub-page: collage, crumb, title with the pink second line, lead. */
export function Band({
  image,
  crumb,
  title,
  lead,
  children,
}: {
  image: string;
  crumb: string;
  title: [string, string] | string;
  lead?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="band">
      <div className="band-img" aria-hidden>
        <Image src={image} alt="" width={2016} height={1134} priority sizes="100vw" />
      </div>
      <div className="wrap band-text">
        <p className="crumb">{crumb}</p>
        <h1>
          {typeof title === "string" ? (
            title
          ) : (
            <>
              {title[0]}
              <br />
              <em>{title[1]}</em>
            </>
          )}
        </h1>
        {lead && <p className="lead">{lead}</p>}
        {children}
      </div>
    </section>
  );
}

/** The closing call to action of the sub-pages: a plain form that hands the link to the scanner. */
export function CheckCta({ t, locale }: { t: { label: string; title: string; sub: string; button: string; placeholder: string }; locale: string }) {
  return (
    <section className="block cta-block">
      <div className="wrap center">
        <p className="crumb">{t.label}</p>
        <h2>{t.title}</h2>
        <p className="lead">{t.sub}</p>
        <form action={`/${locale}#scanner`} method="get" className="checker big">
          <div className="field">
            <input type="text" name="url" required inputMode="url" autoComplete="off" placeholder={t.placeholder} aria-label={t.placeholder} />
            <button type="submit" className="btn">
              {t.button}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
