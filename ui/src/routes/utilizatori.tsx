import { createFileRoute } from "@tanstack/react-router";
import { UsersTable } from "@/components/admin/users-table";

export const Route = createFileRoute("/utilizatori")({
  component: UsersTable,
});
