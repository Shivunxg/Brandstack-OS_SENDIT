import { cookies } from "next/headers";
import { apiFetch } from "@/lib/api";

export default async function AdminUsersPage() {
  const token = cookies().get("admin_token")?.value ?? "";
  let users: any[] = [];
  let err = "";

  try {
    const res = await apiFetch<{ ok: boolean; data: any[] }>("/admin/users", token);
    users = res.data ?? [];
  } catch (e) {
    err = (e as Error).message;
  }

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold text-gray-900 mb-1">Team</h1>
      <p className="text-gray-500 text-sm mb-6">BrandStack platform users (admin & ops)</p>

      {err && <p className="text-red-600 bg-red-50 px-4 py-3 rounded-lg text-sm mb-4">{err}</p>}

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              {["Name", "Email", "Role", "Active", "Joined"].map(h => (
                <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {users.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-400">No team members found</td></tr>
            ) : users.map((u: any) => (
              <tr key={u.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-medium text-gray-900">{u.name}</td>
                <td className="px-4 py-3 text-gray-600">{u.email}</td>
                <td className="px-4 py-3"><span className="px-2 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-700">{u.role}</span></td>
                <td className="px-4 py-3">{u.isActive ? <span className="text-green-600">●  Active</span> : <span className="text-gray-400">● Inactive</span>}</td>
                <td className="px-4 py-3 text-gray-500">{new Date(u.createdAt).toLocaleDateString("en-IN")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
