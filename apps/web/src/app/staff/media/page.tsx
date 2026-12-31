import { StaffNav } from "../../../features/staff/nav";
import { Drafts } from "../../../features/account/media";
export default function Media() {
  return (
    <main>
      <StaffNav active="Profile media" />
      <div id="staff-content" className="joinForm">
        <Drafts />
      </div>
    </main>
  );
}
