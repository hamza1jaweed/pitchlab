import { useState } from "react";
import type { TacticDetails } from "../lib/types";
import Modal, { btnPrimary, btnQuiet, fieldClass } from "./Modal";

interface Props {
  initial: TacticDetails;
  createsCopy: boolean;
  frameCount: number;
  busy: boolean;
  onSave: (details: TacticDetails) => void;
  onClose: () => void;
}

export default function SaveTacticDialog({ initial, createsCopy, frameCount, busy, onSave, onClose }: Props) {
  const [title, setTitle] = useState(initial.title);
  const [formation, setFormation] = useState(initial.home_formation);
  const [notes, setNotes] = useState(initial.description);
  const valid = title.trim().length > 0;

  const submit = () => valid && onSave({ ...initial, title: title.trim(), home_formation: formation.trim(), description: notes.trim() });

  return (
    <Modal
      title="Save tactic"
      testId="save-dialog"
      onClose={onClose}
      footer={
        <>
          <button className={btnQuiet} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={!valid || busy} onClick={submit} data-testid="save-confirm">
            {busy ? "Saving…" : "Save tactic"}
          </button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="text-xs text-[var(--color-ink-muted)]">
          Tactic name
          <input className={fieldClass} value={title} maxLength={120} required onChange={(e) => setTitle(e.target.value)} data-testid="save-title" />
        </label>
        <label className="text-xs text-[var(--color-ink-muted)]">
          Formation label
          <input
            className={fieldClass}
            value={formation}
            maxLength={30}
            placeholder="e.g. 3-2-5 in possession"
            onChange={(e) => setFormation(e.target.value)}
            data-testid="save-formation"
          />
        </label>
        <label className="text-xs text-[var(--color-ink-muted)]">
          Tactical notes
          <textarea
            className={`${fieldClass} min-h-[96px] resize-y`}
            value={notes}
            maxLength={2000}
            placeholder="What should players look for? When does the press trigger?"
            onChange={(e) => setNotes(e.target.value)}
            data-testid="save-notes"
          />
        </label>
        <p className="text-xs text-[var(--color-ink-muted)]">
          {createsCopy
            ? `Built-in tactics stay unchanged, so this saves a copy with all ${frameCount} frames to My tactics.`
            : `Saves all ${frameCount} ${frameCount === 1 ? "frame" : "frames"} to My tactics.`}
        </p>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
