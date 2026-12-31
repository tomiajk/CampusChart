import Image from "next/image";
import sheet from "../../../../artists.png";

export function Portrait({ tile }: { tile: number }) {
  return (
    <span className="portrait">
      <Image
        src={sheet}
        alt=""
        sizes="(max-width: 760px) 270vw, 1170px"
        style={{
          left: -(tile % 3) * 100 + "%",
          top: -Math.floor(tile / 3) * 100 + "%",
        }}
      />
    </span>
  );
}
