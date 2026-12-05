"""OwnerHQ server events for Python 3.8+. No dependencies: copy this file into your app.

    from ownerhq import OwnerHQ
    hq = OwnerHQ(os.environ.get("OWNERHQ_URL"), os.environ.get("OWNERHQ_KEY"))
    hq.track("signup", user=user_id, props={"plan": "free"})
    hq.track("purchase", user=user_id, value_cents=4999)

track() never raises and never makes your request wait: it sends from a
background thread with a short timeout, and a failure is logged once a minute
at most. With no url or key it does nothing.
"""
import json
import logging
import threading
import time
import urllib.error
import urllib.request
from urllib.parse import urljoin

_log = logging.getLogger("ownerhq")


class OwnerHQ:
    def __init__(self, url=None, key=None, timeout=3.0):
        self.endpoint = urljoin(url, "/api/events") if url else ""
        self.key = key or ""
        self.timeout = timeout
        self._last_warn = 0.0

    def _warn(self, msg):
        if time.time() - self._last_warn > 60:
            self._last_warn = time.time()
            _log.warning("[ownerhq] %s", msg)

    def _send(self, events):
        body = json.dumps({"events": events}).encode()
        req = urllib.request.Request(
            self.endpoint,
            data=body,
            method="POST",
            headers={"Authorization": "Bearer " + self.key, "Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as res:
                res.read()
        except urllib.error.HTTPError as e:
            self._warn("events refused: %s %s" % (e.code, e.read()[:200].decode("utf-8", "replace")))
        except Exception as e:  # noqa: BLE001 - analytics must never break the app
            self._warn("events not sent: %s" % e)

    def track(self, name, user=None, value_cents=None, path=None, props=None, at=None):
        """One event. `at` is milliseconds since the epoch, up to 30 days back."""
        event = {"name": name}
        for k, v in (("user", user), ("value_cents", value_cents), ("path", path), ("props", props), ("at", at)):
            if v is not None:
                event[k] = v
        self.track_many([event])

    def track_many(self, events):
        """Up to 100 events in one request."""
        if not self.endpoint or not self.key or not events:
            return
        threading.Thread(target=self._send, args=(list(events)[:100],), daemon=True).start()
