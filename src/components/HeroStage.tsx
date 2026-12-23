import Image from "next/image";

/**
 * The collage behind the hero, in layers: the plate with the boat and the bait painted out, the boat
 * with the harpooner rocking on the still sea, four screens with a slow line wandering down each of
 * them, and the hook with the letter swinging from its rope, with the pink spot and the pings on the
 * bait. The harpooner is a paper puppet: boat and legs stand, the upper body leans from the hip, the
 * rear arm has joints at shoulder and elbow, and the harpoon is its own cut-out between body and arm.
 * Every 13.8 s he leans back, pushes the harpoon along its shaft and follows through; only the harpoon
 * crosses the sky and sticks in the letter; the letter takes the hit and the pings fire; later the
 * harpoon fades and is back in his hands. The plate itself stands still; with reduced motion
 * everything does, with the harpoon in his hands.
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
          <Image className="legs" src="/collage/stage-legs.png" alt="" width={750} height={480} priority sizes="40vw" />
          <Image className="layer-harpoon" src="/collage/stage-harpoon-only.png" alt="" width={524} height={304} priority sizes="30vw" />
          <div className="lean">
            <Image className="arm-upper" src="/collage/stage-rear-upper-edge.png" alt="" width={71} height={79} priority sizes="10vw" />
            <Image className="arm-fore" src="/collage/stage-rear-fore-edge.png" alt="" width={111} height={80} priority sizes="10vw" />
            <Image className="torso" src="/collage/stage-torso.png" alt="" width={196} height={198} priority sizes="10vw" />
          </div>
          <Image className="layer-harpoon" src="/collage/stage-harpoon-ink.png" alt="" width={524} height={304} priority sizes="30vw" />
          <div className="lean">
            <Image className="arm-upper" src="/collage/stage-rear-upper.png" alt="" width={71} height={79} priority sizes="10vw" />
            <Image className="arm-fore" src="/collage/stage-rear-fore.png" alt="" width={111} height={80} priority sizes="10vw" />
            <Image className="fist" src="/collage/stage-front-fist.png" alt="" width={35} height={34} priority sizes="10vw" />
          </div>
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
