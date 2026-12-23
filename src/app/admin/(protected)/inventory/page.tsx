import { redirect } from "next/navigation";

export default function AdminInventoryRedirectPage() {
  redirect("/admin/medicines");
}
