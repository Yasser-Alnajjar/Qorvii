import { useCallback, useEffect, useLayoutEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { endTour, runTourFlow, useTourOpen } from "../../lib/tour";
import { isMac } from "../../lib/search";
import { Logo } from "../Logo";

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

const K = isMac ? "⌘K" : "Ctrl K";

const STEPS: Step[] = [
  {
    title: "Welcome to Qorvii",
    body: (
      <>
        <p>This short tour shows you where everything is, one step at a time. It takes about a minute.</p>
        <p>
          Use <kbd>→</kbd> and <kbd>←</kbd> to move, or <kbd>Esc</kbd> to close it. You can replay it any
          time from Settings.
        </p>
      </>
    ),
  },
  {
    target: "folders",
    title: "Step 1: Add a folder",
    body: (
      <>
        <p>
          Start with a folder you work in, such as Documents or a project folder. Press the folder
          button next to <b>Folders</b> and pick it.
        </p>
        <p>Your files stay where they are. Qorvii only indexes their names, sizes and dates so you can find them.</p>
      </>
    ),
    action: { label: "Add a folder now", flow: "add-folder", done: "Folder added. Now let's group your work." },
  },
  {
    target: "workspaces",
    title: "Step 2: Make a workspace",
    body: (
      <>
        <p>
          A workspace groups everything for one company, client or project: its folders, files, tasks,
          notes and scripts.
        </p>
        <p>Press <b>+</b> next to Workspaces, give it a name, then link folders to it.</p>
      </>
    ),
    action: { label: "Create a workspace now", flow: "new-workspace", done: "Workspace created." },
  },
  {
    target: "search",
    title: "Step 3: Search everything",
    body: (
      <p>
        Press <kbd>{K}</kbd> from anywhere to find a file, folder, workspace, script or task by name. This
        is the fastest way around the app.
      </p>
    ),
  },
  {
    target: "home",
    route: "/",
    title: "Step 4: Home",
    body: <p>Home shows what needs you today: tasks that are due, recent files and your workspaces at a glance.</p>,
  },
  {
    target: "tasks",
    route: "/tasks",
    title: "Step 5: Tasks",
    body: (
      <p>
        Write down what you need to do. Give each task a priority and a due date, and Qorvii reminds you
        before it is due. Tasks can belong to a workspace.
      </p>
    ),
  },
  {
    target: "notes",
    route: "/notes",
    title: "Step 6: Notes",
    body: <p>Keep notes in Markdown, or draw a diagram. Like tasks, a note can belong to a workspace.</p>,
  },
  {
    target: "global",
    title: "Step 7: Pinned and scripts",
    body: (
      <>
        <p>
          <b>Pinned</b> keeps the files you open most one click away. Right-click any file and choose Pin.
        </p>
        <p>
          <b>Script library</b> saves commands you run often, so you can start them with one click.
        </p>
      </>
    ),
  },
  {
    target: "settings",
    route: "/settings",
    title: "Step 8: Settings and AI tools",
    body: (
      <p>
        Change the theme, reminders and shortcuts here. You can also connect an AI tool, so it can read
        and add your notes and tasks.
      </p>
    ),
  },
  {
    title: "You're ready",
    body: (
      <>
        <p>The best first step is to add a folder. Everything else builds on it.</p>
        <p>To see this tour again, open Settings and press <b>Replay the tour</b>.</p>
      </>
    ),
    action: { label: "Add your first folder", flow: "add-folder", done: "Folder added." },
  },
];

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
  const [spot, setSpot] = useState<{ target: string; rect: DOMRect } | null>(null);
  const navigate = useNavigate();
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
    const ro = new ResizeObserver(measure); // also measures once on observe
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [step.target]);
  const rect = spot && spot.target === step.target ? spot.rect : null;

  const next = useCallback(() => (last ? endTour() : setI((n) => n + 1)), [last]);
  const back = useCallback(() => setI((n) => Math.max(0, n - 1)), []);

  useEffect(() => {
    if (paused) return; // Escape and arrows belong to the dialog meanwhile
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        endTour();
      } else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, back, paused]);

  async function runAction(action: NonNullable<Step["action"]>) {
    setPaused(true);
    const done = await runTourFlow(action.flow);
    setPaused(false);
    if (!done) return; // cancelled: stay on this step to try again or move on
    if (last) {
      endTour();
      return;
    }
    setNote({ step: i + 1, text: action.done });
    setI(i + 1);
  }

  if (paused) return null;

  // Beside the target (the sidebar is on the left), kept inside the window.
  let cardStyle: CSSProperties;
  if (rect) {
    const vh = window.innerHeight;
    const left = Math.min(rect.right + GAP, window.innerWidth - CARD_W - 16);
    const top = Math.max(16, Math.min(rect.top - 8, vh - 300));
    cardStyle = { left, top, width: CARD_W };
  } else {
    cardStyle = { left: "50%", top: "50%", width: CARD_W + 40, transform: "translate(-50%, -50%)" };
  }

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {rect ? (
        <div
          className="tour-spot"
          style={{
            left: rect.left - PAD,
            top: rect.top - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
          }}
        />
      ) : (
        <div className="tour-dim" />
      )}
      <div className="tour-card" style={cardStyle} key={i}>
        {!step.target && i === 0 && <Logo />}
        <div className="tour-progress" aria-label={`Step ${i + 1} of ${STEPS.length}`}>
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
          <button className="btn tour-action" onClick={() => void runAction(step.action!)}>
            {step.action.label}
          </button>
        )}
        <div className="tour-nav">
          <button className="tour-skip" onClick={endTour}>
            {last ? "Close" : "Skip tour"}
          </button>
          <span className="tour-count">
            {i + 1} / {STEPS.length}
          </span>
          {i > 0 && (
            <button className="btn" onClick={back}>
              Back
            </button>
          )}
          <button className="btn primary" onClick={next} autoFocus>
            {last ? "Finish" : i === 0 ? "Start" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
