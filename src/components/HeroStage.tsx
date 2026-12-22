import Image from "next/image";

/**
 * The collage behind the hero, in layers: the plate without the bait, the sea with the boat and the
 * harpooner rocking on the swell, three screens that flicker like old tubes, and the hook with the
 * letter swinging from its rope, with the pink spot and the pings on the bait. The plate itself
 * stands still; with reduced motion everything does.
 */
export function HeroStage() {
  return (
    <div className="stage" aria-hidden>
      <div className="stage-fit">
        <Image className="layer-base" src="/collage/stage-base.png" alt="" width={2016} height={1134} priority sizes="100vw" />
        <Image className="layer-sea" src="/collage/stage-sea.png" alt="" width={2016} height={734} priority sizes="100vw" />
        <Image className="layer-screen layer-screen-1" src="/collage/stage-screen-1.png" alt="" width={390} height={170} sizes="20vw" />
        <Image className="layer-screen layer-screen-2" src="/collage/stage-screen-2.png" alt="" width={190} height={250} sizes="10vw" />
        <Image className="layer-screen layer-screen-3" src="/collage/stage-screen-3.png" alt="" width={176} height={420} sizes="10vw" />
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
