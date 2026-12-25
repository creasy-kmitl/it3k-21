import type { DepartmentColorKey, DepartmentIconKey } from "@/components/department-icon";

import { ENV } from "../env.public";
import { pathSegment } from "./api-client";
import { toApiError } from "./leadership";

export type Department = {
  id: string;
  name: string;
  description: string | null;
  /** A permanent id, set when the department is created; coded departments cannot be deleted. */
  code: string | null;
  icon: DepartmentIconKey;
  color: DepartmentColorKey;
  createdAt: string;
  updatedAt: string;
  memberCount: number;
};

export type DepartmentInput = {
  name: string;
  /** Only sent on create; the server never changes an existing code. */
  code?: string | null;
  description?: string | null;
  icon?: DepartmentIconKey;
  color?: DepartmentColorKey;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${ENV.VITE_SERVER_URL}/api/departments${path}`, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) throw await toApiError(res);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const departmentsApi = {
  list: () => request<Department[]>(""),
  create: (input: DepartmentInput) =>
    request<Department>("", { method: "POST", body: JSON.stringify(input) }),
  update: (id: string, input: Partial<Omit<DepartmentInput, "code">>) =>
    request<Department>(`/${pathSegment(id)}`, { method: "PATCH", body: JSON.stringify(input) }),
  remove: (id: string) => request<void>(`/${pathSegment(id)}`, { method: "DELETE" }),
};
