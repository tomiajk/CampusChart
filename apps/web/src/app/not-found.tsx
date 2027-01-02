import Link from "next/link";
import { Scene } from "../components/scene";
export default function NotFound() {
  return <Scene kind="lost" title="404 · Page not found"
    action={<Link href="/">Back to charts</Link>}>
    The page may have moved, or the link may be out of date.
  </Scene>;
}
