import { useState, type FormEvent } from "react";
import type { Script } from "../../lib/api";
import { useDeleteSecret, useSetSecret } from "../../lib/scripts";
import { Modal } from "../Modal";

/** Saves or removes one secret in the system keychain. Never shows the value. */
export function SecretDialog({
  script,
  name,
  isSet,
  workspaceName,
  onClose,
}: {
  script: Script;
  name: string;
  isSet: boolean;
  workspaceName?: string;
  onClose: () => void;
}) {
  const [value, setValue] = useState("");
  const set = useSetSecret();
  const del = useDeleteSecret();
  const error = set.error ?? del.error;
  const pending = set.isPending || del.isPending;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!value || pending) return;
    set.mutate({ scriptId: script.id, name, value }, { onSuccess: onClose });
  }

  return (
    <Modal title={isSet ? `Change ${name}` : `Set ${name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted" style={{ margin: "0 0 4px" }}>
          Saved in the system keychain, not in Qorvii's database.{" "}
          {workspaceName
            ? `Every script in ${workspaceName} that uses ${name} gets it.`
            : `Every script without a workspace that uses ${name} gets it.`}
        </p>
        <label className="field" htmlFor="secret-value">
          Value
        </label>
        <input
          id="secret-value"
          className="input mono"
          type="password"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            set.reset();
          }}
          placeholder={isSet ? "New value" : ""}
          data-autofocus
          autoComplete="off"
          spellCheck={false}
        />
        {error && (
          <p className="form-error" role="alert">
            {error.message}
          </p>
        )}
        <div className="dialog-actions">
          {isSet && (
            <button
              type="button"
              className="btn danger"
              disabled={pending}
              onClick={() => del.mutate({ scriptId: script.id, name }, { onSuccess: onClose })}
            >
              Remove
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!value || pending}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}
