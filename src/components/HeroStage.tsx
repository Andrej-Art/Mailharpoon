import Image from "next/image";

/**
 * The collage behind the hero, in layers: the plate with the boat and the bait painted out, the boat
 * with the harpooner rocking on the still sea, the harpoon he holds, four screens with a slow line
 * wandering down each of them, and the hook with the letter swinging from its rope, with the pink
 * spot and the pings on the bait. Every 13.8 s the harpooner throws: the held harpoon gives way to
 * the flying one, which crosses the sky and sticks in the letter; the letter takes the hit and the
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
        <Image className="layer-base" src="/collage/stage-base.png" alt="" width={2016} height={1134} priority sizes="100vw" />
        <Image className="layer-boat" src="/collage/stage-boat.png" alt="" width={750} height={480} priority sizes="40vw" />
        <Image className="layer-held" src="/collage/stage-harpoon-rest.png" alt="" width={554} height={325} priority sizes="30vw" />
        <Image className="layer-throw" src="/collage/stage-harpoon.png" alt="" width={502} height={288} sizes="30vw" />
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
            <Image className="stuck" src="/collage/stage-harpoon.png" alt="" width={502} height={288} sizes="30vw" />
          </div>
        </div>
      </div>
      <div className="vignette" />
      <div className="sweep" />
    </div>
  );
}
