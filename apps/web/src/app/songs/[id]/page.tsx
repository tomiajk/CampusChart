import {
  Details,
  metadataFor,
  type Props,
} from "../../../features/details/details";
export async function generateMetadata({ params }: Props) {
  return metadataFor("song", (await params).id);
}
export default function Page(props: Props) {
  return <Details kind="song" {...props} />;
}
