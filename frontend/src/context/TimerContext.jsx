// Holds the running timer so it is visible (and ticking) on every page.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, errMsg } from '../api';
import { useAuth } from './AuthContext';

const TimerContext = createContext(null);

export function TimerProvider({ children }) {
  const { isAuthed } = useAuth();
  const [running, setRunning] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [busy, setBusy] = useState(false);
  // bumps whenever time entries change, so lists know to reload
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const refresh = useCallback(async () => {
    if (!isAuthed) return setRunning(null);
    try {
      setRunning((await api.get('/time/timer')).data);
    } catch {
      /* ignore - shown elsewhere */
    }
  }, [isAuthed]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // tick every second while running
  useEffect(() => {
    if (!running) return setElapsed(0);
    const update = () => setElapsed((Date.now() - new Date(running.startTime).getTime()) / 1000);
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [running]);

  const start = async (projectId, description) => {
    setBusy(true);
    try {
      const res = await api.post('/time/timer/start', { projectId, description });
      setRunning(res.data);
      toast.success('Timer started');
      bump();
      return true;
    } catch (err) {
      toast.error(errMsg(err));
      refresh();
      return false;
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    setBusy(true);
    try {
      await api.post('/time/timer/stop');
      setRunning(null);
      toast.success('Time saved');
      bump();
    } catch (err) {
      toast.error(errMsg(err));
      refresh();
    } finally {
      setBusy(false);
    }
  };

  return <TimerContext.Provider value={{ running, elapsed, busy, start, stop, version, bump }}>{children}</TimerContext.Provider>;
}

export const useTimer = () => useContext(TimerContext);
