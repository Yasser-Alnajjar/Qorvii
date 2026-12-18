import { useNavigate } from "react-router";
import { useAddRoot } from "../lib/queries";
import { markQueued } from "../lib/indexer";
import { pickFolder } from "../lib/pickFolder";
import { isMac } from "../lib/search";
import { Logo } from "./Logo";
import { FolderPlusIcon } from "./icons";

export const WELCOMED_KEY = "qorvii.welcomed";

/** First launch: one step, adding a folder. */
export function Welcome({ onDone }: { onDone: () => void }) {
  const add = useAddRoot();
  const navigate = useNavigate();

  async function addFolder() {
    const path = await pickFolder();
    if (!path) return;
    add.mutate(path, {
      onSuccess: (root) => {
        markQueued(root.id);
        onDone();
        navigate(`/folders/${root.id}`);
      },
    });
  }

  return (
    <div className="welcome">
      <div className="welcome-card">
        <Logo />
        <h1>Welcome to Qorvii</h1>
        <p>
          Add a folder you work in. Qorvii leaves your files where they are and indexes their names,
          sizes and dates. It reads a small part of each file only to recognize it after a move or
          rename. Nothing on disk changes unless you switch the folder to Managed and approve a plan.
        </p>
        <ol className="welcome-steps">
          <li>Add a folder. Its files can be searched in seconds.</li>
          <li>Make a workspace per company or project and link folders to it.</li>
          <li>
            Press <kbd>{isMac ? "⌘K" : "Ctrl K"}</kbd> to find any file, folder, script or task.
          </li>
        </ol>
        {add.error && (
          <p className="form-error" role="alert">
            {add.error.message}
          </p>
        )}
        <div className="welcome-actions">
          <button className="btn primary" onClick={addFolder} disabled={add.isPending}>
            <FolderPlusIcon />
            Add your first folder
          </button>
          <button className="btn" onClick={onDone}>
            Skip for now
          </button>
        </div>
      </div>
    </div>
  );
}
