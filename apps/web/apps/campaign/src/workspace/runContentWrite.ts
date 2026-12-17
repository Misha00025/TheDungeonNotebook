import type { Revision } from './types';

type ContentWriteOptions<T> = {
  lock: { current: boolean };
  isActive: () => boolean;
  getRevision: () => Revision | undefined;
  operation: (expectedRevision: Revision) => Promise<T>;
  onStarted?: () => void;
  onConfirmed: (result: T) => void | Promise<void>;
  onFailed: (error: unknown) => void;
  onFinished?: () => void;
};

export async function runContentWrite<T>({
  lock,
  isActive,
  getRevision,
  operation,
  onStarted,
  onConfirmed,
  onFailed,
  onFinished,
}: ContentWriteOptions<T>): Promise<boolean> {
  const expectedRevision = getRevision();
  if (!isActive() || lock.current || expectedRevision === undefined) return false;
  lock.current = true;
  try {
    onStarted?.();
    const result = await operation(expectedRevision);
    if (!isActive()) return false;
    await onConfirmed(result);
    return true;
  } catch (error) {
    if (isActive()) onFailed(error);
    return false;
  } finally {
    lock.current = false;
    onFinished?.();
  }
}
