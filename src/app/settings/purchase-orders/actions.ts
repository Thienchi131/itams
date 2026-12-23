"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/modules/auth/auth.service";
import { ROLE_ADMIN } from "@/modules/auth/permissions";
import { createAuditLog } from "@/modules/audit/audit-log.service";

export async function setPurchaseOrderEnabledAction(formData: FormData) {
  const currentUser = await requireRole([ROLE_ADMIN]);
  const enabled = formData.get("enabled") === "true";

  await prisma.purchaseOrderSettings.upsert({
    where: { id: 1 },
    create: { id: 1, enabled, updatedBy: currentUser.fullName },
    update: { enabled, updatedBy: currentUser.fullName },
  });

  await createAuditLog({
    actorName: currentUser.fullName,
    action: enabled ? "Bật tính năng Order hàng" : "Tắt tính năng Order hàng",
    targetType: "PurchaseOrderSettings",
  });

  // Bật/tắt từ công tắc trên trang Cài đặt -> quay lại đúng trang đó.
  if (formData.get("returnTo") === "/settings") redirect("/settings");
  redirect(`/settings/purchase-orders?success=${enabled ? "enabled" : "disabled"}`);
}
