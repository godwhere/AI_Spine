import { useEffect, useRef, useState } from "react";
import { createSaveCoordinator } from "../../application/save-coordinator.js";
import { attachSaveExitGuards } from "../../application/exit-guards.js";
import { withDesignAssets } from "../../application/design-project.js";

export function useDesignProject(record, { repository, createId }, exitRef, pendingUpload) {
  const [project, setProject] = useState(record.document), current = useRef(record.document);
  const [saveState, setSaveState] = useState({ status: "saved" });
  const writerRef = useRef(null), revision = useRef(0);
  const history = useRef({ past: [], future: [] });
  useEffect(() => {
    let mounted = true;
    const writer = createSaveCoordinator({ repository, createMutationId: createId, onStatus(value) { if (mounted) setSaveState(value); } });
    writer.openSession({ sessionKey: record.id, entityId: record.id, expectedVersion: record.revision, persisted: true });
    writerRef.current = writer;
    const flush = async () => { await pendingUpload.current; return writer.flush(record.id); };
    exitRef.current = flush;
    const detach = attachSaveExitGuards(writer, { window, document });
    return () => {
      mounted = false; writerRef.current = null; detach(); writer.dispose();
      if (exitRef.current === flush) exitRef.current = null;
    };
  }, [record.id, record.revision, repository, createId, exitRef, pendingUpload]);

  function publish(next) {
    const snapshot = withDesignAssets(next);
    current.current = snapshot;
    setProject(snapshot);
    writerRef.current.enqueue({ sessionKey: record.id, snapshot, localRevision: ++revision.current });
  }
  function change(transform, group = null) {
    const previous = current.current, next = transform(previous);
    if (next === previous) return;
    if (group === null || history.current.group !== group) history.current.past = [...history.current.past.slice(-29), previous];
    history.current.group = group;
    history.current.future = [];
    publish(next);
  }
  function moveHistory(from, to) {
    const next = history.current[from].pop();
    if (!next) return;
    history.current[to].push(current.current);
    history.current.group = null;
    publish(next);
  }
  return { project, current, change, saveState, undo: () => moveHistory("past", "future"), redo: () => moveHistory("future", "past"),
    canUndo: Boolean(history.current.past.length), canRedo: Boolean(history.current.future.length), flush: () => writerRef.current.flush(record.id) };
}
