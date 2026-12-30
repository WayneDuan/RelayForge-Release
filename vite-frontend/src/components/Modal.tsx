import type { ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";

export function Modal({ title, children, onClose, className = "", open = true, onEscapeKeyDown }: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
  open?: boolean;
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
}) {
  return <Dialog.Root open={open} onOpenChange={(value) => { if (!value) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className={`create-modal modern-dialog ${className}`} aria-describedby={undefined} onEscapeKeyDown={onEscapeKeyDown}>
        <Dialog.Title className="sr-only">{title}</Dialog.Title>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
