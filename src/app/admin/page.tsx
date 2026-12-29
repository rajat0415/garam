import AdminClient from "@/components/AdminClient";

export const metadata = {
  title: "GARAM admin",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminClient />;
}
