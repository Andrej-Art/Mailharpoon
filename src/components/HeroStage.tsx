import Image from "next/image";

/**
 * The collage behind the hero, in layers: the plate with the boat and the bait painted out, the boat
 * with the harpooner rocking on the still sea, four screens with a slow line wandering down each of
 * them, and the hook with the letter swinging from its rope, with the pink spot and the pings on the
 * bait. The plate itself stands still; with reduced motion everything does.
 */
const SCREENS = [
  { n: 1, w: 380, h: 160 },
  { n: 2, w: 155, h: 360 },
  { n: 3, w: 216, h: 330 },
  { n: 4, w: 166, h: 380 },
];

export function HeroStage() {
  return (
    <div className="stage" aria-hidden>
      <div className="stage-fit">
        <Image className="layer-base" src="/collage/stage-base.png" alt="" width={2016} height={1134} priority sizes="100vw" />
        <Image className="layer-boat" src="/collage/stage-boat.png" alt="" width={750} height={480} priority sizes="40vw" />
        {SCREENS.map(({ n, w, h }) => (
          <div key={n} className={`layer-screen layer-screen-${n}`}>
            <Image src={`/collage/stage-screen-${n}.png`} alt="" width={w} height={h} sizes="20vw" />
            <i className="scan" />
          </div>
        ))}
        <div className="layer-hook">
          <Image src="/collage/stage-hook.png" alt="" width={460} height={820} priority sizes="25vw" />
          <i className="spot" />
          <i className="ping" />
          <i className="ping p2" />
        </div>
      </div>
      <div className="vignette" />
      <div className="sweep" />
    </div>
  );
}
