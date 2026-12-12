from collections import defaultdict, deque
import time
import uuid
from fastapi import HTTPException, Request, status
import redis
from redis.exceptions import RedisError

from app.core.config import settings


class SlidingWindowRateLimiter:
    """In-memory sliding-window fallback for local dev/test when Redis is not running."""

    def __init__(self, max_requests: int, window_seconds: int) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        bucket = self._hits[key]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= self.max_requests:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many authentication requests. Please wait a moment and try again.",
            )
        bucket.append(now)

    def reset(self) -> None:
        self._hits.clear()


class RedisSlidingWindowRateLimiter:
    """Redis-backed shared sliding-window rate limiter for multi-worker deployments.

    - In production, fails closed (HTTP 503) if Redis is unreachable.
    - In development/test, falls back to conservative in-memory sliding-window limiting
      when a local Redis server is not running.
    """

    def __init__(
        self,
        max_requests: int,
        window_seconds: int,
        redis_url: str,
        redis_client: redis.Redis | None = None,
    ) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.redis_url = redis_url
        self._redis = redis_client
        self._fallback = SlidingWindowRateLimiter(max_requests, window_seconds)

    def _get_client(self) -> redis.Redis:
        if self._redis is None:
            self._redis = redis.Redis.from_url(
                self.redis_url,
                decode_responses=True,
                socket_connect_timeout=0.5,
                socket_timeout=0.5,
            )
        return self._redis

    def check(self, key: str) -> None:
        redis_key = f"subtrack:ratelimit:auth:{key}"
        now_ms = int(time.time() * 1000)
        cutoff_ms = now_ms - (self.window_seconds * 1000)
        member = f"{now_ms}:{uuid.uuid4().hex}"

        try:
            client = self._get_client()
            pipe = client.pipeline(transaction=True)
            pipe.zremrangebyscore(redis_key, 0, cutoff_ms)
            pipe.zcard(redis_key)
            pipe.zadd(redis_key, {member: now_ms})
            pipe.expire(redis_key, self.window_seconds + 1)
            results = pipe.execute()
            current_count = int(results[1])
            if current_count >= self.max_requests:
                # Remove the speculative member we just added
                client.zrem(redis_key, member)
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many authentication requests. Please wait a moment and try again.",
                )
        except HTTPException:
            raise
        except RedisError:
            if settings.ENVIRONMENT == "production":
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Authentication rate-limit service unavailable.",
                )
            self._fallback.check(key)

    def reset(self) -> None:
        self._fallback.reset()
        if self._redis is not None:
            try:
                for k in self._redis.scan_iter("subtrack:ratelimit:auth:*"):
                    self._redis.delete(k)
            except RedisError:
                pass


auth_rate_limiter = RedisSlidingWindowRateLimiter(
    max_requests=settings.AUTH_RATE_LIMIT_MAX_REQUESTS,
    window_seconds=settings.AUTH_RATE_LIMIT_WINDOW_SECONDS,
    redis_url=settings.redis_rate_limit_url,
)


def rate_limit_auth(request: Request) -> None:
    client_host = request.client.host if request.client else "unknown"
    key = f"{client_host}:{request.url.path}"
    auth_rate_limiter.check(key)
