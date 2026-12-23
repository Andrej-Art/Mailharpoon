import Image from "next/image";

/**
 * The collage behind the hero, in layers: the plate with the boat and the bait painted out, the boat
 * with the harpooner rocking on the still sea, four screens with a slow line wandering down each of
 * them, and the hook with the letter swinging from its rope, with the pink spot and the pings on the
 * bait. The harpoon is its own cut-out and lies between the harpooner and his throwing arm, which is
 * cut out as well, in two pieces with joints at shoulder and elbow. Every 13.8 s he draws back and
 * throws: only the harpoon crosses the sky and sticks in the letter; the letter takes the hit and the
 * pings fire; later the harpoon fades and is back in his hands. The plate itself stands still; with
 * reduced motion everything does, with the harpoon in his hands.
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
        <Image className="layer-base" src="/collage/stage-sky.png" alt="" width={2016} height={1134} priority sizes="100vw" />
        <div className="layer-boat">
          <Image className="man" src="/collage/stage-harpooner.png" alt="" width={750} height={480} priority sizes="40vw" />
          <Image className="layer-held" src="/collage/stage-harpoon-held.png" alt="" width={524} height={304} priority sizes="30vw" />
          <Image className="layer-swing" src="/collage/stage-harpoon-only.png" alt="" width={524} height={304} sizes="30vw" />
          <Image className="arm-upper" src="/collage/stage-arm-upper.png" alt="" width={65} height={87} priority sizes="10vw" />
          <Image className="arm-fore" src="/collage/stage-arm-fore.png" alt="" width={104} height={73} priority sizes="10vw" />
          <Image className="fist" src="/collage/stage-fist.png" alt="" width={39} height={38} priority sizes="10vw" />
        </div>
        <Image className="layer-throw" src="/collage/stage-harpoon-only.png" alt="" width={524} height={304} sizes="30vw" />
        {SCREENS.map(({ n, w, h }) => (
          <div key={n} className={`layer-screen layer-screen-${n}`}>
            <Image src={`/collage/stage-screen-${n}.png`} alt="" width={w} height={h} sizes="20vw" />
            <i className="scan" />
          </div>
        ))}
        <div className="layer-hook">
          <div className="hook-body">
            <Image src="/collage/stage-hook.png" alt="" width={460} height={820} priority sizes="25vw" />
            <i className="spot" />
            <i className="ping" />
            <i className="ping p2" />
            <Image className="stuck" src="/collage/stage-harpoon-only.png" alt="" width={524} height={304} sizes="30vw" />
          </div>
        </div>
      </div>
      <div className="vignette" />
      <div className="sweep" />
    </div>
  );
}
