import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

type Props = {
  title: string;
  /** Called on Escape or the close button; omit to make the dialog impossible to dismiss (while a save runs). */
  onClose?: () => void;
  children: ComponentChildren;
  wide?: boolean;
};

/** A native modal dialog: blocks the grid behind it and traps focus. */
export function Modal({ title, onClose, children, wide }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const onCancel = (event: Event) => {
      event.preventDefault();
      close.current?.();
    };
    dialog.addEventListener('cancel', onCancel);
    return () => {
      dialog.removeEventListener('cancel', onCancel);
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog ref={ref} class={wide ? 'modal wide' : 'modal'} aria-label={title}>
      <header class="modal-header">
        <h2>{title}</h2>
        <span class="spacer" />
        {onClose && (
          <button type="button" class="close" aria-label="Close" onClick={() => onClose()}>
            ×
          </button>
        )}
      </header>
      <div class="modal-body">{children}</div>
    </dialog>
  );
}
