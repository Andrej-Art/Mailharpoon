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

/**
 * The banner scene of the incident response page: the scissors have cut the fishing line above the hooked fish.
 * The loose end of the line sways and the tail fin moves; hand, scissors, fish and sea stand still (see .cut-scene).
 */
export function CutLineScene() {
  return (
    <div className="cut-scene">
      <Image src="/collage/help-scene.png" alt="" width={1140} height={1134} priority sizes="(max-width: 600px) 212px, (max-width: 960px) 62vw, (max-width: 1660px) 50vw, 764px" />
      <span className="tail">
        <Image src="/collage/help-tail.png" alt="" width={235} height={266} priority sizes="160px" />
      </span>
      <span className="line-end">
        <Image src="/collage/help-line.png" alt="" width={63} height={211} priority sizes="48px" />
      </span>
    </div>
  );
}

/**
 * The banner band at the top of a sub-page: collage, crumb, title with the pink second line, lead.
 * `image` is a full-width plate that fades out behind the text; `scene` is a layered cut-out that stands beside it.
 */
export function Band({
  image,
  scene,
  crumb,
  title,
  lead,
  children,
}: {
  image?: string;
  scene?: React.ReactNode;
  crumb: string;
  title: [string, string] | string;
  lead?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className={scene ? "band with-scene" : "band"}>
      {image && (
        <div className="band-img" aria-hidden>
          <Image src={image} alt="" width={2016} height={1134} priority sizes="100vw" />
        </div>
      )}
      {scene && (
        <div className="band-scene" aria-hidden>
          {scene}
        </div>
      )}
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
export function CheckCta({ t, locale }: { t: { title: string; sub: string; button: string; placeholder: string }; locale: string }) {
  return (
    <section className="block cta-block">
      <div className="wrap center">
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
