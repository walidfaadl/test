import mimetypes
import uuid
from pathlib import PurePosixPath

from django.conf import settings
from rest_framework.decorators import api_view, permission_classes, parser_classes
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from . import storage


ALLOWED_MIME = {
    "image": {"image/jpeg", "image/png", "image/gif", "image/webp"},
    "audio": {"audio/mpeg", "audio/mp4", "audio/ogg", "audio/webm", "audio/wav", "audio/x-m4a"},
    "video": {"video/mp4", "video/webm", "video/ogg", "video/quicktime"},
    "file": None,  # any
}


def _kind_for(content_type: str) -> str:
    if content_type.startswith("image/"):
        return "image"
    if content_type.startswith("audio/"):
        return "audio"
    if content_type.startswith("video/"):
        return "video"
    return "file"


@api_view(["POST"])
@parser_classes([MultiPartParser, FormParser])
@permission_classes([IsAuthenticated])
def upload(request):
    f = request.FILES.get("file")
    if not f:
        return Response({"detail": "ملف مطلوب"}, status=400)

    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    if f.size > max_bytes:
        return Response({"detail": f"الحجم يتجاوز {settings.MAX_UPLOAD_MB}MB"}, status=400)

    content_type = f.content_type or mimetypes.guess_type(f.name)[0] or "application/octet-stream"
    kind = _kind_for(content_type)
    allowed = ALLOWED_MIME.get(kind)
    if allowed is not None and content_type not in allowed:
        return Response({"detail": f"نوع الملف غير مسموح: {content_type}"}, status=400)

    ext = PurePosixPath(f.name).suffix.lower()
    key = f"u{request.user.id}/{kind}/{uuid.uuid4().hex}{ext}"

    try:
        storage.ensure_bucket()
        storage.upload_fileobj(f, key, content_type)
    except Exception as exc:
        return Response({"detail": f"فشل الرفع: {exc}"}, status=500)

    return Response({
        "key": key,
        "kind": kind,
        "size": f.size,
        "name": f.name,
        "content_type": content_type,
        "url": storage.presigned_get_url(key, expires=24 * 3600),
    }, status=201)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def signed_url(request):
    key = request.GET.get("key")
    if not key:
        return Response({"detail": "key مطلوب"}, status=400)
    return Response({"url": storage.presigned_get_url(key, expires=3600)})
