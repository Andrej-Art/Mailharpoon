import Image from "next/image";

/**
 * The collage behind the hero, in layers: the plate with the boat and the bait painted out, the boat
 * with the harpooner rocking on the still sea, four screens that flicker like old tubes, and the hook
 * with the letter swinging from its rope, with the pink spot and the pings on the bait. The plate
 * itself stands still; with reduced motion everything does.
 */
export function HeroStage() {
  return (
    <div className="stage" aria-hidden>
      <div className="stage-fit">
        <Image className="layer-base" src="/collage/stage-base.png" alt="" width={2016} height={1134} priority sizes="100vw" />
        <Image className="layer-boat" src="/collage/stage-boat.png" alt="" width={750} height={480} priority sizes="40vw" />
        <Image className="layer-screen layer-screen-1" src="/collage/stage-screen-1.png" alt="" width={380} height={160} sizes="20vw" />
        <Image className="layer-screen layer-screen-2" src="/collage/stage-screen-2.png" alt="" width={155} height={360} sizes="10vw" />
        <Image className="layer-screen layer-screen-3" src="/collage/stage-screen-3.png" alt="" width={216} height={330} sizes="12vw" />
        <Image className="layer-screen layer-screen-4" src="/collage/stage-screen-4.png" alt="" width={166} height={380} sizes="10vw" />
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
