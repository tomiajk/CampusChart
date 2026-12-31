import {
  MedalCollection,
  type Props,
} from "../../../../features/details/details";
export const metadata = { title: "Song medals", robots: { index: false } };
export default function Page(props: Props) {
  return <MedalCollection kind="song" {...props} />;
}
