import { StaffNav } from "../../../features/staff/nav";
import { Drafts } from "../../../features/account/media";
export default function Media() {
  return (
    <article className="personal staffCC staffSingle">
      <StaffNav active="Profile media" />
      <div className="joinForm">
        <Drafts />
      </div>
    </article>
  );
}
