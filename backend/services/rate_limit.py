"""Process-local rolling-window limiter for AI calls by authenticated user."""

import threading
import time
from collections import deque


class RateLimitExceeded(RuntimeError):
    pass


_calls = {}
_lock = threading.Lock()


def consume_ai_call(user_id, limit=20, window_seconds=3600, now=None):
    if not user_id:
        return
    now = time.monotonic() if now is None else now
    cutoff = now - window_seconds
    with _lock:
        for key, queue in list(_calls.items()):
            while queue and queue[0] <= cutoff:
                queue.popleft()
            if not queue:
                _calls.pop(key, None)
        timestamps = _calls.setdefault(str(user_id), deque())
        if len(timestamps) >= limit:
            raise RateLimitExceeded("You've reached the AI request limit. Please try again in an hour.")
        timestamps.append(now)


def clear_ai_calls():
    """Clear process-local counters, primarily for tests and app maintenance."""
    with _lock:
        _calls.clear()
