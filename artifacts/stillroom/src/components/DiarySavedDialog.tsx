import { useEffect, useRef } from "react";

export function DiarySavedDialog({ onOpenDiary, onStartAgain }: {
  onOpenDiary: () => void;
  onStartAgain: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);

  return (
    <dialog ref={ref} className="sr-diary-saved-dialog" aria-labelledby="diary-saved-title"
      onCancel={(event) => { event.preventDefault(); onStartAgain(); }}
      data-testid="dialog-entry-added">
      <h2 id="diary-saved-title">Entry added!</h2>
      <p>What next?</p>
      <p>Your entry is saved in My diary on this browser.</p>
      <div>
        <button className="selfreg-primary-button" type="button" onClick={onOpenDiary} autoFocus data-testid="button-saved-go-diary">Go to Diary</button>
        <button className="selfreg-step-back" type="button" onClick={onStartAgain} data-testid="button-saved-go-back">Go back</button>
      </div>
    </dialog>
  );
}
