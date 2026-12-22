"use client";

import { FiAlertTriangle } from "react-icons/fi";
import Modal from "@/components/Modal";
import Spinner from "@/components/Spinner";
import { buttonClass } from "@/components/Button";

// Confirmation dialog built on the shared Modal — an on-brand replacement for
// window.confirm(). Stays open (and undismissable) while `pending` is true.
export default function ConfirmDialog({
  title,
  message,
  confirmLabel = "Hapus",
  cancelLabel = "Batal",
  danger = true,
  pending = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      title={title}
      icon={<FiAlertTriangle />}
      onClose={onCancel}
      dismissable={!pending}
    >
      <div className="text-sm leading-relaxed text-ink/70">{message}</div>

      <div className="mt-6 flex justify-end gap-2">
        <button
          onClick={onCancel}
          disabled={pending}
          className={buttonClass({ variant: "secondary" })}
        >
          {cancelLabel}
        </button>
        <button
          onClick={onConfirm}
          disabled={pending}
          className={buttonClass({ variant: danger ? "danger" : "primary" })}
        >
          {pending && <Spinner className="h-4 w-4" />}
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
