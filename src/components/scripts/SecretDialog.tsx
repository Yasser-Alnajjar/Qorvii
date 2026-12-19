import { useState, type FormEvent } from "react";
import type { Script } from "../../lib/api";
import { useDeleteSecret, useSetSecret } from "../../lib/scripts";
import { Modal } from "../Modal";

import { t } from "../../i18n";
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
    <Modal title={isSet ? t("Change {name}", { name }) : t("Set {name}", { name })} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted" style={{ margin: "0 0 4px" }}>
          {t("Saved in the system keychain, not in Qorvii's database.")}{" "}
          {workspaceName
            ? t("Every script in {workspaceName} that uses {name} gets it.", { workspaceName, name })
            : t("Every script without a workspace that uses {name} gets it.", { name })}
        </p>
        <label className="field" htmlFor="secret-value">
          {t("Value")}</label>
        <input
          id="secret-value"
          className="input mono"
          type="password"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            set.reset();
          }}
          placeholder={isSet ? t("New value") : ""}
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
              {t("Remove")}</button>
          )}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            {t("Cancel")}</button>
          <button type="submit" className="btn primary" disabled={!value || pending}>
            {t("Save")}</button>
        </div>
      </form>
    </Modal>
  );
}
