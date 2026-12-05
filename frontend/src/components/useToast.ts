import { useCallback, useState } from 'react';

export function useToast() {
  const [toast, setToast] = useState<{ msg: string; tone: 'green' | 'red' } | null>(null);
  const show = useCallback((msg: string, tone: 'green' | 'red' = 'green') => setToast({ msg, tone }), []);
  const clear = useCallback(() => setToast(null), []);
  return { toast, show, clear };
}
