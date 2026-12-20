import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router";
import { endTour, hasTourFlow, runTourFlow, useTourOpen } from "../../lib/tour";
import { toast } from "../../lib/toast";
import { isMac } from "../../lib/search";
import { Logo } from "../Logo";

import { isRtl, t, tx } from "../../i18n";
type Step = {
  /** `data-tour` value of the element to point at; none centers the card. */
  target?: string;
  /** Page to show behind the step. */
  route?: string;
  title: string;
  body: ReactNode;
  /** Lets the person do the step now: the tour steps aside while they do,
   * then goes on to the next step (or stays, if they cancelled). */
  action?: { label: string; flow: string; done: string };
};

const K = isMac ? "⌘K" : t("Ctrl K");

function buildSteps(): Step[] {
  return [
    {
      title: t("Welcome to Qorvii"),
      body: (
        <>
          <p>
            {t(
              "This short tour shows you where everything is, one step at a time. It takes about a minute.",
            )}
          </p>
          <p>
            {t(
              "Qorvii keeps each company, client or project in its own workspace. You see one at a time, with only its own folders, files, scripts, tasks and notes.",
            )}
          </p>
          <p>
            {tx(
              "Use {right} and {left} to move, or {esc} to close it. You can replay it any time from Settings.",
              {
                right: <kbd>→</kbd>,
                left: <kbd>←</kbd>,
                esc: <kbd>{t("Esc")}</kbd>,
              },
            )}
          </p>
        </>
      ),
    },
    {
      target: "workspaces",
      title: t("Step 1: Your workspace"),
      body: (
        <>
          <p>
            {t(
              "This is the workspace you are in. Open the list to switch to another, or to make a new one for the next company or project.",
            )}
          </p>
          <p>
            {t(
              "Everything below belongs to the workspace you picked, and nothing from the others shows up.",
            )}
          </p>
        </>
      ),
      action: {
        label: t("Create a workspace now"),
        flow: "new-workspace",
        done: t("Workspace created."),
      },
    },
    {
      target: "folders",
      title: t("Step 2: Add a folder"),
      body: (
        <>
          <p>
            {tx(
              "Add a folder this workspace works in, such as a project folder. Press the folder button next to {folders} and pick it.",
              { folders: <b>{t("Folders")}</b> },
            )}
          </p>
          <p>
            {t(
              "Your files stay where they are. Qorvii only indexes their names, sizes and dates so you can find them.",
            )}
          </p>
        </>
      ),
      action: {
        label: t("Add a folder now"),
        flow: "add-folder",
        done: t("Folder added to this workspace."),
      },
    },
    {
      target: "search",
      title: t("Step 3: Search the workspace"),
      body: (
        <p>
          {tx(
            "Press {key} from anywhere to find a file, folder, script, task or note in this workspace by name. A chip lets you search the other workspaces too.",
            { key: <kbd>{K}</kbd> },
          )}
        </p>
      ),
    },
    {
      target: "files",
      route: "/files",
      title: t("Step 4: Files"),
      body: (
        <>
          <p>
            {tx(
              "{files} lists everything in this workspace's folders, found by name, type or tag. Right-click a file to pin it, tag it or show it in Finder.",
              { files: <b>{t("Files")}</b> },
            )}
          </p>
          <p>
            {t(
              "Qorvii only reads your folders. Nothing is moved, renamed or deleted unless you approve it.",
            )}
          </p>
        </>
      ),
    },
    {
      target: "scripts",
      route: "/scripts",
      title: t("Step 5: Scripts"),
      body: (
        <>
          <p>
            {tx(
              "{scripts} finds the scripts in this workspace's folders, and lets you save the commands you type often. Run one with a click and watch its output live.",
              { scripts: <b>{t("Scripts")}</b> },
            )}
          </p>
          <p>
            {tx(
              "Each workspace has its own {env} values, like HOST or BRANCH, and secrets such as tokens stay in the system Keychain, never in a file. The same script runs against the right company.",
              { env: <b>{t("Env")}</b> },
            )}
          </p>
        </>
      ),
    },
    {
      target: "organize",
      route: "/organize",
      title: t("Step 6: Organize"),
      body: (
        <>
          <p>
            {tx(
              "{organize} files into folders by rules you set, such as by type or date. It shows the whole plan first and moves nothing until you approve it.",
              { organize: <b>{t("Organize")}</b> },
            )}
          </p>
          <p>
            {t(
              "Every move can be undone, and files in script folders are left where they are.",
            )}
          </p>
        </>
      ),
    },
    {
      target: "tasks",
      route: "/tasks",
      title: t("Step 7: Tasks and notes"),
      body: (
        <>
          <p>
            {t(
              "Tasks and notes live in the workspace too, next to its files and scripts. Give a task a priority and a due date, and Qorvii reminds you before it is due.",
            )}
          </p>
          <p>
            {tx(
              "The {overview} page gathers what needs you today in this workspace.",
              { overview: <b>{t("Overview")}</b> },
            )}
          </p>
        </>
      ),
    },
    {
      target: "settings",
      route: "/settings",
      title: t("Step 8: AI tools and settings"),
      body: (
        <>
          <p>
            {t(
              "Connect an AI tool, such as Claude, and it can read your workspaces and add tasks and notes to the right one for you. Everything stays on this computer.",
            )}
          </p>
          <p>{t("Theme, reminders and shortcuts are here too.")}</p>
        </>
      ),
    },
    {
      title: t("You're ready"),
      body: (
        <>
          <p>
            {t(
              "The best first step is to add a folder to your workspace. Everything else builds on it.",
            )}
          </p>
          <p>
            {tx("To see this tour again, open Settings and press {replay}.", {
              replay: <b>{t("Replay the tour")}</b>,
            })}
          </p>
        </>
      ),
      action: {
        label: t("Add a folder"),
        flow: "add-folder",
        done: t("Folder added."),
      },
    },
  ];
}

const PAD = 6;
const CARD_W = 340;
const GAP = 14;

export function Tour() {
  const open = useTourOpen();
  if (!open) return null;
  return <TourInner />;
}

function TourInner() {
  const [i, setI] = useState(0);
  // While the person does a step's action, the tour steps aside.
  const [paused, setPaused] = useState(false);
  // What the last action did, shown on the step after it.
  const [note, setNote] = useState<{ step: number; text: string } | null>(null);
  const [spot, setSpot] = useState<{ target: string; rect: DOMRect } | null>(
    null,
  );
  const navigate = useNavigate();
  const STEPS = useMemo(() => buildSteps(), []);
  const step = STEPS[i];
  const last = i === STEPS.length - 1;

  useEffect(() => {
    if (step.route) navigate(step.route);
  }, [step.route, navigate]);

  // Follow the target as the window or the page behind it changes.
  useLayoutEffect(() => {
    const target = step.target;
    if (!target) return;
    const el = document.querySelector(`[data-tour="${target}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "nearest" });
    const measure = () => setSpot({ target, rect: el.getBoundingClientRect() });
    // Measure now, before the step is drawn: waiting for the observer would
    // draw one frame with no target, which puts the card in the middle.
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [step.target]);
  const rect = spot && spot.target === step.target ? spot.rect : null;
  // Where the spotlight last was (spot is kept between steps), so on a step
  // without a target it fades out in place instead of vanishing.
  const spotRect = rect ?? spot?.rect ?? null;

  const next = useCallback(
    () => (last ? endTour(true) : setI((n) => n + 1)),
    [last],
  );
  const back = useCallback(() => setI((n) => Math.max(0, n - 1)), []);

  useEffect(() => {
    if (paused) return; // Escape and arrows belong to the dialog meanwhile
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        endTour();
      } else if (e.key === (isRtl() ? "ArrowLeft" : "ArrowRight")) next();
      else if (e.key === (isRtl() ? "ArrowRight" : "ArrowLeft")) back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, back, paused]);

  async function runAction(action: NonNullable<Step["action"]>) {
    // The folder list only exists once there is a workspace to hold a folder.
    if (!hasTourFlow(action.flow)) {
      toast(t("Create a workspace first, in step 1."));
      return;
    }
    setPaused(true);
    const done = await runTourFlow(action.flow);
    setPaused(false);
    if (!done) return; // cancelled: stay on this step to try again or move on
    if (last) {
      endTour(true);
      return;
    }
    setNote({ step: i + 1, text: action.done });
    setI(i + 1);
  }

  // The card's height, to keep a tall card from running off the bottom.
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardHeight, setCardHeight] = useState(0);
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const measure = () => setCardHeight(el.offsetHeight);
    measure(); // before the first paint, so the card opens in place
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [paused]);

  if (paused) return null;

  // Beside the target, on the side facing the content: right of the sidebar
  // in English, left of it in Arabic (RTL), flipping if that side has no room.
  // Kept inside the window either way.
  // Always in pixels, so the card glides from one step to the next.
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cardH = cardHeight || 300;
  let cardStyle: CSSProperties;
  if (rect) {
    const after = rect.right + GAP; // card's left edge when placed to the right
    const before = rect.left - GAP - CARD_W; // ... when placed to the left
    const fitsAfter = after + CARD_W <= vw - 16;
    const fitsBefore = before >= 16;
    const preferBefore = isRtl()
      ? fitsBefore || !fitsAfter
      : !fitsAfter && fitsBefore;
    const left = Math.max(
      16,
      Math.min(preferBefore ? before : after, vw - CARD_W - 16),
    );
    const top = Math.max(16, Math.min(rect.top - 8, vh - cardH - 16));
    cardStyle = { left, top, width: CARD_W };
  } else {
    const width = CARD_W + 40;
    cardStyle = {
      left: (vw - width) / 2,
      top: Math.max(16, (vh - cardH) / 2),
      width,
    };
  }

  return (
    <div
      className="tour"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-title"
    >
      <div className="tour-dim" style={{ opacity: rect ? 0 : 1 }} />
      {spotRect && (
        <div
          className="tour-spot"
          style={{
            left: spotRect.left - PAD,
            top: spotRect.top - PAD,
            width: spotRect.width + PAD * 2,
            height: spotRect.height + PAD * 2,
            opacity: rect ? 1 : 0,
          }}
        />
      )}
      <div className="tour-card" style={cardStyle} ref={cardRef}>
        <div className="tour-step" key={i}>
          {!step.target && i === 0 && <Logo />}
          <div
            className="tour-progress"
            aria-label={t("Step {n} of {total}", {
              n: i + 1,
              total: STEPS.length,
            })}
          >
            {STEPS.map((_, n) => (
              <span key={n} className={n <= i ? "on" : undefined} />
            ))}
          </div>
          {note?.step === i && (
            <p className="tour-note" role="status">
              ✓ {note.text}
            </p>
          )}
          <h2 id="tour-title">{step.title}</h2>
          <div className="tour-body">{step.body}</div>
          {step.action && (
            <button
              className="btn tour-action"
              onClick={() => void runAction(step.action!)}
            >
              {step.action.label}
            </button>
          )}
          <div className="tour-nav">
            <button className="tour-skip" onClick={() => endTour(last)}>
              {last ? t("Close") : t("Skip tour")}
            </button>
            <span className="tour-count">
              {i + 1} / {STEPS.length}
            </span>
            {i > 0 && (
              <button className="btn" onClick={back}>
                {t("Back")}
              </button>
            )}
            <button className="btn primary" onClick={next} autoFocus>
              {last ? t("Finish") : i === 0 ? t("Start") : t("Next")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
