import Image from "next/image";

/** An engraving plate: the halftone collage with scanlines, a hairline and a mono caption. */
export function Plate({ src, caption, width, height, ratio = "16 / 9", className = "" }: { src: string; caption: string; width: number; height: number; ratio?: string; className?: string }) {
  return (
    <figure className={`plate ${className}`}>
      <div className="plate-img" style={{ aspectRatio: ratio }}>
        <Image src={src} alt="" width={width} height={height} sizes="(max-width: 960px) 100vw, 560px" />
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/** The banner band at the top of a sub-page: collage, crumb, title with the pink second line, lead. */
export function Band({
  image,
  crumb,
  title,
  lead,
  caption,
  children,
}: {
  image: string;
  crumb: string;
  title: [string, string] | string;
  lead?: string;
  caption: string;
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
      <p className="scene-cap">
        <i />
        {caption}
      </p>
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
