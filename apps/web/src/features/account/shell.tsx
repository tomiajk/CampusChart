import { Portrait } from "../../components/portrait";

import { Access } from "./access";
export function Shell({ mode }: { mode: "sign-in" | "sign-up" }) {
  const sample = !process.env.CC_API_ORIGIN;
  return (
    <div className="access" data-mode={mode}>
      <div className="joinGrid">
        <div className="sleeve" aria-hidden>
          {[0, 1, 3, 4].map((tile) => (
            <Portrait key={tile} tile={tile} />
          ))}
          <b>✳</b>
        </div>
        <Access key={mode} register={mode === "sign-up"} sample={sample} />
      </div>
    </div>
  );
}
