import { budgetReceiptsDisabled, budgetReceiptUnavailableMessage, isBudgetReceiptTarget } from "../../lib/budgetReceiptConfig.js";
import { notify } from "../../lib/notifications.js";
import { supabase } from "../../lib/supabase.js";
import { attachmentBucket } from "./attachmentFiles.js";

export function createAttachmentCommands({
  activeTrip,
  canEdit,
  canEditActiveTripContent,
  loadTripData,
}) {
  async function openAttachment(attachment) {
    if (budgetReceiptsDisabled && isBudgetReceiptTarget(attachment.target_type)) { notify.warning(budgetReceiptUnavailableMessage); return; }
    const { data, error } = await supabase.storage.from(attachmentBucket).createSignedUrl(attachment.file_url, 600);
    if (error) {
      notify.error(error.message);
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function deleteAttachment(attachment, meta = {}) {
    if (budgetReceiptsDisabled && isBudgetReceiptTarget(attachment.target_type)) return { ok: false, error: new Error(budgetReceiptUnavailableMessage) };
    if (!activeTrip || !(attachment.target_type === "actual_expense" ? canEdit : canEditActiveTripContent)) return;
    const storageResult = await supabase.storage.from(attachmentBucket).remove([attachment.file_url]);
    if (storageResult.error) {
      notify.error(storageResult.error.message);
      return;
    }
    const { error } = await supabase.from("attachments").delete().eq("id", attachment.id);
    if (error) notify.error(error.message);
    else await loadTripData(activeTrip.id);
  }

  return { openAttachment, deleteAttachment };
}

export function readAttachments(client, tripId) {
  return client.from("attachments").select("*").eq("trip_id", tripId).order("created_at");
}
