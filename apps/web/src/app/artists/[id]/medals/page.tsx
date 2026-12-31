import {
  MedalCollection,
  type Props,
} from "../../../../features/details/details";
export const metadata = { title: "Artist medals", robots: { index: false } };
export default function Page(props: Props) {
  return <MedalCollection kind="artist" {...props} />;
}
