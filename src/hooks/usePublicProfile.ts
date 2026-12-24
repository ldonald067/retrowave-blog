import { useState, useEffect, useCallback, useRef } from 'react';
import { toUserMessage } from '../lib/errors';
import { supabase } from '../lib/supabase';
import { withRetry } from '../lib/retry';
import type { PublicProfileData } from '../types/profile';

interface UsePublicProfileReturn {
  data: PublicProfileData | null;
  loading: boolean;
  notFound: boolean;
  /** Set when the page could not be loaded, which says nothing about whether it exists. */
  error: string | null;
  retry: () => void;
}

/**
 * Fetches a public profile by username. No auth required.
 * notFound means the server said there is no such public profile.
 */
export function usePublicProfile(username: string | null): UsePublicProfileReturn {
  const [data, setData] = useState<PublicProfileData | null>(null);
  const [loading, setLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const fetchProfile = useCallback(async (name: string) => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setNotFound(false);
    setError(null);
    try {
      const { data: result, error: rpcError } = await withRetry(async () =>
        supabase.rpc('get_public_profile', { p_username: name })
      );

      if (requestId !== requestIdRef.current) return;
      if (rpcError) throw rpcError;
      setData(result as unknown as PublicProfileData | null);
      setNotFound(!result);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      console.warn('[usePublicProfile] fetch failed:', err);
      setData(null);
      setError(toUserMessage(err));
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (username) {
      void fetchProfile(username);
    } else {
      requestIdRef.current += 1;
      setData(null);
      setNotFound(false);
      setError(null);
      setLoading(false);
    }
  }, [username, fetchProfile]);

  const retry = () => {
    if (username) void fetchProfile(username);
  };

  return { data, loading, notFound, error, retry };
}
