from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from django.contrib.auth.models import AnonymousUser


@database_sync_to_async
def _get_user_from_token(token_key):
    try:
        from rest_framework.authtoken.models import Token
        return Token.objects.select_related("user").get(key=token_key).user
    except Exception:
        return AnonymousUser()


class TokenAuthMiddleware:
    """Authenticate WebSocket via ?token=... query parameter."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("user") is None or scope["user"].is_anonymous:
            qs = parse_qs(scope.get("query_string", b"").decode())
            token = qs.get("token", [None])[0]
            if token:
                scope["user"] = await _get_user_from_token(token)
        return await self.app(scope, receive, send)
